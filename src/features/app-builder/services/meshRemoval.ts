/**
 * The remote half of removing an API Mesh: its delete, and what a refused delete means for the
 * removal (AB-99).
 *
 * A mesh is not in Runtime, so nothing of the integration leftover check applies to it. What
 * does apply is the rule that a call which did not do the thing does not say done: a delete
 * that did not go through (refused, timed out, signed out) stops the removal and keeps the
 * mesh's record, the only thing in the project that says where the mesh is. Remove Anyway
 * finishes and says the mesh may still be in that workspace.
 *
 * @module features/app-builder/services/meshRemoval
 */

import type { AppBuilderComponentRunnerDeps, RunnerResult } from './appBuilderComponentRunner';
import { stoppedAfterUndeploy, teardownRemote } from './appBuilderComponentTeardown';
import { targetFor } from './appBuilderDeploySteps';
import { OPERATION_STAGES } from '@/core/utils/operationStages';
import { plain, plainLine, plainName, type PlainText } from '@/core/utils/plainText';
import type { AppBuilderComponentState, Project } from '@/types/base';
import { toError } from '@/types/typeGuards';

/** A mesh delete Adobe refused: why the removal stops, what Remove Anyway warns, and Adobe's words. */
export interface MeshDeleteRefusal {
    reason: PlainText;
    warning: PlainText;
    raw: string;
}

/**
 * Delete a mesh from its workspace. It needs no folder: the org context names the workspace,
 * and the delete runs from an empty folder when its own is gone.
 *
 * @param project - the project the mesh is in
 * @param id - the mesh's component id
 * @param state - the mesh's record
 * @param deps - the runner deps
 * @returns undefined when the mesh is gone, else why it may not be
 */
export async function deleteMeshRemotely(
    project: Project,
    id: string,
    state: AppBuilderComponentState,
    deps: AppBuilderComponentRunnerDeps,
): Promise<MeshDeleteRefusal | undefined> {
    const recorded = project.componentInstances?.[id]?.path;
    const componentPath = recorded && (await deps.componentFolderExists(recorded)) ? recorded : undefined;
    const shownName = state.name ?? project.componentInstances?.[id]?.name ?? id;
    deps.onProgress?.(OPERATION_STAGES.removing.label, `Undeploying ${shownName}`);
    try {
        await teardownRemote(targetFor(project, deps, id), componentPath, 'mesh', deps);
        return undefined;
    } catch (error) {
        const raw = toError(error).message;
        deps.logger.warn(`[AppBuilderComponent Runner] ${id} mesh delete refused: ${raw}`);
        const who = plainName(shownName);
        const where = workspacePhrase(project, state);
        return {
            reason: plainLine`${who} was not deleted from ${where}: the delete did not go through. Its card and Adobe workspace are kept so nothing is left behind unseen. Remove again to try again; Remove Anyway takes it off the project and leaves it in Adobe.`,
            warning: plainLine`${who} may still be in ${where}: its delete did not go through.`,
            raw,
        };
    }
}

/**
 * Stop the removal on a refused mesh delete, saving the reason on the record so the card says
 * it and offers Remove Anyway.
 *
 * @param project - the project, saved with the reason
 * @param state - the mesh's record
 * @param refusal - what the delete answered
 * @param deps - the runner deps
 * @returns the stopped result
 */
export async function stopOnRefusedMeshDelete(
    project: Project,
    state: AppBuilderComponentState,
    refusal: MeshDeleteRefusal,
    deps: AppBuilderComponentRunnerDeps,
): Promise<RunnerResult> {
    state.removalStopped = refusal.reason;
    await deps.saveProject(project);
    return { ...stoppedAfterUndeploy(refusal.reason), agentDetail: refusal.raw };
}

/** The workspace the mesh is in, by name (never its id): its own record's, else the project's. */
function workspacePhrase(project: Project, state: AppBuilderComponentState): PlainText {
    const name = state.workspace?.title ?? state.workspace?.name ?? project.adobe?.workspaceTitle;
    return name ? plainLine`the Adobe workspace ${plainName(name)}` : plain('its Adobe workspace');
}
