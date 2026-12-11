/**
 * A Dry Run that failed (PL-106): Retry while a retry can help, then Fix with AI, which opens the SC's
 * AI on the failure's title and reason. A failed dry run recorded nothing, so the problem's own Fix
 * with AI (the recorded dry run) has nothing to read; this one carries the words shown.
 */

import { mockPostMessage } from '../../../../../helpers/webviewClientMock';
import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import '@testing-library/jest-dom';
import type { ResultContent } from '@/features/data-installer/ui/components/importResult';
import { DryRunWindow } from '@/features/data-installer/ui/components/job/DryRunWindow';
import { plain } from '@/core/utils/plainText';

const FAILED: ResultContent = {
    thing: 'Bodea',
    variant: 'error',
    title: plain('Dry Run Failed'),
    message: plain('No answer came in time.'),
    action: 'retry',
};

function renderWindow(result: ResultContent) {
    const handlers = {
        onBack: jest.fn(),
        onInstall: jest.fn(),
        onRetry: jest.fn(),
        onFix: jest.fn(),
        onClose: jest.fn(),
    };
    render(<DryRunWindow result={result} {...handlers} />);
    return handlers;
}

beforeEach(() => jest.clearAllMocks());

describe('a Dry Run that failed', () => {
    it('offers Retry while a retry can help, which runs it again', () => {
        const handlers = renderWindow(FAILED);

        fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
        expect(handlers.onRetry).toHaveBeenCalledTimes(1);
    });

    it('offers Fix with AI once it cannot, opening the AI on the title and reason', () => {
        const handlers = renderWindow({ ...FAILED, action: 'fix' });

        expect(screen.queryByRole('button', { name: 'Retry' })).not.toBeInTheDocument();
        fireEvent.click(screen.getByRole('button', { name: 'Fix with AI' }));
        expect(mockPostMessage).toHaveBeenCalledWith('fixOperationWithAi', {
            failureTitle: 'Dry Run Failed',
            reason: 'No answer came in time.',
        });
        expect(handlers.onRetry).not.toHaveBeenCalled();
        expect(handlers.onFix).not.toHaveBeenCalled();
    });
});
