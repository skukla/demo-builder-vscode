/**
 * What a failed run's window offers (PL-106): Retry only while a retry can help, and Fix with AI
 * once it cannot. "Can a retry help?" arrives on the payload (`retryable`, read off the run's own
 * words by the extension); with no answer, Retry stays until two retries have not helped.
 */

import { mockPostMessage } from '../../../../helpers/webviewClientMock';
import { render, screen } from '@testing-library/react';
import React from 'react';
import {
    OperationProgressModal,
    mockShown,
    resetProgressModalMocks,
    user,
} from './OperationProgressModal.testUtils';
import { plain } from '@/core/utils/plainText';
import type { OperationProgressPayload } from '@/types/webviewPayloads';

const OPERATION = {
    id: 'deploy:erp',
    title: 'Deploying ERP Integration',
    failureTitle: plain("Couldn't Deploy ERP Integration"),
    successTitle: plain('ERP Integration Deployed'),
    thing: 'ERP Integration',
    run: 1,
    resume: false,
};

function failed(retryable?: boolean): OperationProgressPayload {
    const answer = retryable === undefined ? {} : { retryable };
    return { id: OPERATION.id, state: 'failed', error: plain('Adobe refused this.'), ...answer };
}

function renderModal(): { onRetry: jest.Mock } {
    const onRetry = jest.fn();
    render(<OperationProgressModal operation={OPERATION} onRetry={onRetry} onClose={jest.fn()} />);
    return { onRetry };
}

beforeEach(() => {
    resetProgressModalMocks();
});

describe('a failed run', () => {
    it('offers Retry when a retry can help', () => {
        mockShown.progress = failed(true);
        renderModal();

        expect(screen.getByRole('button', { name: 'Retry' })).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'Fix with AI' })).not.toBeInTheDocument();
    });

    it('offers Fix with AI at once when a retry cannot help, and sends the failure with it', async () => {
        mockShown.progress = failed(false);
        renderModal();

        expect(screen.queryByRole('button', { name: 'Retry' })).not.toBeInTheDocument();
        await user().click(screen.getByRole('button', { name: 'Fix with AI' }));

        expect(mockPostMessage).toHaveBeenCalledWith('fixOperationWithAi', {
            failureTitle: "Couldn't Deploy ERP Integration",
            reason: 'Adobe refused this.',
        });
    });

    it('with no answer, offers Retry until two retries have not helped', async () => {
        mockShown.progress = failed();
        const { onRetry } = renderModal();

        await user().click(screen.getByRole('button', { name: 'Retry' }));
        await user().click(screen.getByRole('button', { name: 'Retry' }));

        expect(onRetry).toHaveBeenCalledTimes(2);
        expect(screen.queryByRole('button', { name: 'Retry' })).not.toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Fix with AI' })).toBeInTheDocument();
    });

    it('starts from Retry again when the window closed and the same work runs afresh', async () => {
        mockShown.progress = failed();
        const onRetry = jest.fn();
        const { rerender } = render(
            <OperationProgressModal operation={OPERATION} onRetry={onRetry} onClose={jest.fn()} />
        );
        await user().click(screen.getByRole('button', { name: 'Retry' }));
        await user().click(screen.getByRole('button', { name: 'Retry' }));

        // The window stays mounted with no operation once closed; a fresh start reopens it.
        mockShown.progress = null;
        rerender(<OperationProgressModal operation={null} onRetry={onRetry} onClose={jest.fn()} />);
        mockShown.progress = failed();
        rerender(
            <OperationProgressModal operation={OPERATION} onRetry={onRetry} onClose={jest.fn()} />
        );

        expect(screen.getByRole('button', { name: 'Retry' })).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'Fix with AI' })).not.toBeInTheDocument();
    });

    it('sends Fix with AI with the title alone when the run gave no reason', async () => {
        mockShown.progress = { id: OPERATION.id, state: 'failed', retryable: false };
        renderModal();

        await user().click(screen.getByRole('button', { name: 'Fix with AI' }));

        expect(mockPostMessage).toHaveBeenCalledWith('fixOperationWithAi', {
            failureTitle: "Couldn't Deploy ERP Integration",
            reason: undefined,
        });
    });

    it('keeps the Debug Logs beside either button', () => {
        mockShown.progress = failed(false);
        renderModal();

        expect(screen.getByRole('button', { name: 'Open Debug Logs' })).toBeInTheDocument();
    });
});
