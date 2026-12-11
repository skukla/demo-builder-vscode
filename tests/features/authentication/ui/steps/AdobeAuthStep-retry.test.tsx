/**
 * AdobeAuthStep — a sign-in check that failed (PL-106). Beside Sign In Again, it offers Retry (check
 * again) while a retry can help, and Fix with AI once it cannot. The check's push says whether a
 * retry can help (`retryable`, read off its raw words); with no answer, Retry stays until two
 * retries have not helped.
 */

import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import React from 'react';
import '@testing-library/jest-dom';
import {
    AdobeAuthStep,
    baseState,
    cleanupTests,
    mockPostMessage,
    resetMocks,
} from './AdobeAuthStep.testUtils';
import type { AdobeAuthState, WizardState } from '@/types/webview';

const user = (): ReturnType<typeof userEvent.setup> =>
    userEvent.setup({ advanceTimers: jest.advanceTimersByTime });

function renderFailed(adobeAuth: Partial<AdobeAuthState>): void {
    const state = {
        ...baseState,
        adobeAuth: { isAuthenticated: false, isChecking: false, error: 'network', ...adobeAuth },
    } as WizardState;
    render(<AdobeAuthStep state={state} updateState={jest.fn()} setCanProceed={jest.fn()} />);
}

/** The buttons' words, without the shared icon stub's text ("DefaultIcon") in front. */
const labels = (): Array<string | undefined> =>
    screen.getAllByRole('button').map((button) => button.textContent?.replace(/^DefaultIcon/, ''));
const button = (label: string): HTMLElement => screen.getByText(label);

beforeEach(() => {
    resetMocks();
});

afterEach(() => {
    cleanupTests();
});

describe('AdobeAuthStep — a check that failed', () => {
    it('offers Retry beside Sign In Again when a retry can help', () => {
        renderFailed({ retryable: true });

        expect(labels()).toEqual(['Retry', 'Sign In Again']);
    });

    it('offers Fix with AI in its place when a retry cannot help, and sends the failure with it', async () => {
        renderFailed({ retryable: false });

        expect(labels()).toEqual(['Fix with AI', 'Sign In Again']);
        await user().click(button('Fix with AI'));

        expect(mockPostMessage).toHaveBeenCalledWith('fixOperationWithAi', {
            failureTitle: 'Connection Issue',
            reason: "Couldn't connect to Adobe services. Check your internet connection.",
        });
    });

    it('with no answer, offers Retry until two retries have not helped', async () => {
        renderFailed({});

        await user().click(button('Retry'));
        await user().click(button('Retry'));

        expect(labels()).toEqual(['Fix with AI', 'Sign In Again']);
    });
});
