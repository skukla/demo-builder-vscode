/**
 * useWizardNavigation: Continue that Adobe refuses (PL-129). The reason used to go to the webview's
 * console alone, and the SC stood on the same step with nothing said.
 */

import { mockRequest } from '../../../../../helpers/webviewClientMock';
import { act, renderHook } from '@testing-library/react';
import { plain, PlainError } from '@/core/utils/plainText';
import { useWizardNavigation } from '@/features/project-creation/ui/wizard/hooks/useWizardNavigation';
import type { WizardState, WizardStep } from '@/types/webview';

const STEPS: Array<{ id: WizardStep; name: string }> = [
    { id: 'build-your-project', name: 'Build Your Project' },
    { id: 'review', name: 'Review' },
];
const REVOKED = plain('Your access to this organization has changed. Choose a different organization.');
const PROPS = {
    setState: jest.fn(),
    WIZARD_STEPS: STEPS,
    completedSteps: [],
    setCompletedSteps: jest.fn(),
    confirmedSteps: [],
    setConfirmedSteps: jest.fn(),
    highestCompletedStepIndex: -1,
    setHighestCompletedStepIndex: jest.fn(),
    setAnimationDirection: jest.fn(),
    setIsTransitioning: jest.fn(),
    setIsConfirmingSelection: jest.fn(),
};

const onBuild = (projectId: string): WizardState =>
    ({
        currentStep: 'build-your-project',
        adobeProject: { id: projectId, name: 'demo', title: 'Demo' },
        adobeWorkspace: { id: 'ws-1', name: 'Stage' },
    }) as WizardState;

const render = () =>
    renderHook(({ state }: { state: WizardState }) => useWizardNavigation({ ...PROPS, state }), {
        initialProps: { state: onBuild('p-1') },
    });

let consoleError: jest.SpyInstance;

beforeEach(() => {
    jest.clearAllMocks();
    // The refusal is still written to the console: one test asserts it, the rest absorb it.
    consoleError = jest.spyOn(console, 'error').mockImplementation(() => {});
    mockRequest.mockReset();
    mockRequest.mockResolvedValue({ success: true });
});

afterEach(() => consoleError.mockRestore());

describe('Continue that is refused', () => {
    it('says the reason a handler threw, and how to try again', async () => {
        mockRequest.mockRejectedValueOnce(new PlainError(REVOKED, 'ORG_MISMATCH: cannot select project'));
        const { result } = render();

        await act(() => result.current.goNext());

        expect(result.current.continueRefusal).toBe(`${REVOKED} Select Continue to try again.`);
        expect(PROPS.setIsConfirmingSelection).toHaveBeenLastCalledWith(false);
        expect(PROPS.setIsTransitioning).not.toHaveBeenCalled();
        expect(consoleError).toHaveBeenCalledTimes(1);
    });

    it('says the reason a handler answered with, for the workspace too', async () => {
        mockRequest
            .mockResolvedValueOnce({ success: true })
            .mockResolvedValueOnce({ success: false, error: plain('Adobe sign-in required.') });
        const { result } = render();

        await act(() => result.current.goNext());

        expect(mockRequest).toHaveBeenLastCalledWith('select-workspace', { workspaceId: 'ws-1', projectId: 'p-1' });
        expect(result.current.continueRefusal).toBe('Adobe sign-in required. Select Continue to try again.');
    });

    it('never shows words that are not ours', async () => {
        mockRequest.mockRejectedValueOnce(new Error('TypeError: x is undefined'));
        const { result } = render();

        await act(() => result.current.goNext());

        expect(result.current.continueRefusal).toBe('Select Continue to try again.');
    });

    it('goes when Continue works, and when the Adobe project changes', async () => {
        mockRequest.mockRejectedValueOnce(new PlainError(REVOKED));
        const { result, rerender } = render();
        await act(() => result.current.goNext());
        await act(() => result.current.goNext());
        expect(result.current.continueRefusal).toBeUndefined();

        mockRequest.mockRejectedValueOnce(new PlainError(REVOKED));
        await act(() => result.current.goNext());
        expect(result.current.continueRefusal).toBeDefined();

        rerender({ state: onBuild('p-2') });
        expect(result.current.continueRefusal).toBeUndefined();
    });
});
