/**
 * Project Creation — an Edit's Finish without the rebuild (PL-75).
 *
 * Edit's Finish used to rebuild the whole project whatever the SC changed. Two
 * kinds of Edit no longer do:
 * - nothing changed: the project is saved and nothing else runs
 *   (`saveUnchangedEdit`);
 * - only integrations or the mesh were added or removed, or the datapack changed:
 *   just those. Integrations go through the Integrations screen's own Add and
 *   Remove (`addWithSteps`, `removeWithCleanup`), with its checks; a mesh add or
 *   removal republishes the storefront (or, headless, writes the frontend's
 *   settings again) itself. The datapack: `executorEditDatapack`. A move to another
 *   Adobe project or workspace: `executorEditDestination`. A package change on an
 *   Edge Delivery storefront: `executorEditPackage`, last, since its reset builds the
 *   storefront from the finished project.
 *
 * Every question is asked before anything runs.
 *
 * The rebuild never removed anything: an integration unticked in Edit stayed
 * deployed, and its record put it back on the list at the next load. Every
 * integration still ticked was deployed again.
 *
 * @module features/project-creation/handlers/executorEditApply
 */

import * as vscode from 'vscode';
import { RUN_ONCE, type StepRunner } from './creationPause';
import { EDIT_CANCELLED } from './creationStop';
import { integrationProgress, selectedEntry } from './executorAppBuilderPhase';
import {
    applyDatapackChange,
    planDatapackChange,
    type AskSwitchDatapack,
    askSwitchInDialog,
} from './executorEditDatapack';
import {
    applyDestinationChange,
    planDestinationChange,
    type AskLeaveAdobeProject,
} from './executorEditDestination';
import { loadExistingProjectForEdit, saveUnchangedEdit } from './executorEditMode';
import {
    applyPackageChange,
    planPackageChange,
    type AskResetStorefront,
} from './executorEditPackage';
import type { ProgressTracker } from './shared';
import { getAppBuilderComponent } from '@/core/state/appBuilderComponentState';
import { withPhaseSinks } from '@/core/utils/agentPhaseChannel';
import { OPERATION_STAGES } from '@/core/utils/operationStages';
import {
    PlainError,
    plain,
    plainJoin,
    plainLine,
    plainName,
    type PlainText,
} from '@/core/utils/plainText';
import { showPlainWarning } from '@/core/vscode/plainNotice';
import { addWithSteps, refuseAdd } from '@/features/dashboard/handlers/appBuilderComponentAdd';
import { runGuards } from '@/features/dashboard/handlers/appBuilderComponentGuards';
import type { GuardableResult } from '@/features/dashboard/handlers/appBuilderComponentOperation';
import { removeWithCleanup } from '@/features/dashboard/handlers/appBuilderComponentRemove';
import { confirmLeavingAdobeProject } from '@/features/dashboard/handlers/destinationHandlers';
import type { NameMemory } from '@/features/data-installer/services/packNames';
import { reportProjectCreated } from '@/features/project-creation/services/projectFinalizationService';
import { stepFailureOf } from '@/features/project-creation/services/stepFailure';
import {
    appliesInPlace,
    selectionDelta,
} from '@/features/project-creation/ui/wizard/editChanges';
import { integrationStateFromSettings } from '@/features/project-creation/ui/wizard/integrationStateFromSettings';
import type { Project } from '@/types/base';
import type { HandlerContext } from '@/types/handlers';
import { isEdsStackId } from '@/types/typeGuards';
import type { OperationPosition } from '@/types/webviewPayloads';
import type { ProjectCreationConfig } from '@/types/webviewRequests';

/** Asks the SC to confirm removing these integrations, by name. True to go ahead. */
export type ConfirmRemoval = (names: string[]) => Promise<boolean>;

/** The questions an Edit may ask before it runs. Injected so tests answer them. */
export interface EditQuestions {
    removeIntegrations: ConfirmRemoval;
    leaveAdobeProject: AskLeaveAdobeProject;
    switchDatapack: (project: Project, next: string | undefined, memory?: NameMemory) => Promise<boolean>;
    resetStorefront: AskResetStorefront;
}

/** In production: one modal naming what is removed, and Reset's datapack question. */
const ASK_THE_SC: EditQuestions = {
    removeIntegrations: (names) => confirmRemovalModal(names),
    leaveAdobeProject: confirmLeavingAdobeProject,
    resetStorefront: () => confirmStorefrontReset(),
    switchDatapack: askSwitchInDialog,
};

/**
 * Finish an Edit without the rebuild, when it can be.
 *
 * @param context - the handler context
 * @param config - what Finish was given, with the changed choices (`editChanges`)
 * @param progressTracker - the wizard's progress screen
 * @param ask - the questions asked before anything runs
 * @param runStep - runs each add, removal and datapack step; in the wizard a failed
 *   one pauses until the SC fixes it or skips it (F307)
 * @returns true when the Edit is finished; false to run the full rebuild
 * @throws when the SC declines the removal, or (run once) a removal or an add fails
 */
export async function finishEditWithoutRebuild(
    context: HandlerContext,
    config: ProjectCreationConfig,
    progressTracker: ProgressTracker,
    ask: EditQuestions = ASK_THE_SC,
    runStep: StepRunner = RUN_ONCE,
): Promise<boolean> {
    if (await saveUnchangedEdit(context, config, progressTracker)) return true;
    return applyInPlace(context, config, { progressTracker, runStep }, ask);
}

/** How the Edit's steps report and run. */
interface EditRun {
    progressTracker: ProgressTracker;
    /** Runs each step: in the wizard a failed one pauses until fixed or skipped (F307). */
    runStep: StepRunner;
}

/** Do just what the SC changed: integrations added and removed, and the datapack. */
async function applyInPlace(
    context: HandlerContext,
    config: ProjectCreationConfig,
    run: EditRun,
    ask: EditQuestions,
): Promise<boolean> {
    const { progressTracker, runStep } = run;
    const changes = config.editChanges;
    if (!config.editProjectPath || !changes?.length) return false;
    const project = await loadExistingProjectForEdit(config.editProjectPath, context);
    if (!project) return false;
    // The selection as the project records it, read as the wizard read it on opening.
    const before = integrationStateFromSettings({ selections: project.componentSelections });
    const delta = selectionDelta(
        before.selectedAppBuilderComponents ?? [],
        config.selectedAppBuilderComponents ?? [],
    );
    if (!appliesInPlace(changes, delta, isEdsStackId(config.selectedStack))) return false;

    context.logger.info(
        `[Project Edit] Applying in place: adding [${delta.added.join(', ')}], ` +
            `removing [${delta.removed.join(', ')}], changed [${changes.join(', ')}]`,
    );
    const names = delta.removed.map((id) => getAppBuilderComponent(project, id)?.name ?? id);
    if (names.length > 0 && !(await ask.removeIntegrations(names))) {
        throw new PlainError(EDIT_CANCELLED);
    }
    const destination = await planDestinationChange(
        project,
        config,
        changes,
        delta.removed,
        ask.leaveAdobeProject,
    );
    const switchTo: AskSwitchDatapack = (held, next) => ask.switchDatapack(held, next, context.context.globalState);
    const datapack = await planDatapackChange(project, changes, switchTo, config.datapack?.name);
    const packageChange = await planPackageChange(project, changes, ask.resetStorefront);
    if (delta.added.length + delta.removed.length > 0 || destination.moves) {
        const refused = await runGuards(context, project);
        if (refused) throw new PlainError(refused.error);
    }

    // Removals first, so what goes is not moved; the move next, so what is added
    // deploys to the new destination.
    const removing = integrationProgress(progressTracker, OPERATION_STAGES.removingIntegrations.label);
    const warnings = await runEach(delta.removed, removing, runStep, {
        step: OPERATION_STAGES.removingIntegrations.label,
        nameOf: (id) => getAppBuilderComponent(project, id)?.name ?? id,
        run: (id, report) => removeWithCleanup(context, project, id, report),
    });
    await applyDestinationChange(context, project, destination, progressTracker);
    warnings.push(
        ...(await runEach(delta.added, integrationProgress(progressTracker), runStep, {
            step: OPERATION_STAGES.deployingIntegrations.label,
            nameOf: (id) => selectedEntry(config, id)?.name ?? id,
            run: (id, report) => addOne(context, project, config, id, report),
        })),
    );
    // After the integrations, as in creation: a pack lands on the finished project.
    // A datapack part that stopped says why; the rest of the Edit stands (owner Q1).
    const { stopped: datapackStopped, note: datapackNote } = await applyDatapackChange(
        context, project, config, datapack, progressTracker, packageChange.resets, runStep,
    );
    if (datapackStopped) warnings.push(datapackStopped);
    // What the storefront reset finished around joins the Edit's warnings (owner, 2026-11-14); content
    // it kept on purpose is a note, not a warning, as the batch reset says it (owner walk Q6).
    const ending = await applyPackageChange(context, project, config, packageChange, progressTracker);
    warnings.push(...ending.warnings);
    project.lastModified = new Date();
    await context.stateManager.saveProject(project);
    if (warnings.length > 0) void showPlainWarning(plainJoin(warnings));
    const notes = [...(datapackNote ? [datapackNote] : []), ...ending.notes];
    if (notes.length > 0) void vscode.window.showInformationMessage(plainJoin(notes));
    // The sentinel the wizard's progress screen finishes on, with what the Edit left to finish.
    await reportProjectCreated(progressTracker, project, context.logger, 'Changes applied');
    return true;
}

/** A stage reporter, as the Integrations screen's Add and Remove take one. */
type Report = (stage: string, step?: string, position?: OperationPosition) => void;

/**
 * Run an add or a removal for each id, in order, onto the wizard's progress screen
 * the way creation's integration phase reports (one step, each one's own steps under
 * its name). One that fails pauses until the SC fixes it or skips it (F307); run
 * once, the first that fails ends the Edit.
 *
 * @returns what they warned about, to tell the SC
 */
async function runEach(
    ids: string[],
    progress: ReturnType<typeof integrationProgress>,
    runStep: StepRunner,
    each: {
        step: string;
        nameOf: (id: string) => string;
        run: (id: string, report: Report) => Promise<GuardableResult>;
    },
): Promise<PlainText[]> {
    const warnings: PlainText[] = [];
    for (const id of ids) {
        await runStep(each.step, async () => {
            progress.start(each.nameOf(id));
            const result = await withPhaseSinks([progress.nested], () => each.run(id, progress.report));
            if (result.success) {
                warnings.push(...(result.warnings ?? []));
                return undefined;
            }
            const reason = result.error ?? plainLine`${plainName(each.nameOf(id))}: this step did not finish.`;
            // The raw words go with it: the pause offers Retry by them.
            return { ...stepFailureOf(reason, result.agentDetail), reason, error: new PlainError(reason, result.agentDetail) };
        });
    }
    return warnings;
}

/**
 * Add one integration or the mesh the way the Integrations screen adds one, with
 * the settings the wizard recorded for it (an ERP's name) and its API picks.
 */
async function addOne(
    context: HandlerContext,
    project: Project,
    config: ProjectCreationConfig,
    id: string,
    report: Report,
): Promise<GuardableResult> {
    const entry = selectedEntry(config, id);
    if (!entry) return { success: false, error: plainLine`"${plainName(id)}" is not in the catalog. Nothing was added.` };
    const refused = refuseAdd(project, entry);
    if (refused) return { success: false, error: refused.error };
    const settings = config.componentConfigs?.[id];
    if (settings) project.componentConfigs = { ...project.componentConfigs, [id]: settings };
    return addWithSteps(context, project, entry, report, { apis: config.componentApiPicks?.[id] });
}

/**
 * The confirmation before an Edit resets the storefront onto a new package: Reset's
 * own warning, and where hand edits go (the reset is one commit on top, so the code
 * before it stays in the repository's history).
 */
async function confirmStorefrontReset(): Promise<boolean> {
    const choice = await showPlainWarning(
        plain('Reset the storefront to the new package?'),
        {
            modal: true,
            detail: plain("Its code and content are replaced. Hand edits stay in the repository's history."),
        },
        'Reset Storefront',
    );
    return choice === 'Reset Storefront';
}

/** The confirmation before an Edit removes integrations: one modal, every name in it. */
async function confirmRemovalModal(names: string[]): Promise<boolean> {
    const it = names.length === 1 ? plain('it') : plain('them');
    // Joined with " and " between every pair, as before (no helper writes that exact separator).
    const all = names
        .map(plainName)
        .reduce<PlainText>((joined, name, i) => (i === 0 ? name : plainLine`${joined} and ${name}`), plain(''));
    const choice = await showPlainWarning(
        plainLine`Remove ${all}?`,
        { modal: true, detail: plainLine`This undeploys ${it}. You can add ${it} back later.` },
        'Remove',
    );
    return choice === 'Remove';
}
