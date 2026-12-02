/**
 * Refresh Block Library — shared, UI-free core.
 *
 * Rebuilds the DA.live authoring library from the storefront's code and pages
 * (`buildStorefrontBlockLibrary`, the pipeline's block-library step). Runs
 * `executeEdsPipeline` with `includeBlockLibrary: true` / `skipContent: true` /
 * `skipPublish: true`, retrying once on a mid-pipeline DA.live token expiry.
 *
 * `skipPublish: true` skips the SITE's pages, never the library's: the library
 * publish runs whenever the rebuild produced library paths. It was `false` until
 * 2026-10-15, which re-published every page of the site (86 on the measured run,
 * 17s) on each refresh, for a change that touches none of them.
 *
 * Two callers share this core:
 *   - `RefreshBlockLibraryCommand` — the dashboard kebab action, which wraps it
 *     in a progress notification and success/error toasts.
 *   - `handleRefreshBlockLibraryHeadless` — the `refresh_block_library` MCP tool,
 *     which returns the real result to the agent (not merely "dispatched").
 *
 * Runs in the extension host (uses vscode-coupled services), NOT the MCP proxy.
 */

import type * as vscode from 'vscode';
import { agentDetailOf, knownCause } from '@/core/utils/failureSentence';
import { OPERATION_STAGES } from '@/core/utils/operationStages';
import { plain, plainLine, type PlainText } from '@/core/utils/plainText';
import { withAlwaysIncludedBlockLibraries } from '@/features/components/services/blockLibraryLoader';
import {
    ensureDaLiveAuth,
    getDaLiveAuthService,
    getGitHubServices,
} from '@/features/eds/handlers/edsHelpers';
import { writeBlocksNeedingExamples } from '@/features/eds/services/blockLibrary/examplesNeededRecord';
import { DaLiveContentOperations } from '@/features/eds/services/daLive/daLiveContentOperations';
import { createDaLiveServiceTokenProvider } from '@/features/eds/services/daLive/daLiveTokenProviders';
import { executeEdsPipeline } from '@/features/eds/services/edsPipeline';
import { HelixService } from '@/features/eds/services/helix/helixService';
import { extractResetParams } from '@/features/eds/services/reset/edsResetParams';
import { DaLiveAuthError } from '@/features/eds/services/types';
import type { Project } from '@/types/base';
import type { Logger } from '@/types/logger';
import type { StateManager } from '@/types/state';

const LOG_PREFIX = '[RefreshBlockLibrary]';
const MAX_RETRIES = 1;
const REFRESH_FAILED = plain("The block library couldn't be refreshed.");

/**
 * The refresh's steps, by the pipeline operation that starts each (progress
 * vocabulary slice 2, owner 2026-10-16). An operation not named here (a block code
 * patch, brand assets) is part of the step before it.
 */
const STEP_OF_OPERATION: Readonly<Record<string, string>> = {
    'block-library': OPERATION_STAGES.buildingBlockLibrary.label,
    'eds-settings': OPERATION_STAGES.applyingDaLiveSettings.label,
    'library-publish': OPERATION_STAGES.publishingBlockList.label,
};

/** Result of a headless block-library refresh. */
export interface RefreshBlockLibraryHeadlessResult {
    success: boolean;
    /** Why, for the SC (absent on success); the raw words are in `agentDetail` and the log. */
    error?: PlainText;
    agentDetail?: string;
    /** True when the user cancelled the mid-pipeline DA.live re-auth. */
    cancelled?: boolean;
    /** Rebuilt library paths (present on success). */
    libraryPaths?: string[];
}

/** Dependencies for {@link refreshBlockLibraryHeadless}. */
export interface RefreshBlockLibraryHeadlessDeps {
    project: Project;
    /** Extension context — needed to resolve DA.live/GitHub services. */
    context: vscode.ExtensionContext;
    logger: Logger;
    /**
     * Saves the project once the rebuilt list says which blocks still need an example
     * (EDS-71 step 4c, `examplesNeededRecord.ts`): the dashboard's Draft Examples tile reads it.
     */
    stateManager: Pick<StateManager, 'saveProject'>;
    /** Progress messages, plain (Configure's Republish shows them under its own step). */
    onProgress?: (message: string) => void;
    /**
     * Each progress message with the step it belongs to: "Building block library",
     * "Applying DA.live settings", "Publishing the block list". The dashboard's Refresh
     * Blocks shows the step as line 1 and the message under it.
     */
    onStep?: (stage: string, message: string) => void;
    /**
     * Helix seam. Defaults to a service built from this call's logger and the
     * context's GitHub/DA.live token sources — production never passes it.
     *
     * It exists so a test can hand one in rather than `jest.mock`-ing the module,
     * which is the conversion ADR-016 lists for this file. Nothing here reads the
     * service: it is forwarded to `executeEdsPipeline`, so the seam costs one
     * optional field and removes a module wall.
     */
    helixService?: HelixService;
    /**
     * Publish only these blocks' doc pages and the block list: the blocks a caller
     * just added. Absent publishes every doc page, the full rebuild the dashboard's
     * Refresh Block Library is for.
     */
    publishOnlyBlocks?: string[];
}

/**
 * Rebuild the DA.live block library for `project`, UI-free.
 *
 * Returns the ACTUAL outcome — success with library paths, a cancelled flag when
 * the user declined re-auth, or an error message. The only interactive point is
 * the mid-pipeline DA.live re-auth on token expiry (same conditionally-headless
 * pattern as the mesh deploy's Adobe sign-in): it prompts only when the token
 * has expired, and passes silently otherwise.
 */
export async function refreshBlockLibraryHeadless(
    deps: RefreshBlockLibraryHeadlessDeps,
): Promise<RefreshBlockLibraryHeadlessResult> {
    const { project, context, logger } = deps;

    const paramsResult = extractResetParams(project);
    if (!paramsResult.success) {
        return { success: false, error: plainLine`Cannot refresh block library: ${paramsResult.error}` };
    }
    const params = paramsResult.params;

    // ensureDaLiveAuth and getGitHubServices declare narrowed parameters
    // (exactly the fields they read), so this partial context needs no cast.
    const handlerContext = { context, logger };

    const daLiveAuthService = getDaLiveAuthService(context);
    const tokenProvider = createDaLiveServiceTokenProvider(daLiveAuthService);
    const daLiveContentOps = new DaLiveContentOperations(tokenProvider, logger);
    const { tokenService: githubTokenService, fileOperations: githubFileOps } =
        getGitHubServices(handlerContext.context.secrets);
    const helixService =
        deps.helixService ?? new HelixService(logger, githubTokenService, tokenProvider);

    let stage: string = OPERATION_STAGES.buildingBlockLibrary.label;
    // Every message reaches both callers: plain, and under the step it belongs to.
    const say = (message: string): void => {
        deps.onProgress?.(message);
        deps.onStep?.(stage, message);
    };
    const reportProgress = (info: { operation: string; message: string }): void => {
        stage = STEP_OF_OPERATION[info.operation] ?? stage;
        say(info.message);
    };

    // Deliberately NOT withDaLiveAuthRetry (daLiveAuthRetry.ts), examined
    // 2026-08-22: that wrapper THROWS on a failed re-auth, collapsing "user
    // cancelled" and "re-auth failed" into one Error whose message a caller
    // would have to parse. This headless service's contract is result objects
    // with a typed `cancelled` flag (the MCP tool surfaces it), so the loop
    // stays local. The retry SEMANTICS match the wrapper's on purpose: only
    // DaLiveAuthError retries, bounded attempts, re-auth via ensureDaLiveAuth.
    let attempt = 0;
    while (true) {
        try {
            const result = await executeEdsPipeline(
                {
                    repoOwner: params.repoOwner,
                    repoName: params.repoName,
                    daLiveOrg: params.daLiveOrg,
                    daLiveSite: params.daLiveSite,
                    includeBlockLibrary: true,
                    skipContent: true,
                    skipPublish: true,
                    ...(deps.publishOnlyBlocks ? { publishLibraryBlocksOnly: deps.publishOnlyBlocks } : {}),
                    // Where the block library looks for Adobe's library and real uses;
                    // with skipContent no page is copied from them.
                    contentSource: params.contentSource,
                    accountContentSource: params.accountContentSource,
                    blockLibraries: withAlwaysIncludedBlockLibraries(
                        project.selectedBlockLibraries, project.selectedPackage ?? '',
                    ),
                    demoContentSource: project.demo?.contentSource,
                },
                { daLiveContentOps, githubFileOps, helixService, logger },
                reportProgress,
            );

            if (!result.success) {
                return {
                    success: false,
                    error: result.error ?? REFRESH_FAILED,
                    ...(result.agentDetail ? { agentDetail: result.agentDetail } : {}),
                };
            }
            await recordBlocksNeedingExamples(deps, result.blocksNeedingExamples);
            return { success: true, libraryPaths: result.libraryPaths };
        } catch (error) {
            if (error instanceof DaLiveAuthError && attempt < MAX_RETRIES) {
                attempt++;
                logger.warn(
                    `${LOG_PREFIX} DA.live token expired, attempting re-auth (attempt ${attempt})`,
                );
                say('DA.live session expired. Please re-authenticate');
                const authResult = await ensureDaLiveAuth(handlerContext, LOG_PREFIX);
                if (!authResult.authenticated) {
                    return authResult.cancelled
                        ? {
                              success: false,
                              cancelled: true,
                              error: plain('Refresh cancelled — DA.live re-authentication required'),
                          }
                        : {
                              success: false,
                              error: authResult.error
                                  ? plainLine`DA.live re-authentication failed: ${authResult.error}`
                                  : plain('DA.live re-authentication failed'),
                          };
                }
                say('Resuming block library refresh');
                continue;
            }
            const raw = error instanceof Error ? error.message : String(error);
            logger.error(`${LOG_PREFIX} failed: ${raw}`);
            return { success: false, error: knownCause(error) ?? REFRESH_FAILED, ...agentDetailOf(error) };
        }
    }
}

/**
 * Keep the blocks the rebuilt list left on a placeholder on the project, and save it. The list
 * is already rebuilt, so a save that fails is logged and the refresh still succeeds.
 */
async function recordBlocksNeedingExamples(
    { project, stateManager, logger }: RefreshBlockLibraryHeadlessDeps,
    ids: string[] | undefined,
): Promise<void> {
    if (ids === undefined) return;
    writeBlocksNeedingExamples(project, ids);
    try {
        await stateManager.saveProject(project);
    } catch (error) {
        logger.warn(`${LOG_PREFIX} blocks needing an example not saved: ${(error as Error).message}`);
    }
}
