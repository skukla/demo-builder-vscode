/**
 * Removing an App Builder component from the dashboard: guards → the runner's
 * removeAppBuilderComponent, then the outcome — with whatever the removal could
 * not clean up said out loud (Runtime leftovers, Commerce writes not undone, the
 * workspaces it deleted).
 *
 * Split from `appBuilderComponentHandlers.ts` (EDS-8, 2026-10-04), which still
 * re-exports the handler, so the dashboard handler map keeps working.
 *
 * @module features/dashboard/handlers/appBuilderComponentRemove
 */

import { withGuardedComponentProgress } from './appBuilderComponentGuards';
import {
    answerWithWarnings,
    kindNoun,
    resolveComponentTarget,
    type GuardableResult,
} from './appBuilderComponentOperation';
import { postComponentsSnapshot, refreshProjectStatus } from './appBuilderComponentPush';
import { undoErpSetup, type TeardownOutcome } from './erpSetupTeardown';
import { logOwnershipReasons } from './ownershipReasons';
import { ServiceLocator } from '@/core/di/serviceLocator';
import { getAppBuilderComponent, setAppBuilderComponent } from '@/core/state/appBuilderComponentState';
import { OPERATION_STAGES } from '@/core/utils/operationStages';
import {
    plain,
    plainClause,
    plainJoin,
    plainLine,
    plainList,
    plainName,
    type PlainText,
} from '@/core/utils/plainText';
import { narrateOutcomeToModal, progressSurfaceOf } from '@/core/vscode/operationProgress';
import type {
    RuntimeCleanupSummary,
} from '@/features/app-builder/services/appBuilderComponentRunner';
import { removeAppBuilderComponent } from '@/features/app-builder/services/appBuilderRemoveRun';
import type { CommerceDetachResult } from '@/features/app-builder/services/erpDetach';
import { getAppBuilderComponentCatalog } from '@/features/components/services/appBuilderComponentCatalogLoader';
import { isErp, systemsUsedBy } from '@/features/components/services/appBuilderComponentLinks';
import { isMeshNeededByPackage, MESH_NEEDED_NOTE } from '@/features/components/services/demoPackageLoader';
import {
    buildDefaultRunnerDeps,
    buildRunnerDepsContext,
    resolveAppManagementAuth,
} from '@/features/project-creation/services/appBuilderComponentRunnerDeps';
import { applyErpOwnership } from '@/features/project-creation/services/erpOwnershipReconcile';
import type { Project } from '@/types/base';
import { ErrorCode } from '@/types/errorCodes';
import type { MessageHandler, HandlerContext, HandlerResponse } from '@/types/handlers';
import type { OperationPosition } from '@/types/webviewPayloads';

/** Run the removal inside its progress; the guards run inside it, as for an add. */
function runRemove(
    context: HandlerContext,
    project: Project,
    id: string,
    options: { progress: 'modal' | undefined; force: boolean },
): Promise<GuardableResult> {
    const { progress, force } = options;
    return withGuardedComponentProgress(
        context,
        project,
        {
            title: 'Removing',
            id,
            label: getAppBuilderComponent(project, id)?.name ?? id,
            noun: kindNoun(getAppBuilderComponent(project, id)?.kind),
            progress,
        },
        (report) => removeWithCleanup(context, project, id, report, { force }),
    );
}

/**
 * Remove one App Builder component, guards already passed: the runner's removal,
 * what it could not clean up as notes, and the ERP ownership pass after an ERP
 * leaves its integration. The Integrations screen's Remove and an Edit that
 * unticks an integration (PL-75) both remove through this.
 *
 * @param context - the handler context
 * @param project - the project to remove from; updated and saved by the removal
 * @param id - the component's id
 * @param report - the stage reporter
 * @param options.force - the SC's "Remove anyway"
 * @param options.projectGoing - the project itself is being deleted (AB-87): its notes name no
 *   card and no next use of the project
 * @param options.storefrontGoing - that delete took the storefront down too, so it is not
 *   republished and the needed-mesh note is not said; a delete that keeps the storefront
 *   republishes it and says the note, as Remove does (owner, 2026-12-07)
 * @returns the removal's outcome, with its notes as warnings
 */
export async function removeWithCleanup(
    context: HandlerContext,
    project: Project,
    id: string,
    report: (stage: string, step?: string, position?: OperationPosition) => void,
    options: { force?: boolean; projectGoing?: boolean; storefrontGoing?: boolean } = {},
): Promise<GuardableResult> {
    const { force = false, projectGoing = false, storefrontGoing = false } = options;
    // Read before the removal: the entry leaves the map when it succeeds. Only an ERP that
    // leaves changes what the ERPs left own, not a system of another type (AB-85).
    const leavingErpOf = isErp(project, id, getAppBuilderComponentCatalog()) ? getAppBuilderComponent(project, id)?.usedBy : undefined;
    const neededMesh = !storefrontGoing && isNeededMesh(project, id);
    // The store setup first, while the integration's Commerce access stands: its undo and
    // the record of old values go with the entry (owner, 2026-10-19). Not fully undone, the
    // removal stops and the card offers Remove anyway, which goes ahead and says what is left.
    const undone = await undoErpSetup(context, project, id, report);
    if (undone && undone.failed.length > 0 && !force) return stopForSetup(context, project, id, undone);
    if (undone) context.logger.info(`[ERP] Removing ${id}: ${[...undone.done, ...undone.failed, ...undone.reasons].join(' ') || 'nothing to undo in the store'}`);
    // Undeploy is a slow cloud op — telegraph it, or the grid sits frozen
    // while `aio app undeploy` runs with nothing on screen saying so.
    report(OPERATION_STAGES.removing.label);
    // Every phase reports through this — it was left out, so a 3-minute
    // removal read as one line (2026-09-21).
    const deps = buildDefaultRunnerDeps(
        await buildRunnerDepsContext(context, project, {
            authManager: ServiceLocator.getAuthenticationService(),
            commandManager: ServiceLocator.getCommandExecutor(),
        }),
        (message, subMessage, position) => report(message, subMessage, position),
    );
    const removed = withCleanupNotes(
        getAppBuilderComponent(project, id)?.name ?? id,
        await removeAppBuilderComponent(project, id, deps, { force, ...(storefrontGoing ? { storefrontGoing } : {}) }),
        projectGoing,
    );
    // Said again after the removal, for an agent: it never saw the Remove dialog.
    if (removed.success && neededMesh) {
        return { ...removed, warnings: [...(removed.warnings ?? []), MESH_NEEDED_NOTE] };
    }
    if (removed.success && undone && undone.failed.length > 0) {
        const left = plainLine`Its store setup was not fully undone: ${plainJoin(undone.failed)}`;
        return { ...removed, warnings: [...(removed.warnings ?? []), left] };
    }
    if (!removed.success || !leavingErpOf) return removed;
    return applyOwnershipAfterRemove(context, removed, project, { integrationId: leavingErpOf, report, projectGoing });
}

/**
 * Whether the component is a mesh the project's package needs, so its removal says so. Not asked when
 * a project delete took the storefront down too: nothing is left that needs it.
 */
function isNeededMesh(project: Project, id: string): boolean {
    return getAppBuilderComponent(project, id)?.kind === 'mesh' && isMeshNeededByPackage(project.selectedPackage, project.selectedStack);
}

/**
 * Stop a removal whose store setup was not fully undone: nothing is taken down, the card says
 * why and offers Remove anyway (the `removalStopped` a stopped teardown sets).
 */
async function stopForSetup(context: HandlerContext, project: Project, id: string, undone: TeardownOutcome): Promise<GuardableResult> {
    const why = plainLine`Its store setup was not fully undone, so nothing was removed. ${plainJoin(undone.failed)}`;
    // Commerce's own words behind the stop, for an agent and the log; the card shows ours.
    const reasons = undone.reasons.join(' ');
    if (reasons) context.logger.warn(`[ERP] Removal of ${id} stopped: ${reasons}`);
    const state = getAppBuilderComponent(project, id);
    if (state) await context.stateManager.saveProject(setAppBuilderComponent(project, id, { ...state, removalStopped: why }));
    await postComponentsSnapshot(context);
    return { success: false, error: why, code: ErrorCode.COMPONENT_REMOVAL_STOPPED, ...(reasons ? { agentDetail: reasons } : {}) };
}

/**
 * An ERP taken out of its integration leaves the others' rules as they were, so the products it
 * owned belonged to nobody (AB-70). The pass runs when the integration still serves an ERP:
 * one left goes back to owning everything; several left are told how many products nobody
 * owns. What the pass says joins the removal's warnings; the removal stands either way. During a
 * project delete its failure names no card, since the card goes with the project.
 */
async function applyOwnershipAfterRemove(
    context: HandlerContext,
    removed: GuardableResult,
    project: Project,
    options: { integrationId: string; report: (message: string, subMessage?: string) => void; projectGoing: boolean },
): Promise<GuardableResult> {
    const { integrationId, report, projectGoing } = options;
    const credentials = context.context?.secrets;
    const catalog = getAppBuilderComponentCatalog();
    const erpsLeft = systemsUsedBy(project, integrationId, catalog).filter((id) => isErp(project, id, catalog));
    if (erpsLeft.length === 0) return removed;
    const authManager = ServiceLocator.getAuthenticationService();
    const applied = await applyErpOwnership(
        project,
        integrationId,
        {
            authManager,
            credentials,
            getAuth: () => resolveAppManagementAuth(project, authManager),
            onProgress: (step) => report(OPERATION_STAGES.loadingErpDemoData.label, step),
        },
        'remove',
    );
    // The pass's raw words, for an agent and the log; the warnings say ours.
    logOwnershipReasons(context, applied);
    const fill = projectGoing ? plain('') : plain(" Use Fill ERPs from Commerce on the integration's card.");
    const said =
        applied.status === 'applied'
            ? applied.notes
            : [plainLine`Ownership was not applied across the remaining ERPs: ${applied.detail}${fill}`];
    return { ...removed, warnings: [...(removed.warnings ?? []), ...said] };
}

/**
 * What the removal left behind, as notes ahead of its own: they belong to the run's
 * result so the modal ends on them, not to the answer alone.
 */
function withCleanupNotes(displayName: string, removed: GuardableResult, projectGoing = false): GuardableResult {
    if (!removed.success) return removed;
    const own = [runtimeWarning(displayName, removed.runtimeCleanup, projectGoing), detachWarning(displayName, removed.commerceDetach)]
        .filter((note): note is PlainText => Boolean(note));
    const notes = [...own, ...(removed.warnings ?? [])];
    return notes.length > 0 ? { ...removed, warnings: notes } : removed;
}

/** Tell the grid the removal ended, and answer the caller — with any cleanup warning. */
async function reportRemoveOutcome(
    context: HandlerContext,
    result: GuardableResult,
    progress: 'modal' | undefined,
): Promise<HandlerResponse> {
    if (!result.success) {
        const { agentDetail } = result;
        const raw = agentDetail ? { agentDetail } : {};
        if (result.code !== ErrorCode.COMPONENT_REMOVAL_STOPPED) {
            return { success: false, error: result.error, ...raw };
        }
        // The stop is saved on the record; the card shows it and offers Remove
        // anyway once the snapshot arrives. The code tells an agent the same.
        await postComponentsSnapshot(context);
        return { success: false, error: result.error, code: result.code, ...raw };
    }
    // The entry left the persisted map — without a snapshot the card lingers.
    await postComponentsSnapshot(context);
    await refreshProjectStatus(context);

    const cleanup = result.runtimeCleanup;
    const commerceDetach = result.commerceDetach;
    return answerWithWarnings(
        {
            ...(cleanup ? { runtimeCleanup: cleanup } : {}),
            ...(commerceDetach ? { commerceDetach } : {}),
            ...workspaceNote(result.workspacesDeleted),
        },
        result.warnings ?? [],
        progress,
        result.agentDetail,
    );
}

/** Handle 'removeAppBuilderComponent' — guards → D1 removeAppBuilderComponent {id} (confirm is UI-side). */
export const handleRemoveAppBuilderComponent: MessageHandler<{
    id?: string;
    /** The SC's "Remove anyway": only a literal true counts. */
    force?: boolean;
    /** `'modal'` when the SC started it from the integrations screen (PL-59). */
    progress?: 'modal';
}> = narrateOutcomeToModal(
    async (context, payload) => {
        const target = await resolveComponentTarget(context, payload?.id);
        if (!target.ok) return target.error;
        const { id, project } = target;

        // Read before the removal: the entry leaves the map when it succeeds.
        const progress = progressSurfaceOf(payload);
        const result = await runRemove(context, project, id, { progress, force: payload?.force === true });
        return reportRemoveOutcome(context, result, progress);
    },
    (payload) => payload?.id,
);

/**
 * What a removal says about the workspaces it deleted: Adobe deletes a workspace's Runtime
 * space about 11 minutes after the workspace (measured 2026-09-27), and a background check
 * confirms it.
 */
function workspaceNote(deleted: string[] | undefined): { workspaces?: string } {
    if (!deleted || deleted.length === 0) return {};
    return {
        workspaces:
            `Deleted the ${deleted.join(' and ')} workspace${deleted.length > 1 ? 's' : ''}. ` +
            'Adobe finishes deleting its Runtime space in about 10 minutes; Demo Builder checks, and says so if it does not.',
    };
}

/**
 * The unfinished Runtime cleanup, said out loud (AB-7), or undefined. During a project delete it
 * says what is left and stops there: there is no project to use again.
 */
function runtimeWarning(displayName: string, cleanup: RuntimeCleanupSummary | undefined, projectGoing: boolean): PlainText | undefined {
    const stillRunning = cleanup?.failed ?? [];
    if (!cleanup || (stillRunning.length === 0 && cleanup.verified)) {
        return undefined;
    }
    const name = plainName(displayName);
    if (cleanup.goneWithWorkspace) {
        const what =
            stillRunning.length > 0
                ? plainLine`${stillRunning.length} item(s) Runtime would not delete`
                : plain('what could not be checked');
        return plainLine`${name} was removed. ${what} go with the ${plainName(cleanup.goneWithWorkspace)} workspace, which Adobe finishes deleting in about 10 minutes.`;
    }
    const ask = projectGoing ? plain('') : plain(' Ask your AI what is left in Runtime before you use this project again.');
    return plainLine`${name} was removed, but its Runtime cleanup did not finish — ${runtimeDetail(stillRunning, cleanup.note)}.${ask}`;
}

/** What is still in Runtime by name, or why it could not be listed (the Commerce Admin registration included). */
function runtimeDetail(stillRunning: string[], note: PlainText | undefined): PlainText {
    if (stillRunning.length > 0) {
        const items = plainList(stillRunning.map(plainName));
        return plainLine`${stillRunning.length} item(s) are still deployed: ${items}`;
    }
    return note === undefined ? plain('the Runtime namespace could not be listed') : plainClause(note);
}

/** What of the ERP integration's Commerce writes could not be undone, or undefined. */
function detachWarning(displayName: string, detach: CommerceDetachResult | undefined): PlainText | undefined {
    if (detach?.status !== 'failed') {
        return undefined;
    }
    const said = plainLine`${plainName(displayName)} was removed, but not everything it changed in Commerce was undone.`;
    return detach.detail ? plainLine`${said} ${detach.detail}` : said;
}
