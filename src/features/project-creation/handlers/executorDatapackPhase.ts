/**
 * Project Creation — Phase 5c: sample data.
 *
 * Installs the datapack the wizard's Sample Data sub-step recorded. This
 * phase never throws (see the docstring on the function). Extracted from
 * `executor.ts` (2026-08-23 god-file decomposition).
 *
 * @module features/project-creation/handlers/executorDatapackPhase
 */

import type { ProgressTracker } from './shared';
import { OPERATION_STAGES } from '@/core/utils/operationStages';
import { packStage } from '@/core/utils/packStage';
import { plain } from '@/core/utils/plainText';
import { knownPackName } from '@/features/data-installer/handlers/libraryWriter';
import { typesLine } from '@/features/data-installer/services/datapackTypesLine';
import { creationFailure, type InstallFailed, recordCreationInstall } from '@/features/data-installer/services/installFailure';
import { type StepFailure, stepFailureOf } from '@/features/project-creation/services/stepFailure';
import type { Project } from '@/types/base';
import type { HandlerContext } from '@/types/handlers';

/** Said when the install phase itself broke, not the install: its own words go to the log. */
const NOT_INSTALLED = plain('The datapack could not be installed.');

/**
 * PHASE 5c: SAMPLE DATA
 *
 * Installs the datapack the wizard's Sample Data sub-step recorded, into the
 * website/store view Business Structure chose, on the instance Connection has
 * already validated. Runs after the config files exist, because the credentials
 * it needs are read from them.
 *
 * **This phase never throws.** A project is complete and usable without sample data,
 * and by the time an import goes wrong the instance is already partly populated, which
 * the wizard has no rollback for. Failing creation would mark a good project bad and
 * leave the mess anyway. So it resolves its failure instead, and the run pauses on it
 * until the SC fixes the problem or skips the step (`creationPause.ts`, F307).
 *
 * Silence would be the worse failure — the user asked for a pack and has no
 * other way to learn it did not land — so every outcome says something.
 *
 * **The recorded pack is settled first** (step 07, `settleArrivingPack`): a pack an
 * imported or copied project names that cannot be read is replaced by the pack it was
 * made from, or by none, and a colleague's own demo pack is copied into this SC's
 * library; the line says which, and the project records the change.
 */
export async function executeSampleDataPhase(
    context: HandlerContext,
    project: import('@/types/base').Project,
    progressTracker: ProgressTracker,
): Promise<StepFailure | undefined> {
    if (!project.datapack) {
        return undefined;
    }
    await settleRecordedPack(context, project, progressTracker);
    const chosen = project.datapack;
    if (!chosen) {
        return undefined;
    }

    // Named for the pack, "Installing Frescopa" (owner, 2026-11-16); "the datapack" when unknown.
    const step = packStage(OPERATION_STAGES.installingDatapack, await knownPackName(context, chosen));
    progressTracker(step, 92, OPERATION_STAGES.installingDatapack.detail);

    try {
        const { installSampleData } = await import(
            '@/features/data-installer/services/projectDatapackInstall'
        );
        const { buildSampleDataDeps } = await import(
            '@/features/data-installer/services/projectDatapackInstallDeps'
        );

        const result = await installSampleData(
            project,
            buildSampleDataDeps(context, project, (sd) =>
                // The step stays the step; how far it has got, and the types being
                // installed right now, go on the line under it (progress vocabulary,
                // owner 2026-10-16).
                progressTracker(
                    step,
                    94,
                    typesLine(sd.done, sd.total, sd.processing),
                ),
            ),
        );

        const failure = creationFailure(result);
        progressTracker(
            step,
            96,
            describeSampleDataResult(chosen.name, result, failure),
        );
        await recordOutcome(context, project, failure);
        return stepFailureOf(failure?.shown, failure?.reason);
    } catch (error) {
        // Belt and braces: installSampleData already swallows its own failures,
        // so reaching here means the wiring broke rather than the import. Still
        // not fatal — see the docstring.
        const raw = error instanceof Error ? error.message : String(error);
        context.logger.warn(`[Sample Data] Phase failed, continuing: ${raw}`);
        // The step line and the pause say it in our words; the raw text goes to the log and,
        // as `agentDetail`, to an agent (PL-124, DI-27).
        const failure: InstallFailed = { shown: NOT_INSTALLED, reason: raw };
        progressTracker(step, 96, NOT_INSTALLED);
        await recordOutcome(context, project, failure);
        return stepFailureOf(failure.shown, failure.reason);
    }
}

/**
 * Put the outcome on the project (step-04 S7, `installFailure.ts`): a run that did not succeed is
 * recorded, so the card says "Install failed" rather than wearing the installed check; a success
 * clears an earlier failure of the same datapack. Saved here, because an Edit's install saves
 * nothing after it. Never throws.
 */
async function recordOutcome(context: HandlerContext, project: Project, failure: InstallFailed | undefined): Promise<void> {
    if (!project.datapack) return;
    try {
        if (recordCreationInstall(project, project.datapack, failure, new Date())) {
            await context.stateManager.saveProject(project);
        }
    } catch (error) {
        context.logger.warn(`[Sample Data] The install's outcome could not be recorded: ${error instanceof Error ? error.message : String(error)}`);
    }
}

/** Settle the recorded pack before the install. Never throws: the install then runs as recorded. */
async function settleRecordedPack(
    context: HandlerContext,
    project: import('@/types/base').Project,
    progressTracker: ProgressTracker,
): Promise<void> {
    try {
        const { settleArrivingPack } = await import('@/features/data-installer/services/arrivingPack');
        const { arrivalDepsFor } = await import('@/features/data-installer/handlers/recordedPackHandlers');
        const arrival = await settleArrivingPack(project, arrivalDepsFor(context));
        if (arrival.note) {
            context.logger.info(`[Sample Data] ${arrival.note}`);
            progressTracker(OPERATION_STAGES.installingDatapack.label, 92, arrival.note);
        }
        if (arrival.changed) await context.stateManager.saveProject(project);
    } catch (error) {
        context.logger.warn(`[Sample Data] The recorded pack could not be checked, installing it as recorded: ${error instanceof Error ? error.message : String(error)}`);
    }
}

/**
 * The line under the step, honest about which of the three outcomes it was. A run that did not start
 * says why in plain words (its failure's `shown`), never the run's raw text (PL-124, DI-27).
 */
function describeSampleDataResult(
    name: string,
    result: { ran: boolean; skipped?: boolean; outcome?: string; reason?: string },
    failure: InstallFailed | undefined,
): string {
    if (result.skipped) {
        return `Skipped datapack \u2014 ${result.reason ?? 'nothing to install'}`;
    }
    if (!result.ran) {
        return failure?.shown ?? NOT_INSTALLED;
    }
    if (result.outcome === 'success') {
        return `Installed ${name}`;
    }
    return `${name} was partly installed. Install it again from the dashboard.`;
}
