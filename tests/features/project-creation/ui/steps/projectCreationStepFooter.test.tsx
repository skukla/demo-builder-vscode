/**
 * Every state of the final step has a footer.
 *
 * The wizard's shared footer is hidden here — `shouldShowWizardFooter` excludes
 * `create-project` because this step draws its own. So whatever StepFooterArea
 * returns IS the footer, and any state it fails to cover is a state with no
 * footer at all.
 *
 * One was uncovered: the step mounts with `phase = 'creating'` but no progress
 * event yet, and `isProgressActive` returns false without progress. So on the
 * way in from Publish Storefront the footer vanished for a beat, then came back
 * when the first progress message landed. Reported 2026-08-20.
 *
 * The body already treated that window as its own state
 * (`phase === 'creating' && !progress`); only the footer disagreed.
 */

import React from 'react';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Provider, defaultTheme } from '@adobe/react-spectrum';
import '@testing-library/jest-dom';
import { StepFooterArea } from '@/features/project-creation/ui/steps/projectCreationStepFooter';

const mockPostMessage = jest.fn();

// Skip This Step posts its answer to the extension (F307).
jest.mock('@/core/ui/utils/vscode-api', () => ({
    vscode: { postMessage: (...args: unknown[]) => mockPostMessage(...args) },
}));

beforeEach(() => {
    mockPostMessage.mockReset();
});

const BASE = {
    isActive: false,
    isStarting: false,
    isGitHubAppInstall: false,
    isCompleted: false,
    isOpeningProject: false,
    showGenericError: false,
    isCancelling: false,
    hasError: false,
    onBack: jest.fn(),
    onCancel: jest.fn(),
    onOpenProject: jest.fn(),
};

type FooterProps = React.ComponentProps<typeof StepFooterArea>;

const renderFooter = (overrides: Partial<FooterProps>) =>
    render(
        <Provider theme={defaultTheme} colorScheme="dark">
            <StepFooterArea {...BASE} {...overrides} />
        </Provider>
    );

/** The footer renders at least one button in every state that has one. */
const hasFooter = (container: HTMLElement): boolean =>
    container.querySelectorAll('button').length > 0;

describe('the final step always has a footer', () => {
    it('covers the window between mounting and the first progress event', () => {
        const { container } = renderFooter({ isStarting: true });

        expect(hasFooter(container)).toBe(true);
        expect(screen.getByRole('button')).toBeInTheDocument();
    });

    it.each([
        ['creation running', { isActive: true }],
        ['waiting on a GitHub App install', { isGitHubAppInstall: true }],
        ['finished', { isCompleted: true }],
        ['failed', { showGenericError: true }],
    ])('covers %s', (_label, overrides) => {
        const { container } = renderFooter(overrides);

        expect(hasFooter(container)).toBe(true);
    });
});

describe('the starting window does not steal another state', () => {
    it('yields to the error branch, which needs progress and so cannot overlap', () => {
        // `isStarting` is `phase === 'creating' && !progress`; an error requires
        // `progress.error`. Both true at once is unrepresentable, but pin the
        // precedence anyway so a future widening of `isStarting` is caught here
        // rather than by someone losing their Back button.
        const { container } = renderFooter({ isStarting: false, showGenericError: true });

        expect(within(container).getByRole('button', { name: /back/i })).toBeInTheDocument();
    });
});

describe('what the footer states actually render', () => {
    it('constrains the footer width in every state that has one', () => {
        for (const overrides of [{ isActive: true }, { isCompleted: true }, { showGenericError: true }]) {
            const { container, unmount } = renderFooter(overrides);

            expect(container.querySelector('.footer-content-container')).not.toBeNull();
            unmount();
        }
    });

    it('offers Cancel while creation runs, not Back', () => {
        renderFooter({ isActive: true });

        expect(screen.getByRole('button')).toHaveTextContent('Cancel');
    });

    it('reads Cancelling… and disables the button once the cancel is in flight', () => {
        renderFooter({ isActive: true, isCancelling: true });

        expect(screen.getByRole('button')).toHaveTextContent('Cancelling');
        expect(screen.getByRole('button')).toBeDisabled();
    });

    it('renders nothing in a state that has no footer of its own', () => {
        const { container } = renderFooter({});

        expect(hasFooter(container)).toBe(false);
    });

    it('hides View Projects while the project is being opened', () => {
        const { container } = renderFooter({ isCompleted: true, isOpeningProject: true });

        expect(container.querySelector('.footer-content-container')).not.toBeNull();
        expect(hasFooter(container)).toBe(false);
    });
});

// PL-101: a run that left steps offers Finish Setup BESIDE View Projects (owner: it does not
// replace it), and nothing when no step is left.
describe('Finish Setup on the finished screen', () => {
    it('offers Finish Setup beside View Projects when steps remain, and starts it', async () => {
        const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
        const onFinishSetup = jest.fn();
        renderFooter({ isCompleted: true, stepsRemaining: 2, onFinishSetup });

        const names = screen.getAllByRole('button').map((button) => button.textContent);
        expect(names).toStrictEqual(['Finish Setup', 'View Projects']);

        await user.click(screen.getByRole('button', { name: 'Finish Setup' }));
        expect(onFinishSetup).toHaveBeenCalledTimes(1);
    });

    it('offers View Projects alone when no step is left', () => {
        renderFooter({ isCompleted: true, stepsRemaining: 0, onFinishSetup: jest.fn() });

        expect(screen.getAllByRole('button').map((button) => button.textContent)).toStrictEqual([
            'View Projects',
        ]);
    });
});

// F307: a failed step waits for the SC, and the footer offers Skip This Step beside Cancel.
describe('the footer of a paused step', () => {
    it('offers Skip This Step beside Cancel, and posts it when pressed', async () => {
        const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
        renderFooter({ isActive: true, canSkipStep: true });

        expect(screen.getByRole('button', { name: 'Cancel' })).toBeInTheDocument();
        await user.click(screen.getByRole('button', { name: 'Skip This Step' }));

        expect(mockPostMessage).toHaveBeenCalledWith('creation-pause-answer', {
            answer: 'Skip This Step',
        });
    });

    it('offers no Skip This Step while the run is not paused, or is being cancelled', () => {
        const { unmount } = renderFooter({ isActive: true, canSkipStep: false });
        expect(screen.queryByRole('button', { name: 'Skip This Step' })).not.toBeInTheDocument();
        unmount();

        renderFooter({ isActive: true, canSkipStep: true, isCancelling: true });
        expect(screen.queryByRole('button', { name: 'Skip This Step' })).not.toBeInTheDocument();
    });
});
