/**
 * What a picker that could not read its list offers (PL-106): Retry only while a retry can help,
 * and Fix with AI once it cannot. "Can a retry help?" arrives with the failure (`errorRetryable`,
 * read off the raw words by the extension); with no answer, Retry stays until two retries have not
 * helped. Both the whole wizard screen and a dialog host follow it.
 */

import { mockPostMessage } from '../../../../helpers/webviewClientMock';
import '@testing-library/jest-dom';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { baseLabels, renderContent } from './SelectionStepContent.testUtils';

const user = (): ReturnType<typeof userEvent.setup> =>
    userEvent.setup({ advanceTimers: jest.advanceTimersByTime });

beforeEach(() => {
    mockPostMessage.mockClear();
});

describe('a picker whose list did not load', () => {
    it('offers Retry when a retry can help', () => {
        renderContent({ error: 'Adobe did not answer in time.', errorRetryable: true });

        expect(screen.getByRole('button', { name: 'Retry' })).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'Fix with AI' })).not.toBeInTheDocument();
    });

    it('offers Fix with AI at once when a retry cannot help, and sends the failure with it', async () => {
        renderContent({ error: 'Adobe refused this.', errorRetryable: false });

        expect(screen.queryByRole('button', { name: 'Retry' })).not.toBeInTheDocument();
        await user().click(screen.getByRole('button', { name: 'Fix with AI' }));

        expect(mockPostMessage).toHaveBeenCalledWith('fixOperationWithAi', {
            failureTitle: baseLabels.errorTitle,
            reason: 'Adobe refused this.',
        });
    });

    it('with no answer, offers Retry until two retries have not helped', async () => {
        const onLoad = jest.fn();
        renderContent({ error: 'Adobe refused this.', onLoad });

        await user().click(screen.getByRole('button', { name: 'Retry' }));
        await user().click(screen.getByRole('button', { name: 'Retry' }));

        expect(onLoad).toHaveBeenCalledTimes(2);
        expect(screen.queryByRole('button', { name: 'Retry' })).not.toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Fix with AI' })).toBeInTheDocument();
    });

    it('in a dialog, puts Fix with AI in its footer when a retry cannot help', () => {
        const onOutcome = jest.fn();
        renderContent({
            error: 'Adobe refused this.',
            errorRetryable: false,
            dialogHost: { onOutcome, onWaiting: jest.fn(), onCreate: jest.fn() },
        });

        const outcome = onOutcome.mock.lastCall?.[0];
        expect(outcome.actions.map((action: { label: string }) => action.label)).toEqual([
            'Fix with AI',
        ]);
        outcome.actions[0].onPress();
        expect(mockPostMessage).toHaveBeenCalledWith('fixOperationWithAi', {
            failureTitle: baseLabels.errorTitle,
            reason: 'Adobe refused this.',
        });
    });
});
