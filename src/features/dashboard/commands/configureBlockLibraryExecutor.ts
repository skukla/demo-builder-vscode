/**
 * The Configure shell around pending block library work (EDS-39) — the
 * counterpart of the Check for Updates path in `updates/services/updateApplyService.ts`,
 * around the same installer.
 *
 * The work itself is `services/configureBlockLibraryWork.ts`. This file is the
 * boundary: it fetches the collaborators that work needs, asks for the DA.live
 * session a removal uses, and refreshes the DA.live block list when a block was
 * added or removed. Its result lines go back to the caller, which says them in
 * the progress modal or, with Configure closed, as notifications. It lives beside
 * `configure.ts` rather than in it because that file is far past its size limit.
 *
 * Nothing here runs until the SC presses the apply notification's action:
 * `ConfigureProjectWebviewCommand.republishStorefront` calls it, and so do the
 * agent's `remove_custom_block_library`, for the one library it was asked to remove,
 * and `apply_updates`, for the libraries `configure_project` unticked (EDS-118).
 */

import type * as vscode from 'vscode';
import { ServiceLocator } from '@/core/di/serviceLocator';
import { inBrackets, knownCause } from '@/core/utils/failureSentence';
import { OPERATION_STAGES } from '@/core/utils/operationStages';
import { plainLine, type PlainText } from '@/core/utils/plainText';
import { sanitizeErrorForLogging } from '@/core/validation/SensitiveDataRedactor';
import type { ReportStage } from '@/core/vscode/withOperationProgress';
import {
    applyPendingBlockLibraryWork,
    findPendingBlockLibraryWork,
    type BlockLibraryWorkDeps,
    type BlockLibraryWorkLine,
    type PendingBlockLibraryWork,
} from '@/features/dashboard/services/configureBlockLibraryWork';
import {
    ensureDaLiveAuth,
    getDaLiveAuthService,
    getGitHubServices,
} from '@/features/eds/handlers/edsHelpers';
import { DaLiveContentOperations } from '@/features/eds/services/daLive/daLiveContentOperations';
import { createDaLiveServiceTokenProvider } from '@/features/eds/services/daLive/daLiveTokenProviders';
import { refreshBlockLibraryHeadless } from '@/features/eds/services/refreshBlockLibraryHeadless';
import type { Project } from '@/types/base';
import type { Logger } from '@/types/logger';
import type { StateManager } from '@/types/state';

/** What the Configure command hands over to build the collaborators from. */
export interface BlockLibraryWorkParts {
    context: vscode.ExtensionContext;
    stateManager: StateManager;
    logger: Logger;
}

/**
 * The DA.live block list, once the SC has a session. Undefined when the sign-in
 * is declined: the removal still runs, and its result says the DA.live block
 * list was not updated.
 */
async function daLiveBlockList(
    { context, logger }: BlockLibraryWorkParts,
): Promise<BlockLibraryWorkDeps['uninstall']['daLive']> {
    const session = await ensureDaLiveAuth({ context, logger }, '[Configure]');
    if (!session.authenticated) return undefined;
    const tokenProvider = createDaLiveServiceTokenProvider(getDaLiveAuthService(context));
    return new DaLiveContentOperations(tokenProvider, logger).blockLibOps;
}

/**
 * Rebuild the DA.live block list from the storefront's code and pages
 * and publish it — the dashboard's Refresh Block Library, not a second one. An
 * install needs it (nothing else puts the new blocks in the DA.live picker); a
 * removal needs it to republish the list its rows were just taken out of. Only the
 * added blocks' doc pages are published with it; the rest are live already.
 *
 * A failure is a line, never a throw: the files are already committed.
 */
async function refreshDaLiveBlockList(
    project: Project,
    { context, logger, stateManager }: BlockLibraryWorkParts,
    report: ReportStage,
    addedBlockIds: string[],
): Promise<BlockLibraryWorkLine | undefined> {
    const stage = OPERATION_STAGES.publishingBlockList.label;
    report(stage);
    let said: PlainText | undefined;
    let raw: string;
    try {
        const result = await refreshBlockLibraryHeadless({
            project,
            context,
            logger,
            stateManager,
            onProgress: (message) => report(stage, message),
            // The other doc pages are live already; publishing them all again was
            // the slow half of the refresh (2026-10-15, 37s for 49 pages).
            publishOnlyBlocks: addedBlockIds,
        });
        if (result.success) return undefined;
        raw = sanitizeErrorForLogging(result.agentDetail ?? result.error ?? 'no reason given');
        said = result.error;
    } catch (error) {
        // A throw's raw words go to the log; the line gets a sentence of ours it carries, or a
        // cause the core knows, else none (`failureSentence`'s rule).
        raw = sanitizeErrorForLogging(error as Error);
        said = knownCause(error);
    }
    logger.warn(`[Configure] DA.live block list not refreshed: ${raw}`);
    return {
        level: 'warning',
        text: plainLine`The storefront files were changed, but the DA.live block list was not refreshed${inBrackets(said)}. Run Refresh Block Library from the dashboard.`,
    };
}

/**
 * The same refresh, for the updater's installs (EDS-116): Check for Updates and
 * `apply_updates` hand it to the installer, so blocks they add reach the DA.live
 * picker as Configure's do. Answers the line when the list was not refreshed.
 *
 * @param parts - the boundary's context, state manager and logger
 * @param report - where the refresh's stage is told
 */
export function blockListRefresherFor(
    parts: BlockLibraryWorkParts,
    report: ReportStage,
): (project: Project, addedBlockIds: string[]) => Promise<PlainText | undefined> {
    return async (project, addedBlockIds) =>
        (await refreshDaLiveBlockList(project, parts, report, addedBlockIds))?.text;
}

/**
 * Install the block libraries the project selects and its storefront lacks,
 * remove the ones it has and no longer selects, and answer what happened.
 * Does nothing when no library work is pending.
 *
 * @param project - the project being configured
 * @param parts - the command's context, state manager and logger
 * @param report - each stage as it starts, with the step under it
 * @param pending - only this much of it; all that is pending when left out
 * @returns one line per library, and one more when the DA.live block list was not refreshed
 */
export async function runPendingBlockLibraryWork(
    project: Project,
    parts: BlockLibraryWorkParts,
    report: ReportStage,
    pending: PendingBlockLibraryWork = findPendingBlockLibraryWork(project),
): Promise<BlockLibraryWorkLine[]> {
    if (pending.install.length + pending.remove.length === 0) return [];

    const { context, stateManager, logger } = parts;
    const deps: BlockLibraryWorkDeps = {
        // The context Check for Updates builds for the same installer.
        updateContext: {
            secrets: context.secrets,
            extensionPath: context.extensionPath,
            stateManager,
            logger,
            commandManager: ServiceLocator.getCommandExecutor(),
        },
        uninstall: {
            // The SHARED instance: a fresh one would re-validate against GitHub.
            fileOps: getGitHubServices(context.secrets).fileOperations,
            // Only a removal touches DA.live, so only a removal asks for the session.
            daLive: pending.remove.length > 0 ? await daLiveBlockList(parts) : undefined,
            stateManager,
            logger,
        },
    };

    const { lines, storefrontChanged, addedBlockIds } = await applyPendingBlockLibraryWork(project, deps, report, pending);
    // Before the result is told, so "Added 2 blocks" is true of the DA.live picker too.
    const refreshFailure = storefrontChanged
        ? await refreshDaLiveBlockList(project, parts, report, addedBlockIds)
        : undefined;
    return refreshFailure ? [...lines, refreshFailure] : lines;
}
