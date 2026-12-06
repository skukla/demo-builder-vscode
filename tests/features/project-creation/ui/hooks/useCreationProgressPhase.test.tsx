/**
 * `useCreationProgressPhase`, driven through the step that calls it: which view
 * the final wizard step shows for each shape of creation progress, and what its
 * two buttons actually do. (Moved from ProjectCreationStep-phases on 2026-10-08
 * when the hook left the step, EDS-8; the assertions are unchanged.)
 *
 * The step derives its phase from one field — `creationProgress.currentOperation`
 * — plus `creationProgress.error`, and every screen the SC sees at the end of a
 * build hangs off that derivation. This suite drives all five outcomes and the
 * two transitions out of them (cancel, open project).
 *
 * The stack here is deliberately NOT an EDS one, so the GitHub App pre-flight
 * check is skipped and creation starts immediately. The pre-flight path has its
 * own suite.
 *
 * The last block calls the hook directly, for the flags a caller reads that the
 * step's screens cannot tell apart: activity before any progress, the GitHub App
 * install hold, and where an opening is headed.
 */

import { Provider, defaultTheme } from '@adobe/react-spectrum';
import { act, render, renderHook, screen } from '@testing-library/react';
import '@testing-library/jest-dom';
import React from 'react';

import type { CreationProgress, WizardState } from '@/types/webview';

/** A creation-progress event with the fields the step does not read filled in. */
const progressOf = (overrides: Partial<CreationProgress>): CreationProgress => ({
    currentOperation: 'Creating project directory',
    progress: 10,
    message: 'Setting up project structure...',
    logs: [],
    ...overrides,
});

const mockPostMessage = jest.fn();
const mockOnMessage = jest.fn();
const mockCreateProject = jest.fn();
const mockWebviewClientRequest = jest.fn();

jest.mock('@/core/ui/utils/vscode-api', () => ({
    vscode: {
        postMessage: (...args: unknown[]) => mockPostMessage(...args),
        onMessage: (...args: unknown[]) => mockOnMessage(...args),
        createProject: (...args: unknown[]) => mockCreateProject(...args),
    },
    webviewClient: {
        request: (...args: unknown[]) => mockWebviewClientRequest(...args),
    },
}));

// Below the mocks on purpose: `jest.mock` hoists above this file's imports only.
import { ProjectCreationStep } from '@/features/project-creation/ui/steps/ProjectCreationStep';
import { useCreationProgressPhase } from '@/features/project-creation/ui/hooks/useCreationProgressPhase';
import { TIMEOUTS } from '@/core/utils/timeoutConfig';

import { press, settle } from '../../../../helpers/reactSettle';
import { plain } from '@/core/utils/plainText';

const stateWith = (progress: WizardState['creationProgress']): WizardState =>
    ({
        currentStep: 'create-project',
        projectName: 'my-demo-project',
        selectedStack: 'headless-paas',
        // `buildProjectConfig` warns when a stack is chosen with no package, and
        // the console gate turns that warning into a failure.
        selectedPackage: 'citisignal',
        creationProgress: progress,
    }) as WizardState;

const step = (state: WizardState) => (
    <Provider theme={defaultTheme}>
        <ProjectCreationStep state={state} updateState={jest.fn()} onBack={jest.fn()} />
    </Provider>
);

const renderStep = async (progress: WizardState['creationProgress']) => {
    const view = render(step(stateWith(progress)));
    await settle();
    return view;
};

/**
 * The muted detail line under an error heading.
 *
 * ErrorContent renders the message inside a `Text`, so the detail is an element
 * and not a bare string — which is the difference between showing the reason and
 * showing it as unstyled body text.
 */
const errorDetails = (container: HTMLElement) => container.querySelectorAll('.text-gray-600');

describe('useCreationProgressPhase (through ProjectCreationStep)', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        mockOnMessage.mockReturnValue(jest.fn());
        mockWebviewClientRequest.mockResolvedValue({ success: true, isInstalled: true });
    });

    describe('the view each progress shape produces', () => {
        it('should show the initializing view before the first progress event', async () => {
            await renderStep(undefined);

            expect(screen.getByText('Initializing')).toBeInTheDocument();
            expect(screen.getByRole('button', { name: 'Cancel' })).toBeInTheDocument();
        });

        it('should start in the creating phase on the very first render, before the pre-flight answers', async () => {
            // The pre-flight writes `creating` again once its check resolves, so a
            // wrong INITIAL phase is corrected within a tick and every settled
            // assertion passes. The SC sees that tick: it is the beat in which the
            // footer vanished on the way in from Publish Storefront (2026-08-20).
            // So assert before settling, then settle so the mount effects flush
            // inside act().
            render(step(stateWith(undefined)));

            expect(screen.getByText('Initializing')).toBeInTheDocument();
            expect(screen.getByRole('button', { name: 'Cancel' })).toBeInTheDocument();
            await settle();
        });

        it('should show the running operation while creation is active', async () => {
            await renderStep(progressOf({ currentOperation: 'Cloning components', message: 'git clone…' }));

            expect(screen.getByText('Cloning components')).toBeInTheDocument();
            expect(screen.queryByText('Project Creation Failed')).not.toBeInTheDocument();
            expect(screen.queryByText('Project Creation Cancelled')).not.toBeInTheDocument();
        });

        it('should show the cancelled view, with no detail line, when the operation is Cancelled', async () => {
            const { container } = await renderStep(progressOf({ currentOperation: 'Cancelled' }));

            expect(screen.getByText('Project Creation Cancelled')).toBeInTheDocument();
            expect(errorDetails(container)).toHaveLength(0);
        });

        it('should show the failed view when the operation is Failed with no error text', async () => {
            await renderStep(progressOf({ currentOperation: 'Failed' }));

            expect(screen.getByText('Project Creation Failed')).toBeInTheDocument();
        });

        it('should show the failed view, with the reason, when progress carries an error', async () => {
            const { container } = await renderStep(
                progressOf({
                    currentOperation: 'Installing dependencies',
                    error: plain('npm ERR! network timeout'),
                })
            );

            expect(screen.getByText('Project Creation Failed')).toBeInTheDocument();
            expect(screen.getByText('npm ERR! network timeout')).toBeInTheDocument();
            expect(errorDetails(container)).toHaveLength(1);
        });

        it('should show the success view when the operation is Project Created', async () => {
            await renderStep(progressOf({ currentOperation: 'Project Created' }));

            expect(screen.getByText('Project Created')).toBeInTheDocument();
            expect(screen.getByRole('button', { name: 'View Projects' })).toBeInTheDocument();
        });
    });

    describe('a phase outlives the progress event that set it', () => {
        it('should keep the success view when the progress event is cleared', async () => {
            const { rerender } = await renderStep(progressOf({ currentOperation: 'Project Created' }));
            expect(screen.getByText('Project Created')).toBeInTheDocument();

            rerender(step(stateWith(undefined)));
            await settle();

            expect(screen.getByText('Project Created')).toBeInTheDocument();
            // The footer has to agree: losing progress must not put the step back
            // into its starting window, which offers Cancel instead.
            expect(screen.getByRole('button', { name: 'View Projects' })).toBeInTheDocument();
        });

        it('should keep the cancelled view when the progress event is cleared', async () => {
            const { rerender } = await renderStep(progressOf({ currentOperation: 'Cancelled' }));
            expect(screen.getByText('Project Creation Cancelled')).toBeInTheDocument();

            rerender(step(stateWith(undefined)));
            await settle();

            expect(screen.getByText('Project Creation Cancelled')).toBeInTheDocument();
            expect(screen.getByRole('button', { name: 'Back' })).toBeInTheDocument();
        });
    });

    describe('cancelling', () => {
        it('should start enabled, and read Cancelling… once pressed', async () => {
            await renderStep(progressOf({ currentOperation: 'Cloning components' }));
            const cancel = screen.getByRole('button', { name: 'Cancel' });
            expect(cancel).toBeEnabled();

            await press(cancel);

            expect(mockPostMessage).toHaveBeenCalledWith('cancel-project-creation');
            expect(screen.getByRole('button', { name: 'Cancelling' })).toBeDisabled();
        });
    });

    describe('opening the finished project', () => {
        it('should show the loading view first and post openProject after the transition', async () => {
            await renderStep(progressOf({ currentOperation: 'Project Created' }));

            await press(screen.getByRole('button', { name: 'View Projects' }));

            expect(screen.getByText('Loading your projects')).toBeInTheDocument();
            expect(screen.queryByRole('button', { name: 'View Projects' })).not.toBeInTheDocument();
            expect(mockPostMessage).not.toHaveBeenCalledWith('openProject');

            await act(async () => {
                jest.advanceTimersByTime(TIMEOUTS.PROJECT_OPEN_TRANSITION);
            });

            expect(mockPostMessage).toHaveBeenCalledWith('openProject');
        });

        // Edit came from the project, so it goes back to it, in Edit's words: the
        // last screen said "Click below to view your projects" (owner, 2026-10-17).
        it('in Edit, says the changes are saved and goes back to the project', async () => {
            render(step({ ...stateWith(progressOf({ currentOperation: 'Project Created' })), wizardMode: 'edit' }));
            await settle();

            expect(screen.getByText('Changes Saved')).toBeInTheDocument();
            expect(screen.queryByText('Click below to view your projects')).not.toBeInTheDocument();
            await press(screen.getByRole('button', { name: 'Back to Project' }));
            expect(screen.getByText('Opening your project')).toBeInTheDocument();

            await act(async () => {
                jest.advanceTimersByTime(TIMEOUTS.PROJECT_OPEN_TRANSITION);
            });

            expect(mockPostMessage).toHaveBeenCalledWith('backToProject');
            expect(mockPostMessage).not.toHaveBeenCalledWith('openProject');
        });

        // PL-101: Finish Setup opens the new project's dashboard with its guide, not the list.
        it('Finish Setup opens the project, then asks the extension for its Finish Setup guide', async () => {
            await renderStep(progressOf({ currentOperation: 'Project Created', stepsRemaining: 2 }));

            expect(screen.getByText('2 steps remaining')).toBeInTheDocument();
            await press(screen.getByRole('button', { name: 'Finish Setup' }));
            expect(screen.getByText('Opening your project')).toBeInTheDocument();
            expect(screen.queryByRole('button', { name: 'Finish Setup' })).not.toBeInTheDocument();

            await act(async () => {
                jest.advanceTimersByTime(TIMEOUTS.PROJECT_OPEN_TRANSITION);
            });

            expect(mockPostMessage).toHaveBeenCalledWith('finishSetup');
            expect(mockPostMessage).not.toHaveBeenCalledWith('openProject');
        });
    });
});

// Called directly, not through ProjectCreationStep: the flags the step reads off the hook.
describe('useCreationProgressPhase: the flags the hook hands its caller', () => {
    beforeEach(() => {
        jest.clearAllMocks();
    });

    it('is not active before the first progress event arrives', () => {
        const { result } = renderHook(() => useCreationProgressPhase(undefined, false));

        expect(result.current.phase).toBe('creating');
        expect(result.current.isActive).toBe(false);
    });

    it('holds the GitHub App install phase, not active, while progress is still running', () => {
        const running = progressOf({ currentOperation: 'Cloning components' });
        const { result } = renderHook(() => useCreationProgressPhase(running, false));
        expect(result.current.isActive).toBe(true);

        act(() => result.current.setPhase('github-app-install'));

        expect(result.current.phase).toBe('github-app-install');
        expect(result.current.isGitHubAppInstall).toBe(true);
        expect(result.current.isActive).toBe(false);
    });

    it('in Edit, says the opening is headed for the project dashboard', () => {
        const created = progressOf({ currentOperation: 'Project Created' });
        const { result } = renderHook(() => useCreationProgressPhase(created, true));
        expect(result.current.opensDashboard).toBe(false);

        act(() => result.current.handleOpenProject());

        expect(result.current.isOpeningProject).toBe(true);
        expect(result.current.opensDashboard).toBe(true);
    });

    it('without the Edit flag, opens the projects list', () => {
        const created = progressOf({ currentOperation: 'Project Created' });
        const { result } = renderHook(() => useCreationProgressPhase(created));

        act(() => result.current.handleOpenProject());
        act(() => {
            jest.advanceTimersByTime(TIMEOUTS.PROJECT_OPEN_TRANSITION);
        });

        expect(result.current.opensDashboard).toBe(false);
        expect(mockPostMessage).toHaveBeenCalledWith('openProject');
        expect(mockPostMessage).not.toHaveBeenCalledWith('backToProject');
    });
});
