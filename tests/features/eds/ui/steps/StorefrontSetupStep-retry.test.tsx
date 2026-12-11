/**
 * StorefrontSetupStep — what a failed run offers beside Cancel (PL-106): Retry while a retry can
 * help, and Fix with AI once it cannot. The run's push says whether a retry can help (`retryable`,
 * read off its raw words by the extension); with no answer, Retry stays until two retries have not
 * helped.
 */

import { mockPostMessage as mockClientPost } from '../../../../helpers/webviewClientMock';
import { fireEvent, screen } from '@testing-library/react';
import {
    pushError,
    renderStep,
    resetDriver,
    startPayloads,
} from './StorefrontSetupStep.driver.testUtils';
import { plain } from '@/core/utils/plainText';

beforeEach(() => {
    resetDriver();
    mockClientPost.mockClear();
});

const labels = (): Array<string | null> =>
    screen.getAllByRole('button').map((button) => button.textContent);

describe('StorefrontSetupStep — a failed run', () => {
    it('offers Retry when a retry can help', () => {
        renderStep();
        pushError({
            message: 'Failed',
            error: plain('GitHub did not answer in time.'),
            retryable: true,
        });

        expect(labels()).toEqual(['Cancel', 'Retry']);
    });

    it('offers Fix with AI at once when a retry cannot help, and sends the failure with it', () => {
        renderStep();
        pushError({ message: 'Failed', error: plain('GitHub refused this.'), retryable: false });

        expect(labels()).toEqual(['Cancel', 'Fix with AI']);
        fireEvent.click(screen.getByRole('button', { name: 'Fix with AI' }));

        expect(mockClientPost).toHaveBeenCalledWith('fixOperationWithAi', {
            failureTitle: 'Storefront Setup Failed',
            reason: 'GitHub refused this.',
        });
    });

    it('with no answer, offers Retry until two retries have not helped', () => {
        renderStep();
        const startsBefore = startPayloads().length;
        pushError({ message: 'Failed', error: plain('Something went wrong.') });
        fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
        pushError({ message: 'Failed', error: plain('Something went wrong.') });
        fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
        pushError({ message: 'Failed', error: plain('Something went wrong.') });

        expect(startPayloads()).toHaveLength(startsBefore + 2);
        expect(labels()).toEqual(['Cancel', 'Fix with AI']);
    });
});
