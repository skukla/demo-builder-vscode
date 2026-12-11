/**
 * useProjectCreationPhases — the single-spinner "create Adobe project" flow driver.
 *
 * When the user creates a NEW project from the mesh card, three formerly separate
 * component behaviors run as ONE sequence behind a single centered spinner:
 *
 *   creating  → `create-adobe-project` (commits `adobeProject`, clears the
 *               dependent workspace + cache — what a project-list pick clears)
 *   workspace → `get-workspaces` for the new project, taking the only workspace it
 *               has (AB-24 stopped creating a second one), then commits
 *               `adobeWorkspace` + `workspacesCache`
 *   enabling  → `ensure-mesh-api-subscribed` for the new project's workspace;
 *               the resolved {@link EnsureResult} (success OR failure) is exposed
 *               as `enableResult` for the creation UI
 *
 * Failures park the machine at 'failed' remembering WHICH phase failed
 * (`failedPhase`) — a create failure sends the user back to the form with the
 * inline error, while workspace/enabling failures render a centered Retry view;
 * `retry()` re-enters exactly the failed phase. A per-run cancellation token
 * makes a stale resolve after `reset()`/re-`start()` a no-op. The hook runs NO effects — it is driven imperatively, and the latest
 * org/stack inputs are read through a ref, so no dependency-array loops exist.
 *
 * @module features/project-creation/ui/hooks/useProjectCreationPhases
 */

import { useCallback, useRef, useState } from 'react';
import { webviewClient } from '@/core/ui/utils/vscode-api';
import { failureSentence } from '@/core/utils/failureSentence';
import { plain, type PlainText } from '@/core/utils/plainText';
import { getStackById } from '@/features/components/services/demoPackageLoader';
import type { EnsureResult } from '@/features/project-creation/ui/components/integration-flow/meshApiSubscription';
import type { WizardSessionState, AdobeProject, WizardState, Workspace } from '@/types/webview';

/** The flow's state machine. */
export type ProjectCreationPhase =
    | 'idle'
    | 'creating'
    | 'workspace'
    | 'enabling'
    | 'failed'
    | 'done';

/** The phases that actually run work (and can therefore fail). */
export type ProjectCreationActivePhase = 'creating' | 'workspace' | 'enabling';

/** The handler response envelope (`webviewClient.request` resolves with this). */
interface HandlerResult<T> {
    success: boolean;
    data?: T;
    /**
     * `create-adobe-project`'s post-create refresh, carried on the RESPONSE because
     * this flow has replaced the picker — the only listener for a `get-projects`
     * push — with its centered spinner. Absent when the refresh fetch failed.
     */
    projects?: AdobeProject[];
    error?: PlainText;
    code?: string;
    /** Whether a retry can help, read off the raw words by the handler (PL-106). */
    retryable?: boolean;
}

export interface UseProjectCreationPhasesOptions {
    state: WizardSessionState;
    updateState: (updates: Partial<WizardState>) => void;
    /**
     * When true, the create→workspace flow STOPS at `done` after committing the
     * workspace — it does NOT run the mesh `ensure-mesh-api-subscribed` enable step.
     * The Adobe I/O sub-step (which only provisions a project + workspace, never a
     * mesh) passes this; the mesh card omits it, so its path is unchanged.
     */
    skipEnabling?: boolean;
}

export interface UseProjectCreationPhasesResult {
    phase: ProjectCreationPhase;
    /** The centered-spinner message for the active phase; undefined otherwise. */
    phaseMessage?: string;
    /** The secondary detail line under the phase message; undefined when idle. */
    phaseSubMessage?: string;
    error?: PlainText;
    /** Which phase failed (create failures return to the form; others get Retry). */
    failedPhase?: ProjectCreationActivePhase;
    /** With a failure: whether a retry can help, when the handler could tell (PL-106). */
    retryable?: boolean;
    /** The creation-time subscribe result (success OR failure), exposed for the creation UI. */
    enableResult?: EnsureResult;
    /** The name passed to the current/last run — lets the form re-open prefilled after a create failure. */
    projectName: string;
    /** Begins the flow for a new project name (cancels any in-flight run). */
    start: (name: string) => void;
    /** Re-enters the failed phase only. */
    retry: () => void;
    /** Cancels any in-flight run and returns to idle. */
    reset: () => void;
}

/**
 * The workspace a brand-new project deploys to: the only one it has.
 *
 * This matched the substring "stage" until 2026-09-20, because creation added a
 * Stage workspace beside Adobe's. It no longer does (AB-24), so a new project has
 * exactly one workspace and there is nothing to choose between. Matching a name
 * here would also be wrong under workspace-per-add, where a project accumulates a
 * workspace per integration and which one `find` reaches first is Adobe's ordering,
 * not ours.
 */
function pickWorkspace(workspaces: Workspace[]): Workspace {
    return workspaces[0];
}

/** The exact spinner copy per active phase. */
function phaseMessageFor(phase: ProjectCreationPhase, name: string): string | undefined {
    if (phase === 'creating') return `Creating project "${name}"`;
    if (phase === 'workspace') return 'Setting up workspace';
    if (phase === 'enabling') return 'Enabling API access';
    return undefined;
}

/** A secondary line naming the concrete action behind each phase. */
function phaseSubMessageFor(phase: ProjectCreationPhase): string | undefined {
    if (phase === 'creating') return 'Registering the project in Adobe I/O';
    if (phase === 'workspace') return 'Selecting the workspace';
    if (phase === 'enabling') return 'Subscribing to API Mesh and the I/O Management API';
    return undefined;
}

/**
 * Drives the create → workspace → enable sequence for the mesh card.
 *
 * @param options - wizard state (org + selected stack) and the state updater
 * @returns the phase machine, its message/error, and start/retry/reset controls
 */
export function useProjectCreationPhases({
    state,
    updateState,
    skipEnabling,
}: UseProjectCreationPhasesOptions): UseProjectCreationPhasesResult {
    const [phase, setPhase] = useState<ProjectCreationPhase>('idle');
    const [error, setError] = useState<PlainText | undefined>(undefined);
    const [failedPhase, setFailedPhase] = useState<ProjectCreationActivePhase | undefined>(
        undefined,
    );
    const [retryable, setRetryable] = useState<boolean | undefined>(undefined);
    const [enableResult, setEnableResult] = useState<EnsureResult | undefined>(undefined);
    const [projectName, setProjectName] = useState('');

    // Latest inputs, read at request time — keeps start/retry/reset stable ([] deps)
    // without effects re-triggering on state identity changes.
    const stack = state.selectedStack ? getStackById(state.selectedStack) : undefined;
    const inputs = useRef({
        orgId: state.adobeOrg?.id,
        backendId: stack?.backend,
        frontendId: stack?.frontend,
        updateState,
        skipEnabling,
    });
    inputs.current = {
        orgId: state.adobeOrg?.id,
        backendId: stack?.backend,
        frontendId: stack?.frontend,
        updateState,
        skipEnabling,
    };

    // The run's working context: the typed name + the entities committed so far.
    const runCtx = useRef<{ name: string; project?: AdobeProject; workspace?: Workspace }>({
        name: '',
    });
    // The current run's cancellation token; a stale resolve checks its own token.
    const activeToken = useRef<{ cancelled: boolean } | null>(null);

    /** Cancels any in-flight run and issues the next run's token. */
    const newToken = useCallback((): { cancelled: boolean } => {
        if (activeToken.current) activeToken.current.cancelled = true;
        const token = { cancelled: false };
        activeToken.current = token;
        return token;
    }, []);

    const fail = useCallback((at: ProjectCreationActivePhase, message: PlainText, canRetry?: boolean): void => {
        setFailedPhase(at);
        setError(message);
        setRetryable(canRetry);
        setPhase('failed');
    }, []);

    const runEnable = useCallback(
        async (token: { cancelled: boolean }): Promise<void> => {
            setPhase('enabling');
            const { orgId, backendId, frontendId } = inputs.current;
            const { project, workspace } = runCtx.current;
            try {
                const result = await webviewClient.request<EnsureResult>(
                    'ensure-mesh-api-subscribed',
                    {
                        orgId,
                        projectId: project?.id,
                        workspaceId: workspace?.id,
                        backendId,
                        frontendId,
                    },
                );
                if (token.cancelled) return;
                setEnableResult(result);
                if (result.success) {
                    setPhase('done');
                } else {
                    fail('enabling', result.error ?? plain('Could not enable API access.'));
                }
            } catch (err) {
                if (token.cancelled) return;
                fail('enabling', failureSentence(plain("Enabling API access didn't finish"), err));
            }
        },
        [fail],
    );

    const runWorkspace = useCallback(
        async (token: { cancelled: boolean }): Promise<void> => {
            setPhase('workspace');
            const { orgId, updateState: commit, skipEnabling: skip } = inputs.current;
            try {
                const res = await webviewClient.request<HandlerResult<Workspace[]>>(
                    'get-workspaces',
                    { orgId, projectId: runCtx.current.project?.id },
                );
                if (token.cancelled) return;
                const workspaces = res?.success ? res.data : undefined;
                if (!workspaces || workspaces.length === 0) {
                    fail(
                        'workspace',
                        (!res?.success && res?.error) || plain('No workspaces found in the new project.'),
                        res?.retryable,
                    );
                    return;
                }
                const picked = pickWorkspace(workspaces);
                runCtx.current.workspace = picked;
                commit({
                    adobeWorkspace: { id: picked.id, name: picked.name, title: picked.title },
                    workspacesCache: workspaces,
                });
                // The Adobe I/O sub-step provisions only a project + workspace, so it stops
                // here; the mesh card (no flag) continues into the API-enable step.
                if (skip) {
                    setPhase('done');
                } else {
                    await runEnable(token);
                }
            } catch (err) {
                if (token.cancelled) return;
                fail('workspace', failureSentence(plain('The workspaces could not be read'), err));
            }
        },
        [fail, runEnable],
    );

    const runCreate = useCallback(
        async (token: { cancelled: boolean }): Promise<void> => {
            setPhase('creating');
            const { updateState: commit } = inputs.current;
            try {
                const res = await webviewClient.request<HandlerResult<AdobeProject>>(
                    'create-adobe-project',
                    { name: runCtx.current.name },
                );
                if (token.cancelled) return;
                if (res?.success && res.data) {
                    const project: AdobeProject = {
                        id: res.data.id,
                        name: res.data.name,
                        title: res.data.title,
                        description: res.data.description,
                        org_id: res.data.org_id,
                    };
                    runCtx.current.project = project;
                    // The new project, with its dependent workspace cleared.
                    // `projectsCache` is always written, even as undefined: leaving
                    // the key out keeps the pre-create list, and the picker skips its
                    // auto-load whenever a cache exists — so it would remount showing
                    // a list without the project just created.
                    commit({
                        adobeProject: project,
                        adobeWorkspace: undefined,
                        workspacesCache: undefined,
                        projectsCache: res.projects,
                    });
                    await runWorkspace(token);
                } else {
                    fail('creating', res?.error ?? plain('Could not create the project.'));
                }
            } catch (err) {
                if (token.cancelled) return;
                fail('creating', failureSentence(plain("Creating the project didn't finish"), err));
            }
        },
        [fail, runWorkspace],
    );

    const clearOutcome = useCallback((): void => {
        setError(undefined);
        setRetryable(undefined);
        setFailedPhase(undefined);
        setEnableResult(undefined);
    }, []);

    const start = useCallback(
        (name: string): void => {
            if (!name) return;
            const token = newToken();
            runCtx.current = { name };
            clearOutcome();
            setProjectName(name);
            void runCreate(token);
        },
        [newToken, clearOutcome, runCreate],
    );

    const retry = useCallback((): void => {
        if (!failedPhase) return;
        const token = newToken();
        setError(undefined);
        if (failedPhase === 'creating') {
            void runCreate(token);
        } else if (failedPhase === 'workspace') {
            void runWorkspace(token);
        } else {
            setEnableResult(undefined);
            void runEnable(token);
        }
    }, [failedPhase, newToken, runCreate, runWorkspace, runEnable]);

    const reset = useCallback((): void => {
        // newToken() cancels the in-flight run's own token; the fresh token it hands back
        // is never given to anything, so nothing reads it before the next start()/retry().
        newToken();
        runCtx.current = { name: '' };
        clearOutcome();
        setProjectName('');
        setPhase('idle');
    }, [newToken, clearOutcome]);

    return {
        phase,
        phaseMessage: phaseMessageFor(phase, projectName),
        phaseSubMessage: phaseSubMessageFor(phase),
        error,
        failedPhase,
        retryable,
        enableResult,
        projectName,
        start,
        retry,
        reset,
    };
}
