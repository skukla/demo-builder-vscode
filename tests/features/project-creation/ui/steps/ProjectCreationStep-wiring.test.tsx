/**
 * ProjectCreationStep — what the step hands its body and footer, read off the screen.
 *
 * The step derives three things itself rather than taking them from its hooks: whether the
 * wizard is editing a project (Edit says "Changes Saved" and goes back to the project), the
 * starting window before the first progress event (the footer still offers Cancel), and
 * whether a paused step may be skipped (only while that step is running).
 */

import '../../../../helpers/webviewClientMock';
import { Provider, defaultTheme } from '@adobe/react-spectrum';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import '@testing-library/jest-dom';
import React from 'react';

import {
    mockPostMessage,
    webviewClientHandlers,
} from '../../../../helpers/webviewClientMock';
import { settle } from '../../../../helpers/reactSettle';
import { plain } from '@/core/utils/plainText';
import { TIMEOUTS } from '@/core/utils/timeoutConfig';
import { ProjectCreationStep } from '@/features/project-creation/ui/steps/ProjectCreationStep';
import type { CreationProgress, WizardState } from '@/types/webview';
import type { CreationFailedPayload } from '@/types/webviewPayloads';

const RUNNING: CreationProgress = {
    currentOperation: 'Creating project directory',
    progress: 10,
    message: 'Setting up project structure',
    logs: [],
};

const FINISHED: CreationProgress = {
    currentOperation: 'Project Created',
    progress: 100,
    message: 'Project created successfully',
    logs: [],
};

const PAUSED_SKIPPABLE: CreationProgress = {
    ...RUNNING,
    pause: {
        reason: plain('A category already uses this web address.'),
        actions: ['Check Again'],
        canSkip: true,
    },
};

const GITHUB_APP_MISSING: CreationFailedPayload = {
    error: plain('The AEM Code Sync App is not installed'),
    errorType: 'GITHUB_APP_NOT_INSTALLED',
    errorDetails: {
        owner: 'acme',
        repo: 'storefront',
        installUrl: 'https://github.com/apps/aem-code-sync',
    },
};

function wizardState(overrides: Partial<WizardState> = {}): WizardState {
    return {
        currentStep: 'create-project',
        projectName: 'my-demo-project',
        adobeAuth: { isAuthenticated: true, isChecking: false },
        ...overrides,
    };
}

function step(state: WizardState) {
    return (
        <Provider theme={defaultTheme}>
            <ProjectCreationStep state={state} updateState={jest.fn()} onBack={jest.fn()} />
        </Provider>
    );
}

async function renderStep(state: WizardState) {
    const view = render(step(state));
    await settle();
    return view;
}

const user = () => userEvent.setup({ advanceTimers: jest.advanceTimersByTime });

beforeEach(() => {
    jest.clearAllMocks();
});

describe('ProjectCreationStep — editing an existing project', () => {
    it('says Changes Saved and offers Back to Project when the edit finishes', async () => {
        await renderStep(wizardState({ wizardMode: 'edit', creationProgress: FINISHED }));

        expect(await screen.findByText('Changes Saved')).toBeInTheDocument();
        expect(screen.queryByText('Project Created')).not.toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Back to Project' })).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'View Projects' })).not.toBeInTheDocument();
    });

    it('asks the extension to go back to the project, not to the projects list', async () => {
        await renderStep(wizardState({ wizardMode: 'edit', creationProgress: FINISHED }));

        await user().click(await screen.findByRole('button', { name: 'Back to Project' }));
        act(() => {
            jest.advanceTimersByTime(TIMEOUTS.PROJECT_OPEN_TRANSITION);
        });

        expect(mockPostMessage).toHaveBeenCalledWith('backToProject', undefined);
        expect(mockPostMessage).not.toHaveBeenCalledWith('openProject', undefined);
    });
});

describe('ProjectCreationStep — the footer before and after the run', () => {
    it('offers Cancel before the first progress event arrives', async () => {
        await renderStep(wizardState());

        expect(screen.getByText('Initializing')).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Cancel' })).toBeInTheDocument();
    });

    it('keeps View Projects, not Cancel, when a finished run’s progress is cleared', async () => {
        const view = await renderStep(wizardState({ creationProgress: FINISHED }));
        expect(await screen.findByRole('button', { name: 'View Projects' })).toBeInTheDocument();

        view.rerender(step(wizardState({ creationProgress: undefined })));
        await settle();

        expect(screen.getByRole('button', { name: 'View Projects' })).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'Cancel' })).not.toBeInTheDocument();
    });
});

describe('ProjectCreationStep — Skip This Step on a paused step', () => {
    it('offers Skip This Step while a skippable step waits, and sends that answer', async () => {
        await renderStep(wizardState({ creationProgress: PAUSED_SKIPPABLE }));

        await user().click(screen.getByRole('button', { name: 'Skip This Step' }));

        expect(mockPostMessage).toHaveBeenCalledWith('creation-pause-answer', {
            answer: 'Skip This Step',
        });
    });

    it('does not offer Skip This Step while a step runs without pausing', async () => {
        await renderStep(wizardState({ creationProgress: RUNNING }));

        expect(screen.getByRole('button', { name: 'Cancel' })).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'Skip This Step' })).not.toBeInTheDocument();
    });

    it('does not offer Skip This Step once the step gives way to the GitHub App install', async () => {
        await renderStep(wizardState({ creationProgress: PAUSED_SKIPPABLE }));
        expect(screen.getByRole('button', { name: 'Skip This Step' })).toBeInTheDocument();

        const onCreationFailed = webviewClientHandlers.get('creationFailed');
        if (!onCreationFailed) throw new Error('the step registered no creationFailed listener');
        act(() => onCreationFailed(GITHUB_APP_MISSING));
        await settle();

        expect(screen.getByText('GitHub App Installation Required')).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Cancel' })).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'Skip This Step' })).not.toBeInTheDocument();
    });
});
