/**
 * Storefront Setup Phase Executors
 *
 * Contains the main orchestrator for storefront setup.
 * Phase 1 (GitHub repo) lives in storefrontSetupPhase1.ts.
 * Phase 2 (Helix config) lives in storefrontSetupPhase2.ts.
 * Phase 3 (code sync + config service) lives in storefrontSetupPhase3.ts.
 * Shared types live in storefrontSetupTypes.ts.
 *
 * StorefrontSetupResult is re-exported from storefrontSetupTypes.ts for
 * backward compatibility with existing consumers that import from this module.
 *
 * @module features/eds/handlers/storefrontSetup/storefrontSetupPhases
 */

import { authoredSheetRefresh } from '../../services/catalogMenu/authoredSheetRefresh';
import { createCatalogMenuSite } from '../../services/catalogMenu/catalogMenuSiteDeps';
import { ConfigurationService } from '../../services/configService/configurationService';
import { withDaLiveAuthRetry, MAX_REAUTH_ATTEMPTS } from '../../services/daLive/daLiveAuthRetry';
import { DaLiveContentOperations } from '../../services/daLive/daLiveContentOperations';
import { createDaLiveServiceTokenProvider } from '../../services/daLive/daLiveTokenProviders';
import { executeEdsPipeline } from '../../services/edsPipeline';
import { knownGitHubPlain } from '../../services/errorFormatters';
import { accountForLog } from '../../services/github/companyManagedAccount';
import { GitHubAppService } from '../../services/github/githubAppService';
import { GitHubFileOperations } from '../../services/github/githubFileOperations';
import { GitHubRepoLifecycle } from '../../services/github/githubRepoLifecycle';
import { GitHubRepoOperations } from '../../services/github/githubRepoOperations';
import { HelixService } from '../../services/helix/helixService';
import {
    createPatchReport,
    reportUnapplied,
    type PatchReport,
} from '../../services/patches/patchReportHelper';
import { confirmStorefrontCodeServed } from '../../services/storefront/codeServed';
import { getDaLiveAuthService } from '../edsHelpers';
import { codeSource, executePhaseBundleRepo, hasCodeSource, readSetupBundle } from './storefrontSetupBundle';
import type { StorefrontSetupStartPayload } from './storefrontSetupHandlers';
import { executePhaseGitHubRepo } from './storefrontSetupPhase1';
import { executePhaseHelixConfig, type BlockLibraryOptions } from './storefrontSetupPhase2';
import { executePhaseCodeSync } from './storefrontSetupPhase3';
import {
    buildPipelineProgressCallback,
    sendSessionExpired,
    storefrontSetupSteps,
    withSetupSteps,
    type PipelineProgressInfo,
} from './storefrontSetupProgress';
import type { RepoInfo, SetupServices, StorefrontSetupResult } from './storefrontSetupTypes';
import { ServiceLocator } from '@/core/di/serviceLocator';
import { agentDetailOf, failureSentence, knownCause } from '@/core/utils/failureSentence';
import { plain, PlainError, type PlainText } from '@/core/utils/plainText';
import { showPlainWarning } from '@/core/vscode/plainNotice';
import { withAlwaysIncludedBlockLibraries } from '@/features/components/services/blockLibraryLoader';
import { getGitHubServices } from '@/features/eds/handlers/edsServiceCache';
import { projectTargetsStorefront } from '@/features/eds/services/storefrontIdentityGuard';
import { TemplateSyncService } from '@/features/updates/services/templateSyncService';
import type { Project } from '@/types/base';
import type { HandlerContext } from '@/types/handlers';
import type { Logger } from '@/types/logger';
import type { StorefrontSetupProgressPayload } from '@/types/webviewPayloads';

// Public type re-exports
export type { StorefrontSetupResult } from './storefrontSetupTypes';
export type { BlockLibraryOptions } from './storefrontSetupPhase2';

// ==========================================================
// Orchestration Helpers
// ==========================================================

/** Create all service dependencies for storefront setup */
function createSetupServices(context: HandlerContext): SetupServices {
    const { tokenService: githubTokenService } = getGitHubServices(context.context.secrets);
    const daLiveAuthService = getDaLiveAuthService(context.context);
    const daLiveTokenProvider = createDaLiveServiceTokenProvider(daLiveAuthService);
    return {
        githubRepoOps: new GitHubRepoOperations(githubTokenService, context.logger),
        githubRepoLifecycle: new GitHubRepoLifecycle(githubTokenService, context.logger),
        templateSync: new TemplateSyncService(
            getGitHubServices(context.context.secrets),
            context.logger,
            ServiceLocator.getCommandExecutor(),
        ),
        githubFileOps: new GitHubFileOperations(githubTokenService, context.logger),
        githubAppService: new GitHubAppService(
            githubTokenService,
            context.logger,
            daLiveTokenProvider,
        ),
        daLiveContentOps: new DaLiveContentOperations(daLiveTokenProvider, context.logger),
        helixService: new HelixService(context.logger, githubTokenService, daLiveTokenProvider),
        daLiveAuthService,
        daLiveTokenProvider,
        configurationService: new ConfigurationService(daLiveTokenProvider, context.logger),
    };
}

/**
 * Run Phase 2 (Helix config) and Phase 3 (code sync) with DA.live auth recovery.
 * Returns any early-return result.
 */
async function runConfigCodeSyncPhases(
    context: HandlerContext,
    edsConfig: StorefrontSetupStartPayload['edsConfig'],
    services: SetupServices,
    repoInfo: RepoInfo,
    signal: AbortSignal,
    options?: BlockLibraryOptions,
): Promise<{ earlyReturn?: StorefrontSetupResult }> {
    return withDaLiveAuthRetry(
        context,
        async () => {
            await executePhaseHelixConfig(context, edsConfig, services, repoInfo, signal, options);
            // A step boundary (F275): a stop during the code step registers no site.
            if (signal.aborted) throw new PlainError(plain('Operation cancelled'));
            // From here the run writes the site; one it was handed is never its to remove.
            if (!edsConfig.selectedSite) repoInfo.siteWritten = true;
            const phase3Result =
                await executePhaseCodeSync(context, edsConfig, services, repoInfo, signal);
            return phase3Result ? { earlyReturn: phase3Result } : {};
        },
        {
            maxAttempts: MAX_REAUTH_ATTEMPTS,
            logPrefix: '[Storefront Setup]',
            onExpired: () => sendSessionExpired(context),
            onBeforeRetry: async () => {
                context.logger.info(
                    '[Storefront Setup] DA.live re-authenticated, resuming configuration',
                );
                await context.sendMessage('storefront-setup-progress', {
                    phase: 'code-sync',
                    message: 'Resuming',
                    progress: 40,
                } satisfies StorefrontSetupProgressPayload);
            },
        },
    );
}

/**
 * Before the bulk publish of an Edit that rebuilds onto an existing storefront: the hook
 * that refreshes a live authored-pages sheet (EDS-61, `authoredSheetRefresh.ts`).
 */
function authoredSheetHook(
    context: HandlerContext,
    logger: Logger,
    services: SetupServices,
    repoInfo: RepoInfo,
    edsConfig: StorefrontSetupStartPayload['edsConfig'],
    project: Project,
): () => Promise<void> {
    const site = createCatalogMenuSite({
        project,
        target: {
            daLiveOrg: edsConfig.daLiveOrg,
            daLiveSite: edsConfig.daLiveSite,
            repoOwner: repoInfo.repoOwner,
            repoName: repoInfo.repoName,
        },
        daLive: services.daLiveContentOps.sourceOps,
        helix: services.helixService,
        github: services.githubFileOps,
        stateManager: context.stateManager,
        logger,
        overlay: edsConfig.byomOverlayUrl !== undefined,
    });
    return authoredSheetRefresh(project, site, logger, '[Storefront Setup]');
}

/**
 * Run the EDS content pipeline with DA.live auth recovery.
 * Returns the pipeline result including library paths.
 */
async function runEdsPipelineWithRecovery(
    context: HandlerContext,
    logger: Logger,
    services: SetupServices,
    repoInfo: RepoInfo,
    edsConfig: StorefrontSetupStartPayload['edsConfig'],
    blockLibraries: string[],
    wantsToResetContent: boolean,
    skipContent: boolean,
    onProgress: (info: PipelineProgressInfo) => void,
    patchReport?: PatchReport,
): Promise<{ libraryPaths: string[] }> {
    // The project for catalog pre-warming (v1 ACCS only). Optional — the
    // pipeline skips pre-warming when it is undefined.
    //
    // GUARDED, because `storefront-setup-start` is registered by the WIZARD as
    // well as the dashboard, and in the wizard the project being created does
    // not exist yet: `getCurrentProject()` there returns whatever was last open.
    // Unguarded, a user with one existing project who creates a second
    // storefront prewarms the FIRST project's catalog onto the second's site —
    // measured 2026-08-18, where it surfaced only as an unexplained
    // `No index was found` against a store view nobody had asked about.
    //
    // On the create path this correctly yields undefined, and project creation
    // pre-warms after its sample-data phase instead, where the real project
    // exists AND its datapack has been imported.
    const currentProject = await context.stateManager.getCurrentProject();
    const project = projectTargetsStorefront(
        currentProject ?? undefined,
        repoInfo.repoOwner,
        repoInfo.repoName,
    )
        ? currentProject
        : undefined;

    return withDaLiveAuthRetry(
        context,
        async () => {
            const result = await executeEdsPipeline(
                {
                    repoOwner: repoInfo.repoOwner,
                    repoName: repoInfo.repoName,
                    daLiveOrg: edsConfig.daLiveOrg,
                    daLiveSite: edsConfig.daLiveSite,
                    clearExistingContent: wantsToResetContent,
                    skipContent,
                    contentSource: edsConfig.contentSource,
                    accountContentSource: edsConfig.accountContentSource,
                    contentPatches: edsConfig.contentPatches,
                    contentPatchSource: edsConfig.contentPatchSource,
                    codePatches: edsConfig.codePatches,
                    codePatchSource: edsConfig.codePatchSource,
                    brandAssets: edsConfig.brandAssets,
                    // Thread the orchestrator's shared patch report through so canonical-phase
                    // results (from Step 1 LKG-pinning) + block-phase + content-patch results
                    // all aggregate into ONE report. The orchestrator owns reportUnapplied so
                    // there's a single toast per setup, not one per source.
                    patchReport,
                    includeBlockLibrary: true,
                    blockLibraries,
                    // An added demo's own content site holds its blocks' example pages,
                    // which arrive even when its pages are not copied (D20).
                    demoContentSource: edsConfig.demo?.contentSource,
                    purgeCache: Boolean(edsConfig.resetToTemplate || wantsToResetContent),
                    byomOverlayUrl: edsConfig.byomOverlayUrl,
                    project: project ?? undefined,
                    ...(project
                        ? { beforeContentPublish: authoredSheetHook(context, logger, services, repoInfo, edsConfig, project) }
                        : {}),
                },
                {
                    daLiveContentOps: services.daLiveContentOps,
                    githubFileOps: services.githubFileOps,
                    helixService: services.helixService,
                    logger,
                },
                onProgress,
            );
            if (!result.success) {
                throw new PlainError(result.error ?? plain('Content pipeline failed'), result.agentDetail);
            }
            if (result.warnings.length > 0) repoInfo.pipelineWarnings = result.warnings;
            // For creation to record on the project: the Draft Examples tile (EDS-71 step 4c).
            if (result.blocksNeedingExamples) {
                repoInfo.blocksNeedingExamples = result.blocksNeedingExamples;
            }
            // After the copy, as a reset does: the code publish can miss the last commits.
            // The warning names Republish as the fix; it is no reason to reset, so the build
            // stays complete (walk F208: a new project read "Needs reset").
            const served = await confirmStorefrontCodeServed(
                services.githubFileOps,
                services.helixService,
                { owner: repoInfo.repoOwner, repo: repoInfo.repoName },
                undefined,
                logger,
            );
            if (served.sentence) {
                repoInfo.pipelineWarnings = [...(repoInfo.pipelineWarnings ?? []), served.sentence];
                // Saved by creation as the project's Republish the Code step (PL-101).
                repoInfo.codeNotServed = served.files;
            }
            return { libraryPaths: result.libraryPaths };
        },
        {
            maxAttempts: MAX_REAUTH_ATTEMPTS,
            logPrefix: '[Storefront Setup]',
            onExpired: () => sendSessionExpired(context),
            onBeforeRetry: async () => {
                logger.info('[Storefront Setup] DA.live re-authenticated, resuming pipeline');
                await context.sendMessage('storefront-setup-progress', {
                    phase: 'content',
                    message: 'Resuming content copy',
                    progress: 50,
                } satisfies StorefrontSetupProgressPayload);
            },
        },
    );
}

// ==========================================================
// Main Orchestrator
// ==========================================================

/** What each part of a setup says when it throws: what failed, then why when it is known. */
const repositoryFailed = (error: unknown): PlainText =>
    failureSentence(plain("The GitHub repository couldn't be set up"), error, knownGitHubPlain);
const codeAndSiteFailed = (error: unknown): PlainText =>
    failureSentence(plain("The storefront's code and site settings couldn't be set up"), error);
const contentFailed = (error: unknown): PlainText =>
    knownCause(error) ?? plain("The storefront's content couldn't be set up.");

/**
 * Execute all storefront setup phases
 *
 * This runs the remote setup operations:
 * 1. Create GitHub repository from template
 * 2. Configure Helix 5 (push fstab.yaml to GitHub)
 * 3. Code sync verification and CDN publishing
 * 4. Populate DA.live content
 *
 * @param context - Handler context
 * @param edsConfig - EDS configuration from wizard
 * @param signal - Abort signal for cancellation
 * @param options - Optional block library and feature pack parameters
 * @param servicesOverride - Service bundle seam; defaults to `createSetupServices`.
 *   Production never passes it.
 * @returns Setup result with repo details
 */
export async function executeStorefrontSetupPhases(
    runContext: HandlerContext,
    requestedConfig: StorefrontSetupStartPayload['edsConfig'],
    signal: AbortSignal,
    options?: BlockLibraryOptions,
    servicesOverride?: Partial<SetupServices>,
): Promise<StorefrontSetupResult> {
    const logger = runContext.logger;
    // A project imported from a demo bundle is made from its files (EDS-72); any other comes back as it was.
    const read = await readSetupBundle(requestedConfig, logger);
    if ('error' in read) return { success: false, ...read };
    const { edsConfig, bundle } = read;
    /**
     * One seam for the whole bundle, rather than one per service.
     *
     * `createSetupServices` builds the collaborators, three of which are stateless
     * classes that suites could only supply by mocking their modules — ADR-016's mock-wall
     * table (measured 2026-08-29) lists this file for the `ConfigurationService`,
     * `GitHubAppService` and `HelixService` that suites then module-mocked. Taking the bundle
     * rather than each member means one optional parameter retires all three walls at
     * once, and a suite hands in exactly the members it asserts on.
     */
    // Merged, not replaced: a caller (in practice a suite) supplies only the
    // collaborators it cares about and the rest are built as usual. An all-or-nothing
    // override forced every caller to stand in for eight services to steer one.
    const services: SetupServices = { ...createSetupServices(runContext), ...servicesOverride };

    const wantsToResetContent = Boolean(edsConfig.resetSiteContent);
    const skipContent =
        !edsConfig.contentSource || (Boolean(edsConfig.selectedSite) && !wantsToResetContent);
    // Every progress push as a numbered step with its line under it (`storefrontSetupProgress.ts`).
    const steps = storefrontSetupSteps({
        clearsContent: wantsToResetContent,
        copiesContent: !skipContent,
    });
    const context = withSetupSteps(runContext, steps, Date.now(), signal);
    logger.info(
        `[Storefront Setup] Content: skipContent=${skipContent}, selectedSite=${Boolean(edsConfig.selectedSite)}, resetContent=${wantsToResetContent}`,
    );

    const githubOwner = edsConfig.githubOwner || edsConfig.githubAuth?.user?.login;
    if (!githubOwner) {
        logger.error(
            '[Storefront Setup] GitHub owner not found. Config:',
            JSON.stringify({
                repoName: edsConfig.repoName,
                repoMode: edsConfig.repoMode,
                githubOwner: edsConfig.githubOwner,
                templateOwner: edsConfig.templateOwner,
                templateRepo: edsConfig.templateRepo,
            }),
        );
        return {
            success: false,
            error: plain('GitHub owner not configured. Please complete GitHub authentication.'),
        };
    }
    // Log the authenticated identity alongside the target namespace. When these
    // differ, the repo lives in an org rather than the signed-in user's own
    // account — which changes both the permissions in play and who can install
    // the AEM Code Sync App. Without both values a log cannot distinguish an
    // identity mismatch from a credential problem.
    const authenticatedLogin = edsConfig.githubAuth?.user?.login;
    logger.info(
        `[Storefront Setup] Using GitHub owner: ${githubOwner}` +
            `${authenticatedLogin ? ` (authenticated as ${accountForLog(authenticatedLogin)})` : ' (authenticated user unknown)'}`,
    );

    if (!hasCodeSource(edsConfig, bundle)) {
        logger.error(
            '[Storefront Setup] Template not configured. Config:',
            JSON.stringify({
                repoName: edsConfig.repoName,
                templateOwner: edsConfig.templateOwner,
                templateRepo: edsConfig.templateRepo,
            }),
        );
        return {
            success: false,
            error: plain('GitHub template not configured. Please check your stack configuration.'),
        };
    }

    const repoInfo: RepoInfo = { repoOwner: githubOwner, repoName: edsConfig.repoName };
    const template = codeSource(undefined, repoInfo, edsConfig);
    // Every library the storefront has, the always-included ones too: the block library
    // reads their content sites for examples.
    const blockLibraries = withAlwaysIncludedBlockLibraries(
        options?.selectedBlockLibraries, options?.packageId ?? '',
    );
    const phaseOptions: BlockLibraryOptions = { ...options };

    // Shared patch report — canonical-phase results from Phase 1's LKG pin
    // and block-phase + content-patch results from the pipeline both append
    // here, so the single reportUnapplied call below covers everything in
    // one toast (ADR-006 D1).
    const patchReport = createPatchReport();

    // What is being done, for a failure's sentence; the pipeline's failures say theirs themselves.
    let failed = repositoryFailed;
    try {
        if (signal.aborted) throw new PlainError(plain('Operation cancelled')); // stopped before it began
        const phase1Result = bundle
            ? await executePhaseBundleRepo(context, edsConfig, services, repoInfo, bundle)
            : await executePhaseGitHubRepo(
                  context,
                  edsConfig,
                  services,
                  repoInfo,
                  signal,
                  template.owner,
                  template.repo,
                  patchReport,
              );
        if (phase1Result) return phase1Result;
        failed = codeAndSiteFailed;

        const { earlyReturn } = await runConfigCodeSyncPhases(
            context,
            edsConfig,
            services,
            repoInfo,
            signal,
            phaseOptions,
        );
        if (earlyReturn) return earlyReturn;
        failed = contentFailed;
        if (signal.aborted) throw new PlainError(plain('Operation cancelled'));

        const pipelineResult = await runEdsPipelineWithRecovery(
            context,
            logger,
            services,
            repoInfo,
            edsConfig,
            blockLibraries,
            wantsToResetContent,
            skipContent,
            buildPipelineProgressCallback(context),
            patchReport,
        );
        if (signal.aborted) throw new PlainError(plain('Operation cancelled'));

        // Single toast covering canonical + block + content patches.
        await reportUnapplied(patchReport, logger, (toast) => void showPlainWarning(toast));

        await context.sendMessage('storefront-setup-progress', {
            phase: 'complete',
            message:
                pipelineResult.libraryPaths.length > 0
                    ? 'Site is live!'
                    : 'Content publish complete',
            progress: 100,
        } satisfies StorefrontSetupProgressPayload);
        const { brokenLinks } = patchReport;
        return { success: true, ...repoInfo, ...(brokenLinks?.length ? { brokenLinks } : {}) };
    } catch (error) {
        const raw = (error as Error).message;
        logger.error(`[Storefront Setup] Failed: ${raw}`);
        return { success: false, error: failed(error), ...agentDetailOf(error), ...repoInfo };
    }
}
