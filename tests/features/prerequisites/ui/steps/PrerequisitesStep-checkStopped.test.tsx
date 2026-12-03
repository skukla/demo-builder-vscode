/**
 * PrerequisitesStep: a check that stops before its end (PL-129). The handler's answer used to go
 * unread, so the rows waited forever and the SC saw no reason.
 */

import '../../../../helpers/webviewClientMock';
import { act, screen } from '@testing-library/react';
import '@testing-library/jest-dom';
import { press, settle } from '../../../../helpers/reactSettle';
import {
    mockOnMessage,
    mockRequest,
    renderLoadedStep,
    renderPrerequisitesStep,
    resetAllMocks,
    setupScrollMock,
} from './PrerequisitesStep.testUtils';
import { FRONTEND_TIMEOUTS } from '@/core/ui/utils/frontendTimeouts';
import { NO_ANSWER_IN_TIME, plain, PlainError } from '@/core/utils/plainText';
import type { SimpleResult } from '@/types/results';
import type { PrerequisiteInstallCompletePayload } from '@/types/webviewPayloads';

const TWO = [
    { id: 0, name: 'Node.js', description: 'JavaScript runtime', optional: false },
    { id: 1, name: 'Git', description: 'Version control', optional: false },
];
const FAILED: SimpleResult = { success: false, error: plain('Failed to check prerequisites') };
const NODE_PASSED = {
    index: 0, name: 'Node.js', status: 'success', description: 'JavaScript runtime', required: true, message: 'Node.js is installed',
};

/** A check whose answer the test gives later, after the rows have arrived. */
function heldCheck(): { answer: (result: SimpleResult) => Promise<void> } {
    let resolve: (result: SimpleResult) => void = () => {};
    mockRequest.mockReturnValueOnce(new Promise<SimpleResult>((done) => { resolve = done; }));
    return { answer: (result) => act(async () => resolve(result)) };
}

beforeAll(() => setupScrollMock());
beforeEach(() => resetAllMocks());

describe('a prerequisites check that stops', () => {
    it('says so when it stopped before any row arrived, and the first row stops waiting', async () => {
        mockRequest.mockResolvedValueOnce(FAILED);
        renderPrerequisitesStep();
        await settle();

        const notice = screen.getByTestId('prerequisites-check-failed');
        expect(notice).toHaveTextContent('Failed to check prerequisites');
        expect(notice).toHaveTextContent('Click Recheck to try again.');
        expect(screen.getByText('Not checked')).toBeInTheDocument();
        expect(screen.queryByText('Initializing')).not.toBeInTheDocument();
    });

    it('keeps the rows that were checked, and marks only the rest as not checked', async () => {
        const check = heldCheck();
        const fire = await renderLoadedStep(TWO, 'Node.js');
        fire.fireStatus(NODE_PASSED);

        await check.answer(FAILED);

        expect(screen.getByText('Node.js is installed')).toBeInTheDocument();
        expect(screen.getAllByText('Not checked')).toHaveLength(1);
        expect(screen.queryByText('(Waiting)')).not.toBeInTheDocument();
    });

    it('a request that got no answer says that', async () => {
        mockRequest.mockRejectedValueOnce(new PlainError(NO_ANSWER_IN_TIME, 'Request timeout (600000ms)'));
        renderPrerequisitesStep();
        await settle();

        expect(screen.getByTestId('prerequisites-check-failed')).toHaveTextContent(
            'Failed to check prerequisites: No answer came in time.',
        );
    });

    it('Recheck checks again and takes the notice away; nothing checks again on its own', async () => {
        mockRequest.mockResolvedValueOnce(FAILED);
        renderPrerequisitesStep();
        await settle();
        await act(async () => jest.advanceTimersByTime(FRONTEND_TIMEOUTS.UI_UPDATE_DELAY * 10));
        expect(mockRequest).toHaveBeenCalledTimes(1);

        await press(screen.getByRole('button', { name: 'Recheck' }));

        expect(mockRequest).toHaveBeenCalledTimes(2);
        expect(mockRequest).toHaveBeenLastCalledWith('check-prerequisites', expect.objectContaining({ isRecheck: true }));
        expect(screen.queryByTestId('prerequisites-check-failed')).not.toBeInTheDocument();
    });

    it('the check that follows an install says so too, and Recheck can be clicked', async () => {
        const fire = await renderLoadedStep(TWO, 'Node.js');
        fire.fireStatus({ ...NODE_PASSED, status: 'error', canInstall: true, message: 'Node.js is not installed' });
        await press(screen.getByRole('button', { name: 'Install' }));
        const installed = mockOnMessage.mock.calls.find(([type]) => type === 'prerequisite-install-complete')?.[1];
        mockRequest.mockResolvedValueOnce({
            success: false,
            error: plain('Failed to check the rest of the prerequisites'),
        } satisfies SimpleResult);

        await act(async () => {
            installed?.({ index: 0, continueChecking: true });
            jest.advanceTimersByTime(FRONTEND_TIMEOUTS.CONTINUE_CHECK_DELAY);
        });

        expect(mockRequest).toHaveBeenLastCalledWith('continue-prerequisites', { fromIndex: 1 });
        expect(screen.getByTestId('prerequisites-check-failed')).toHaveTextContent(
            'Failed to check the rest of the prerequisites',
        );
        expect(screen.getByRole('button', { name: 'Recheck' })).toBeEnabled();
    });

    it('an install with nothing left to install checks its own row again, not the next one', async () => {
        const fire = await renderLoadedStep(TWO, 'Node.js');
        fire.fireStatus({ ...NODE_PASSED, status: 'error', canInstall: true, message: 'Node.js is not installed' });
        await press(screen.getByRole('button', { name: 'Install' }));
        const installed = mockOnMessage.mock.calls.find(([type]) => type === 'prerequisite-install-complete')?.[1];

        await act(async () => {
            installed?.({
                index: 0, continueChecking: true, nothingToInstall: true,
            } satisfies PrerequisiteInstallCompletePayload);
            jest.advanceTimersByTime(FRONTEND_TIMEOUTS.CONTINUE_CHECK_DELAY);
        });

        expect(mockRequest).toHaveBeenLastCalledWith('continue-prerequisites', { fromIndex: 0 });
    });

    it('CONTROL: a check that finished shows no notice', async () => {
        await renderLoadedStep(TWO, 'Node.js');

        expect(screen.queryByTestId('prerequisites-check-failed')).not.toBeInTheDocument();
    });
});
