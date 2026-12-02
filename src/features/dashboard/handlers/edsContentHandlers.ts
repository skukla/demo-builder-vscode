/**
 * Dashboard EDS Content Handlers
 *
 * EDS storefront content operations from the dashboard: sync storefront code,
 * rebuild the DA.live block library, and republish DA.live content to the CDN.
 * Extracted from `dashboardHandlers.ts` for the 500-line handler cap; the parent
 * re-exports everything here so import sites are unchanged.
 *
 * The words still marked `notYetPlain` here are the storefront feature's own strings (its
 * commands' errors, the DA.live sign-in, the content republish); the storefront step of
 * PL-124 slice 5 types them where they are written.
 */

import * as vscode from 'vscode';
import { handleRequestStatus } from './statusHandlers';
import { COMPONENT_IDS } from '@/core/constants';
import { failureSentence } from '@/core/utils/failureSentence';
import { numberedSteps } from '@/core/utils/numberedSteps';
import {
    BLOCK_LIBRARY_OPERATION_ID,
    REPUBLISH_OPERATION_ID,
    SYNC_OPERATION_ID,
} from '@/core/utils/operationIds';
import { OPERATION_STAGES } from '@/core/utils/operationStages';
import { notYetPlain, plain, type PlainText } from '@/core/utils/plainText';
import { getProjectDisplayName } from '@/core/utils/projectDisplayName';
import { narrateOutcomeToModal, progressSurfaceOf } from '@/core/vscode/operationProgress';
import { showPlainError } from '@/core/vscode/plainNotice';
import { withOperationProgress } from '@/core/vscode/withOperationProgress';
import { republishSteps } from '@/features/eds/services/storefront/republishSteps';
import { ErrorCode } from '@/types/errorCodes';
import { MessageHandler } from '@/types/handlers';
import { isEdsProject } from '@/types/typeGuards';

/**
 * What a dashboard storefront button sends: which operation its modal follows,
 * and that it wants one (PL-59 R1).
 */
export interface StorefrontActionPayload {
    id?: string;
    progress?: 'modal';
}

/**
 * Handle 'syncStorefront' message - Push storefront changes and refresh Helix preview/live
 */
export const handleSyncStorefront: MessageHandler<StorefrontActionPayload> = narrateOutcomeToModal(
    async (_context, payload) =>
        // The command owns the commit-message prompt and its own reporting; this
        // only decides WHERE its steps are read. Inside a modal its
        // `BaseCommand.withProgress` stands down and reports there instead (R7).
        withOperationProgress(
            {
                id: payload?.id ?? SYNC_OPERATION_ID,
                title: 'Syncing the Storefront',
                inModal: progressSurfaceOf(payload) === 'modal',
            },
            async () => {
                const outcome = await vscode.commands.executeCommand<{
                    success: boolean;
                    error?: string;
                    cancelled?: boolean;
                }>('demoBuilder.syncStorefront');
                // A cancelled run is not a failure to show: the SC dismissed the
                // commit-message prompt, or the command reported it itself.
                if (outcome?.cancelled) return { success: true };
                const said = outcome?.error;
                const error = said === undefined ? undefined : notYetPlain(said);
                return { success: outcome?.success ?? true, error };
            },
        ),
    (payload) => payload?.id ?? '',
);

/**
 * Handle 'refreshBlockLibrary' message - Rebuild the DA.live block list from the
 * storefront's code and pages.
 *
 * EDS-only: for when blocks were added to or removed from the storefront's
 * repository outside the AI flow. Pages already in the list are kept.
 *
 * Return contract: `{ success: true }` means the command was **dispatched**, not
 * that the rebuild succeeded. The pipeline runs asynchronously under the
 * RefreshBlockLibraryCommand and reports its outcome via VS Code notifications
 * (progress + success/error toasts). The webview does not poll for completion;
 * the kebab item simply fires-and-forgets and the user watches the notification.
 */
export const handleRefreshBlockLibrary: MessageHandler<StorefrontActionPayload> =
    narrateOutcomeToModal(
        async (context, payload) => {
            const project = await context.stateManager.getCurrentProject();
            if (!project) {
                return {
                    success: false,
                    error: plain('No project loaded'),
                    code: ErrorCode.PROJECT_NOT_FOUND,
                };
            }

            if (!isEdsProject(project)) {
                return {
                    success: false,
                    error: plain('Block library refresh applies to EDS projects only'),
                    code: ErrorCode.INVALID_OPERATION,
                };
            }

            return withOperationProgress(
                {
                    id: payload?.id ?? BLOCK_LIBRARY_OPERATION_ID,
                    title: 'Refreshing the Block Library',
                    inModal: progressSurfaceOf(payload) === 'modal',
                },
                async () => {
                    const outcome = await vscode.commands.executeCommand<{
                        success: boolean;
                        error?: string;
                        cancelled?: boolean;
                    }>('demoBuilder.refreshBlockLibrary');
                    if (outcome?.cancelled) return { success: true };
                    const said = outcome?.error;
                    const error = said === undefined ? undefined : notYetPlain(said);
                    return { success: outcome?.success ?? true, error };
                },
            );
        },
        (payload) => payload?.id ?? '',
    );

/**
 * A republish that threw, in our words (the shared `failureSentence`): a PlainError's own sentence
 * after ours; other words stay in the log. The notification and the progress window say the same.
 */
function republishFailed(error: unknown): PlainText {
    return failureSentence(plain('Failed to republish content'), error);
}

const NO_REPOSITORY = plain('Repository information not found. Republish is only available for EDS projects.');
const BAD_REPOSITORY = plain('Invalid repository format');

/**
 * Handle 'republishContent' message - Republish DA.live content to CDN (EDS only)
 *
 * Mirrors the kebab's handleRepublishContent but resolves the project via
 * getCurrentProject(). Reuses republishStorefrontContent and the same EDS
 * metadata reads + DA.live auth + progress notification.
 */
export const handleRepublishContent: MessageHandler<StorefrontActionPayload> =
    narrateOutcomeToModal(async (context, payload) => {
    const project = await context.stateManager.getCurrentProject();
    if (!project) {
        return { success: false, error: plain('No project found'), code: ErrorCode.PROJECT_NOT_FOUND };
    }

    // Read EDS metadata from the storefront component instance
    const edsInstance = project.componentInstances?.[COMPONENT_IDS.EDS_STOREFRONT];
    const repoFullName = edsInstance?.metadata?.githubRepo as string | undefined;
    const daLiveOrg = edsInstance?.metadata?.daLiveOrg as string | undefined;
    const daLiveSite = edsInstance?.metadata?.daLiveSite as string | undefined;

    if (!repoFullName) {
        showPlainError(NO_REPOSITORY);
        return { success: false, error: NO_REPOSITORY };
    }

    const [repoOwner, repoName] = repoFullName.split('/');
    if (!repoOwner || !repoName) {
        showPlainError(BAD_REPOSITORY);
        return { success: false, error: BAD_REPOSITORY };
    }

    const effectiveDaLiveOrg = daLiveOrg || repoOwner;
    const effectiveDaLiveSite = daLiveSite || repoName;

    // withProgressRegister, not vscode.window.withProgress directly: the register
    // is the ONE place a phase fans out to both destinations (the notification and
    // an agent's chat). Calling withProgress here meant every step below reached
    // only the VS Code window — so republishing and syncing content, the long
    // operations an EDS project actually runs, narrated nothing to the chat while
    // mesh deploy did.
    return withOperationProgress(
        {
            id: payload?.id ?? REPUBLISH_OPERATION_ID,
            title: `Republishing ${getProjectDisplayName(project)}`,
            inModal: progressSurfaceOf(payload) === 'modal',
        },
        async (report) => {
            // Each part is a step from the stage table, numbered "(n of N)": the list
            // is known before the run starts (progress vocabulary slice 3, owner
            // 2026-10-16). What a step is doing is the line under it.
            const step = numberedSteps(republishSteps(project), report);
            try {
                context.logger.info(`[Dashboard] Republishing content for ${repoFullName}`);

                step(OPERATION_STAGES.checkingRequirements.label, 'Your DA.live sign-in');
                const { ensureDaLiveAuth, getDaLiveAuthService, getGitHubServices } = await import(
                    '@/features/eds/handlers/edsHelpers'
                );
                const daLiveAuthResult = await ensureDaLiveAuth(context, '[Dashboard]');

                if (!daLiveAuthResult.authenticated) {
                    return {
                        success: false,
                        error: daLiveAuthResult.error
                            ? notYetPlain(daLiveAuthResult.error)
                            : plain('DA.live authentication required'),
                        errorType: 'DALIVE_AUTH_REQUIRED',
                        cancelled: daLiveAuthResult.cancelled,
                    };
                }

                const daLiveAuthService = getDaLiveAuthService(context.context);
                const { tokenService: githubTokenService, fileOperations: githubFiles } = getGitHubServices(
                    context.context.secrets,
                );

                const { republishStorefrontContent } = await import(
                    '@/features/eds/services/storefront/storefrontContentRepublishService'
                );
                const contentResult = await republishStorefrontContent({
                    project,
                    persist: (p) => context.stateManager.saveProject(p),
                    repoOwner,
                    repoName,
                    daLiveOrg: effectiveDaLiveOrg,
                    daLiveSite: effectiveDaLiveSite,
                    secrets: context.context.secrets,
                    logger: context.logger,
                    daLiveAuthService,
                    githubTokenService,
                    githubFiles,
                    stateManager: context.stateManager,
                    onStage: step,
                });

                if (!contentResult.success) {
                    return { success: false, error: contentResult.error === undefined ? undefined : notYetPlain(contentResult.error) };
                }
                if (!contentResult.cdnVerified) {
                    context.logger.warn(
                        '[Dashboard] CDN verification timed out - content may still be propagating',
                    );
                }

                context.logger.info(`[Dashboard] Content republished for ${repoFullName}`);
                // The Finish Setup code step was checked by the republish itself (PL-104 fix 10).
                // Push the new storefront status so the Republish tile drops its
                // amber dot. `buildStatusPayload` carries `edsStorefrontStatus`,
                // and without this the open dashboard keeps rendering whatever it
                // was handed at init. `handleRenameProject` refreshes for the same
                // reason — the title also comes from that payload.
                await handleRequestStatus(context);
                // After a store change, the run ends with what the new store got (EDS-44).
                // One line each, a list of what was done (walk F212).
                return contentResult.storePageLines?.length
                    ? { success: true, details: contentResult.storePageLines.map(notYetPlain) }
                    : { success: true };
            } catch (error) {
                context.logger.error('[Dashboard] Republish failed', error as Error);
                // A modal shows the reason itself, with Debug Logs beside it.
                if (progressSurfaceOf(payload) !== 'modal') {
                    showPlainError(republishFailed(error));
                }
                return { success: false, error: republishFailed(error) };
            }
        },
    );
    },
    (payload) => payload?.id ?? '',
);
