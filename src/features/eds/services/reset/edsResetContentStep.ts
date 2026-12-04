/**
 * Reset steps 8-11: the EDS content pipeline (clear and copy the demo content,
 * the block library, the EDS settings, purge and publish), with the shared
 * DA.live re-auth retry around it.
 *
 * Extracted from `edsResetService` (EDS-8, 2026-10-08) so that file keeps only the
 * orchestration.
 *
 * @module features/eds/services/reset/edsResetContentStep
 */

import { writeBlocksNeedingExamples } from '../blockLibrary/examplesNeededRecord';
import { authoredSheetRefresh } from '../catalogMenu/authoredSheetRefresh';
import { createCatalogMenuSite } from '../catalogMenu/catalogMenuSiteDeps';
import { withDaLiveAuthRetry } from '../daLive/daLiveAuthRetry';
import type { DaLiveContentOperations } from '../daLive/daLiveContentOperations';
import type { TokenProvider } from '../daLive/daLiveOrgOperations';
import { executeEdsPipeline } from '../edsPipeline';
import type { GitHubFileOperations } from '../github/githubFileOperations';
import type { GitHubTokenService } from '../github/githubTokenService';
import { HelixService } from '../helix/helixService';
import { createPatchReport, addCodeResult, reportUnapplied } from '../patches/patchReportHelper';
import { writeBrokenLinks } from '../storefront/brokenLinksRecord';
import type { LeftoverPagesResult } from '../storefront/leftoverPages';
import type { EdsResetParams } from './edsResetParams';
import { plain, PlainError, type PlainText } from '@/core/utils/plainText';
import { PIPELINE_RESET_STAGE, RESET_STEP } from '@/core/utils/resetStages';
import { withAlwaysIncludedBlockLibraries } from '@/features/components/services/blockLibraryLoader';
import type { HandlerContext } from '@/types/handlers';
import type { StorefrontBrokenLink } from '@/types/webviewPayloads';

/** Map a pipeline progress event to the wizard step number and format the message. */
function mapPipelineProgress(
    info: { operation: string; message: string },
    report: (step: number, message: string) => void,
): void {
    // The pipeline's own message is already the job's line, with real counts. This
    // used to rewrite the publish's message from its progress numbers, which are
    // HALF-way numbers during the preview, shown as pages published (2026-10-16).
    report(RESET_STEP[PIPELINE_RESET_STAGE[info.operation] ?? 'copyingContent'], info.message);
}

/** What the content pipeline hands back to the reset. */
export interface ContentPipelineOutcome {
    contentCopied: number;
    leftoverPages?: LeftoverPagesResult;
    /** The pipeline's sentences for the SC (EDS-55). */
    pipelineWarnings: PlainText[];
    /** The copy's links to pages that do not exist; absent when the content was kept. */
    brokenLinks?: StorefrontBrokenLink[];
}

/**
 * Steps 8-11: Run the EDS content pipeline with automatic DA.live re-auth retry.
 * Returns the number of content files copied, what happened to the pages left
 * over from before (EDS-33), and what the source has that did not arrive (EDS-40).
 */
export async function runContentPipeline(
    params: EdsResetParams,
    repoResetResult: {
        canonicalCodePatchResults?: import('../patches/codePatchRegistry').CodePatchResult[];
    },
    daLiveContentOps: DaLiveContentOperations,
    githubFileOps: GitHubFileOperations,
    githubTokenService: GitHubTokenService,
    tokenProvider: TokenProvider,
    context: HandlerContext,
    report: (step: number, message: string) => void,
): Promise<ContentPipelineOutcome> {
    const {
        repoOwner,
        repoName,
        daLiveOrg,
        daLiveSite,
        contentSource: contentSourceConfig,
        accountContentSource: accountContentSourceConfig,
        includeBlockLibrary = false,
        contentPatches,
        contentPatchSource,
        codePatches,
        codePatchSource,
        brandAssets,
        byomOverlayUrl,
        project,
    } = params;

    // Seed the pipeline's patch report with the canonical-phase code-patch
    // results from `resetRepoToTemplate`. The pipeline appends block-phase
    // results and (eventually) content-patch results to the same report so
    // the final aggregate carries everything the UI surface needs.
    const patchReport = createPatchReport();
    for (const r of repoResetResult.canonicalCodePatchResults ?? []) {
        addCodeResult(patchReport, r);
    }

    // tokenProvider required: DA.live content operations (copy, publish) need IMS token
    const helixService = new HelixService(context.logger, githubTokenService, tokenProvider);
    // The take-out removed the authored-pages sheet before this; when that failed, the old
    // one is still live during the bulk publish, so it is refreshed first (EDS-61).
    const beforeContentPublish = authoredSheetRefresh(
        project,
        createCatalogMenuSite({
            project,
            target: params,
            daLive: daLiveContentOps.sourceOps,
            helix: helixService,
            github: githubFileOps,
            stateManager: context.stateManager,
            logger: context.logger,
            overlay: byomOverlayUrl !== undefined,
        }),
        context.logger,
        '[EdsReset]',
    );
    // The SHARED recovery, not a third hand-rolled copy. Reset, storefront setup
    // and (until 2026-08-16) nothing else each had their own loop; they must agree
    // on when a refusal is retryable, and a divergence there is invisible until a
    // pipeline fails in the field.
    return withDaLiveAuthRetry(
        context,
        async () => {
            const pipelineResult = await executeEdsPipeline(
                {
                    repoOwner,
                    repoName,
                    daLiveOrg,
                    daLiveSite,
                    // Keep-my-current-content: an added demo's content site is gone,
                    // the SC chose to reset the code only (content is not forkable).
                    clearExistingContent: !params.keepContent,
                    skipContent: Boolean(params.keepContent) || !contentSourceConfig,
                    contentSource: contentSourceConfig,
                    accountContentSource: accountContentSourceConfig,
                    contentPatches,
                    contentPatchSource,
                    includeBlockLibrary,
                    codePatches,
                    codePatchSource,
                    brandAssets,
                    patchReport,
                    blockLibraries: withAlwaysIncludedBlockLibraries(
                        project.selectedBlockLibraries, project.selectedPackage ?? '',
                    ),
                    demoContentSource: project.demo?.contentSource,
                    purgeCache: true,
                    skipPublish: false,
                    byomOverlayUrl,
                    project,
                    beforeContentPublish,
                },
                { daLiveContentOps, githubFileOps, helixService, logger: context.logger },
                (info) => mapPipelineProgress(info, report),
            );

            if (!pipelineResult.success) {
                throw new PlainError(pipelineResult.error ?? plain('Content pipeline failed'), pipelineResult.agentDetail);
            }

            // Surface unapplied patches (if any) via the unified toast helper.
            // Headless callers (MCP/AI reset) get warn-level logging only; UI
            // callers can wrap this function and inject `showWarning` later.
            await reportUnapplied(patchReport, context.logger);
            // The content was copied afresh, so its broken links replace the last
            // ones; kept content was not, and its record still stands. Saved with
            // the project by finalizeReset.
            const copiedAfresh = !params.keepContent && Boolean(contentSourceConfig);
            if (copiedAfresh) writeBrokenLinks(project, patchReport.brokenLinks);
            // The blocks the rebuilt list left on a placeholder (the Draft Examples tile);
            // absent when the list was not rebuilt, and the last record stands.
            writeBlocksNeedingExamples(project, pipelineResult.blocksNeedingExamples);

            context.logger.info('[EdsReset] Content pipeline completed successfully');
            return {
                contentCopied: pipelineResult.contentFilesCopied,
                leftoverPages: pipelineResult.leftoverPages,
                pipelineWarnings: pipelineResult.warnings,
                ...(copiedAfresh && patchReport.brokenLinks?.length ? { brokenLinks: patchReport.brokenLinks } : {}),
            };
        },
        {
            logPrefix: '[EdsReset]',
            onExpired: async () => report(RESET_STEP.copyingContent, 'Sign in to DA.live again'),
            onBeforeRetry: async () => report(RESET_STEP.copyingContent, 'Resuming the content copy'),
        },
    );
}
