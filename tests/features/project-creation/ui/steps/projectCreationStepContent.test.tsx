/**
 * The body of the final wizard step, one view per phase, rendered directly with
 * the flags the step would derive. The step's own suites still reach these views
 * through the step; this one pins each branch of `StepContentArea` on its own,
 * which is what lets the mutation run see the file (EDS-8, 2026-10-08).
 *
 * `GitHubAppInstallDialog` is stubbed to print the props it is handed: the real one
 * polls for the install. The message channel is stubbed so a paused step's buttons
 * can be seen posting their answer (F307).
 */

import { Provider, defaultTheme } from '@adobe/react-spectrum';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import '@testing-library/jest-dom';
import React from 'react';

import type { CreationProgress } from '@/types/webview';

const mockPostMessage = jest.fn();

jest.mock('@/core/ui/utils/vscode-api', () => ({
    vscode: { postMessage: (...args: unknown[]) => mockPostMessage(...args) },
}));

jest.mock('@/features/eds/ui/components/GitHubAppInstallDialog', () => ({
    GitHubAppInstallDialog: (props: {
        owner: string;
        repo: string;
        installUrl: string;
        message: string;
        onInstallDetected: () => void;
    }) => (
        <div data-testid="install-dialog">
            <span data-testid="dialog-owner">{String(props.owner)}</span>
            <span data-testid="dialog-repo">{String(props.repo)}</span>
            <span data-testid="dialog-url">{String(props.installUrl)}</span>
            <span data-testid="dialog-message">{String(props.message)}</span>
            <button onClick={props.onInstallDetected}>installed</button>
        </div>
    ),
}));

// Below the mock on purpose: `jest.mock` hoists above this file's imports only.
import { StepContentArea } from '@/features/project-creation/ui/steps/projectCreationStepContent';
import { plain } from '@/core/utils/plainText';

const BASE = {
    phase: 'creating' as const,
    progress: undefined,
    isActive: false,
    isCompleted: false,
    isOpeningProject: false,
    showGenericError: false,
    isCancelled: false,
    githubAppInstallData: null,
    onGitHubAppInstalled: jest.fn(),
};

type Props = React.ComponentProps<typeof StepContentArea>;

const renderContent = (overrides: Partial<Props>) =>
    render(
        <Provider theme={defaultTheme}>
            <StepContentArea {...BASE} {...overrides} />
        </Provider>
    );

/** A creation-progress event with the fields the body does not read filled in. */
const progressOf = (overrides: Partial<CreationProgress>): CreationProgress => ({
    currentOperation: 'Creating project directory',
    progress: 10,
    message: 'Setting up project structure...',
    logs: [],
    ...overrides,
});

const INSTALL = {
    owner: 'acme',
    repo: 'storefront',
    installUrl: 'https://github.com/apps/aem-code-sync/installations/new',
    message: 'GitHub App installation required for code sync',
};

/** A step that failed and waits for the SC (F307). */
const PAUSED: CreationProgress = {
    currentOperation: 'Installing Release Save Test 2',
    progress: 92,
    message: 'Checking for conflicts',
    logs: [],
    position: { index: 8, total: 11 },
    pause: {
        reason: plain('A category already uses this web address.'),
        actions: ['Fix with AI', 'Check Again'],
        canSkip: true,
    },
};

const user = () => userEvent.setup({ advanceTimers: jest.advanceTimersByTime });

beforeEach(() => {
    mockPostMessage.mockReset();
});

describe('StepContentArea', () => {
    describe('the install dialog', () => {
        it('renders the dialog with the data the pre-flight decided', () => {
            const onInstalled = jest.fn();
            renderContent({
                phase: 'github-app-install',
                githubAppInstallData: INSTALL,
                onGitHubAppInstalled: onInstalled,
            });

            expect(screen.getByTestId('dialog-owner')).toHaveTextContent('acme');
            expect(screen.getByTestId('dialog-repo')).toHaveTextContent('storefront');
            expect(screen.getByTestId('dialog-url')).toHaveTextContent(INSTALL.installUrl);
            expect(screen.getByTestId('dialog-message')).toHaveTextContent(INSTALL.message);
            screen.getByRole('button', { name: 'installed' }).click();
            expect(onInstalled).toHaveBeenCalledTimes(1);
        });

        it('does not render the dialog in the install phase without its data', () => {
            const { container } = renderContent({ phase: 'github-app-install' });

            expect(screen.queryByTestId('install-dialog')).not.toBeInTheDocument();
            expect(container.textContent).toBe('');
        });

        it('does not show the dialog outside the install phase, even with its data left over', () => {
            // The pre-flight's data outlives the install: once the run resumes, the
            // screen is the running step, not the dialog again.
            renderContent({
                phase: 'creating',
                githubAppInstallData: INSTALL,
                isActive: true,
                progress: progressOf({ currentOperation: 'Getting the code' }),
            });

            expect(screen.queryByTestId('install-dialog')).not.toBeInTheDocument();
            expect(screen.getByText('Getting the code')).toBeInTheDocument();
        });
    });

    describe('a paused step', () => {
        it('shows the step, why it failed and its buttons in place of the spinner', () => {
            renderContent({ isActive: true, progress: PAUSED });

            expect(screen.getByText('Installing Release Save Test 2 (8 of 11)')).toBeInTheDocument();
            expect(screen.getByText('A category already uses this web address.')).toBeInTheDocument();
            // The first action is the one the step recommends, so it is the accent button.
            expect(screen.getByRole('button', { name: 'Fix with AI' })).toHaveAttribute(
                'data-variant',
                'accent',
            );
            expect(screen.getByRole('button', { name: 'Check Again' })).toHaveAttribute(
                'data-variant',
                'secondary',
            );
            expect(screen.queryByText('Checking for conflicts')).not.toBeInTheDocument();
        });

        it('posts the button pressed to the extension', async () => {
            renderContent({ isActive: true, progress: PAUSED });

            await user().click(screen.getByRole('button', { name: 'Check Again' }));

            expect(mockPostMessage).toHaveBeenCalledWith('creation-pause-answer', {
                answer: 'Check Again',
            });
        });

        it('shows the running step again once the pause is taken down', () => {
            renderContent({ isActive: true, progress: { ...PAUSED, pause: undefined } });

            expect(screen.getByText('Checking for conflicts')).toBeInTheDocument();
            expect(screen.queryByRole('button', { name: 'Check Again' })).not.toBeInTheDocument();
        });
    });

    describe('while creation runs', () => {
        it('shows the operation, its detail and the stage expectation from the shared table', () => {
            renderContent({
                isActive: true,
                progress: progressOf({
                    currentOperation: 'Getting the code',
                    message: 'git clone…',
                }),
            });

            expect(screen.getByText('Getting the code')).toBeInTheDocument();
            expect(screen.getByText('git clone…')).toBeInTheDocument();
            expect(screen.getByText('Usually under a minute')).toBeInTheDocument();
            expect(screen.queryByText('This could take up to 3 minutes')).not.toBeInTheDocument();
        });

        // The same three lines as every progress surface (progress vocabulary, owner
        // 2026-10-16): the step with its place in the run, what it is doing, and the
        // step's expectation with the whole run's clock.
        it('numbers the step and joins its expectation to the run clock', () => {
            const startedAt = 1_760_000_000_000;
            jest.setSystemTime(startedAt + 65_000);

            renderContent({
                isActive: true,
                progress: progressOf({
                    currentOperation: 'Installing components',
                    message: 'Installing dependencies',
                    position: { index: 4, total: 9 },
                    startedAt,
                }),
            });

            expect(screen.getByText('Installing components (4 of 9)')).toBeInTheDocument();
            expect(screen.getByText('Installing dependencies')).toBeInTheDocument();
            expect(screen.getByText('Usually under a minute · 1 minute, 5 seconds')).toBeInTheDocument();
        });

        it('shows no number for a step outside the run’s list', () => {
            renderContent({
                isActive: true,
                progress: progressOf({ currentOperation: 'Preparing the project', message: 'Removing old files' }),
            });

            expect(screen.getByText('Preparing the project')).toBeInTheDocument();
        });

        it('falls back to the whole-run estimate for a stage the table does not name', () => {
            renderContent({
                isActive: true,
                progress: progressOf({ currentOperation: 'Doing something new' }),
            });

            expect(screen.getByText('This could take up to 3 minutes')).toBeInTheDocument();
        });

        it('reads Processing when the operation is blank', () => {
            renderContent({ isActive: true, progress: progressOf({ currentOperation: '' }) });

            expect(screen.getByText('Processing')).toBeInTheDocument();
        });

        it('is not the running view without a progress event, even when active', () => {
            renderContent({ isActive: true, progress: undefined });

            expect(screen.getByText('Initializing')).toBeInTheDocument();
        });
    });

    describe('when creation finished', () => {
        it('shows the success view', () => {
            renderContent({ isCompleted: true, progress: progressOf({ currentOperation: 'Project Created' }) });

            expect(screen.getByText('Project Created')).toBeInTheDocument();
            expect(screen.queryByText('Click below to view your projects')).not.toBeInTheDocument();
        });

        // PL-101: what the run left to finish, in the owner's words, under the title.
        it.each([
            [2, '2 steps remaining'],
            [1, '1 step remaining'],
        ])('says %i left to finish as "%s" under Project Created', (stepsRemaining, line) => {
            renderContent({
                isCompleted: true,
                progress: progressOf({ currentOperation: 'Project Created', stepsRemaining }),
            });

            expect(screen.getByText('Project Created')).toBeInTheDocument();
            expect(screen.getByText(line)).toBeInTheDocument();
        });

        it('shows the title alone when no step is left', () => {
            renderContent({
                isCompleted: true,
                progress: progressOf({ currentOperation: 'Project Created', stepsRemaining: 0 }),
            });

            expect(screen.queryByText(/remaining/)).not.toBeInTheDocument();
        });

        it('says it is opening the project while Finish Setup takes the SC to it', () => {
            renderContent({ isCompleted: true, isOpeningProject: true, opensDashboard: true });

            expect(screen.getByText('Opening your project')).toBeInTheDocument();
        });

        it('shows the loading transition while the project is being opened', () => {
            renderContent({ isCompleted: true, isOpeningProject: true });

            expect(screen.getByText('Loading your projects')).toBeInTheDocument();
            expect(screen.queryByText('Project Created')).not.toBeInTheDocument();
        });

        it('gives way to the error view when the finished progress carries an error', () => {
            renderContent({
                isCompleted: true,
                showGenericError: true,
                progress: progressOf({ error: plain('boom') }),
            });

            expect(screen.getByText('Project Creation Failed')).toBeInTheDocument();
            expect(screen.getByText('boom')).toBeInTheDocument();
            expect(screen.queryByText('Project Created')).not.toBeInTheDocument();
        });

        it('says "Changes Saved" for an Edit, not "Project Created" (PL-75)', () => {
            renderContent({
                isEdit: true,
                isCompleted: true,
                progress: progressOf({ currentOperation: 'Project Created' }),
            });

            expect(screen.getByText('Changes Saved')).toBeInTheDocument();
            expect(screen.queryByText('Project Created')).not.toBeInTheDocument();
        });

        it('names a failed Edit as saving changes', () => {
            renderContent({
                isEdit: true,
                isCompleted: true,
                showGenericError: true,
                progress: progressOf({ error: plain('boom') }),
            });

            expect(screen.getByText('Saving Changes Failed')).toBeInTheDocument();
        });
    });

    describe('when creation failed or was cancelled', () => {
        it('shows the failure with its reason as a detail line', () => {
            const { container } = renderContent({
                showGenericError: true,
                progress: progressOf({ error: plain('npm ERR! network timeout') }),
            });

            expect(screen.getByText('Project Creation Failed')).toBeInTheDocument();
            expect(screen.getByText('npm ERR! network timeout')).toHaveClass('text-gray-600');
            expect(container.querySelectorAll('.text-gray-600')).toHaveLength(1);
        });

        it('shows the cancelled heading with no detail line', () => {
            const { container } = renderContent({
                showGenericError: true,
                isCancelled: true,
                progress: progressOf({ currentOperation: 'Cancelled' }),
            });

            expect(screen.getByText('Project Creation Cancelled')).toBeInTheDocument();
            expect(container.querySelectorAll('.text-gray-600')).toHaveLength(0);
        });

        it('shows the cancelled heading when cancelled before the first progress event', () => {
            // Cancel pressed during Initializing: there is no progress event to read
            // an error from, and the screen must still say what happened.
            renderContent({ showGenericError: true, isCancelled: true, progress: undefined });

            expect(screen.getByText('Project Creation Cancelled')).toBeInTheDocument();
        });
    });

    describe('the starting window', () => {
        it('shows Initializing before the first progress event', () => {
            renderContent({ phase: 'creating', progress: undefined });

            expect(screen.getByText('Initializing')).toBeInTheDocument();
            expect(screen.getByText('Preparing to create your project')).toBeInTheDocument();
        });

        it('renders nothing for a phase no view covers', () => {
            const { container } = renderContent({ phase: 'failed', progress: undefined });

            expect(container.textContent).toBe('');
        });
    });
});
