/**
 * EDS Content Setup Service
 *
 * Ensures DA.live content (placeholders, enrichment, pages) exists and is
 * published to the CDN after project creation or import.
 *
 * During import, the StorefrontSetupStep is skipped (preflightComplete=true
 * from the export file), so DA.live content may not exist. This service
 * verifies content availability and copies from the template source if missing.
 *
 * Reuses the same services and helpers as StorefrontSetupStep and EDS Reset:
 * - DaLiveContentOperations for content copy and block library
 * - HelixService for cache purge and CDN publishing
 * - configureDaLivePermissions / applyDaLiveOrgConfigSettings from edsHelpers
 */

import { parseGitHubUrl } from '@/core/utils/githubUrlParser';
import { OPERATION_STAGES as S } from '@/core/utils/operationStages';
import { notYetPlain } from '@/core/utils/plainText';
import { STOREFRONT_JOBS, countLine, jobLine } from '@/core/utils/storefrontJobs';
import { TIMEOUTS } from '@/core/utils/timeoutConfig';
import { showPlainWarning } from '@/core/vscode/plainNotice';
import type { LibraryPublishHelix } from '@/features/eds/handlers/blockLibraryPublish';
import { getGitHubServices } from '@/features/eds/handlers/edsServiceCache';
import { buildStorefrontBlockLibrary } from '@/features/eds/services/blockLibrary/storefrontBlockLibrary';
import { contentIndexUrl } from '@/features/eds/services/contentIndex';
import { DA_LIVE_BASE_URL } from '@/features/eds/services/daLive/daLiveConstants';
import type { TokenProvider } from '@/features/eds/services/daLive/daLiveOrgOperations';
import type { GitHubTokenService } from '@/features/eds/services/github/githubTokenService';
import type { SitePublishProgress } from '@/features/eds/services/helix/helixSiteContent';
import { createPatchReport, reportUnapplied } from '@/features/eds/services/patches/patchReportHelper';
import { readStorefrontCodePaths } from '@/features/eds/services/storefrontCodeReader';
import { DaLiveAuthError } from '@/features/eds/services/types';
import type { Logger } from '@/types/logger';
import type { StorefrontBrokenLink } from '@/types/webviewPayloads';

interface EdsContentConfig {
    repoUrl: string;
    daLiveOrg: string;
    daLiveSite: string;
    contentSource: {
        org: string;
        site: string;
        indexPath: string;
    };
    /** Optional second content source for the customer account chrome
     *  (`/customer/*` + the `/customer/nav` fragment), overlaid after the main
     *  content copy. Used by hybrid packages (B2B base + brand overlay). */
    accountContentSource?: {
        org: string;
        site: string;
    };
    contentPatches?: string[];
    contentPatchSource?: {
        owner: string;
        repo: string;
        path: string;
    };
    /** The block libraries the storefront has (`withAlwaysIncludedBlockLibraries`). */
    blockLibraries: string[];
    /** An added demo's content site: example pages for every block. */
    demoContentSource?: { org: string; site: string };
}

/**
 * The four Helix calls this function makes — two directly, two through the block
 * library helpers it forwards the service to.
 */
export interface EdsContentHelix extends LibraryPublishHelix {
    purgeCacheAll(org: string, site: string, branch?: string): Promise<void>;
    publishAllSiteContent(
        repoFullName: string,
        branch?: string,
        daLiveOrg?: string,
        daLiveSite?: string,
        onProgress?: (info: SitePublishProgress) => void,
    ): Promise<void>;
}

interface EdsContentDeps {
    logger: Logger;
    secrets: import('vscode').SecretStorage;
    extensionContext: import('vscode').ExtensionContext;
    /**
     * Receives the copy's broken links (links to pages the source lacks too), so
     * the caller can record them on the project.
     */
    onBrokenLinks?: (links: StorefrontBrokenLink[]) => void;
    /**
     * Receives the blocks the built DA.live block list left on a placeholder, so the caller
     * can record them (EDS-71 step 4c, the Draft Examples tile). Not called when the list
     * was not written.
     */
    onBlocksNeedingExamples?: (blockIds: string[]) => void;
    /**
     * Helix seam. Defaults to a service built from this call's logger and the
     * GitHub/DA.live credentials it derives; production never passes it.
     *
     * `HelixService` is STATELESS — credentials arrive at construction and are
     * never mutated — so ADR-015 leaves the construction here. What it cost was
     * test design: a suite that cannot hand it in has to `jest.mock` the module,
     * which is the wall ADR-016 lists for this file.
     */
    makeHelix?: (
        logger: Logger,
        githubTokenService: GitHubTokenService,
        daLiveTokenProvider: TokenProvider,
    ) => EdsContentHelix;
    /**
     * The site paths the storefront's code loads, or undefined when it cannot be read.
     * Defaults to downloading the SC's repository, as the shared pipeline does.
     */
    readCodePaths?: (repo: { owner: string; repo: string }) => Promise<string[] | undefined>;
    /**
     * Runs after the content copy and right before the bulk publish: the project's
     * authored-pages sheet refresh (EDS-61, `authoredSheetRefresh.ts`). Non-fatal.
     */
    beforeContentPublish?: () => Promise<void>;
}

/** The pipeline's own read of the storefront's code, through a GitHub client built here. */
async function readCodePathsFromGitHub(
    secrets: import('vscode').SecretStorage,
    repo: { owner: string; repo: string },
    logger: Logger,
): Promise<string[] | undefined> {
    const { GitHubFileOperations } = await import('@/features/eds/services/github/githubFileOperations');
    const fileOps = new GitHubFileOperations(getGitHubServices(secrets).tokenService, logger);
    return readStorefrontCodePaths(fileOps.repoArchive, repo, logger);
}

/**
 * Run a setup step that must not abort the pipeline.
 *
 * Five steps here were the same seven lines — try, await, catch, warn — and each
 * `catch` is a branch, which is most of why this function sat at complexity 26
 * against a limit of 25. The message format is unchanged: `<label> failed: <why>`.
 */
async function nonFatal(label: string, logger: Logger, run: () => Promise<void>): Promise<void> {
    try {
        await run();
    } catch (error) {
        // An expired DA.live sign-in fails every step after this one too (EDS-54).
        if (error instanceof DaLiveAuthError) throw error;
        logger.warn(`[EDS Content] ${label} failed: ${(error as Error).message}`);
    }
}

/**
 * Does the site already have content in DA.live?
 *
 * DA.live's source API is the source of truth and avoids CDN caching issues. A
 * failed check means "not known to exist" — never an abort.
 */
async function contentExistsInDaLive(
    config: EdsContentConfig,
    // `getAccessToken()` returns `string | null`; the parameter takes the real
    // shape rather than making the caller coerce it.
    token: string | null | undefined,
    logger: Logger,
): Promise<boolean> {
    const checkUrl = `${DA_LIVE_BASE_URL}/source/${config.daLiveOrg}/${config.daLiveSite}/index.html`;
    logger.debug(`[EDS Content] Checking DA.live: ${checkUrl}`);
    try {
        const response = await fetch(checkUrl, {
            method: 'HEAD',
            headers: token ? { Authorization: `Bearer ${token}` } : {},
            signal: AbortSignal.timeout(TIMEOUTS.QUICK),
        });
        logger.debug(`[EDS Content] DA.live check response: ${response.status}`);
        return response.ok;
    } catch (error) {
        logger.debug(`[EDS Content] DA.live check failed: ${(error as Error).message}`);
        return false;
    }
}

/**
 * Verify that DA.live content exists and is published to the CDN.
 * Populates from the template source if missing.
 *
 * Checks the DA.live source API directly (not the CDN) because:
 * - The preview CDN returns 404 for recently-published content due to edge caching
 * - HelixService excludes placeholders from publishing, so CDN checks for
 *   common resources like /placeholders.json always fail
 *
 * @returns true if content was copied, false if it already existed
 */
export async function ensureEdsContent(
    config: EdsContentConfig,
    deps: EdsContentDeps,
    /** A step from the stage table (Reset's, for the same work) and the job under it. */
    onProgress?: (stage: string, step?: string) => void,
): Promise<boolean> {
    const { logger } = deps;

    const repoInfo = parseGitHubUrl(config.repoUrl);
    if (!repoInfo) {
        logger.warn('[EDS Content] Could not parse repo URL, skipping content verification');
        return false;
    }

    // Create DA.live services upfront — all DA.live API calls require the DA.live token
    // (separate IMS auth from Adobe Console, see storefrontSetupHandlers.ts:440)
    const { DaLiveContentOperations } = await import(
        '@/features/eds/services/daLive/daLiveContentOperations'
    );
    const { createDaLiveServiceTokenProvider } = await import(
        '@/features/eds/services/daLive/daLiveTokenProviders'
    );
    const { getDaLiveAuthService } = await import('@/features/eds/handlers/edsHelpers');

    const daLiveAuthService = getDaLiveAuthService(deps.extensionContext);
    const daLiveTokenProvider = createDaLiveServiceTokenProvider(daLiveAuthService);
    const daLiveContentOps = new DaLiveContentOperations(daLiveTokenProvider, logger);

    // Quick check: does content already exist in DA.live?
    const token = await daLiveAuthService.getAccessToken();
    if (await contentExistsInDaLive(config, token, logger)) {
        logger.debug('[EDS Content] Content already exists in DA.live, skipping copy');
        return false;
    }

    logger.info('[EDS Content] Content not found in DA.live, copying from template source');
    // Reset's steps for the same work, each job on the line under its step
    // (progress vocabulary, owner 2026-10-16).
    const { org: sourceOrg, site: sourceSite } = config.contentSource;
    onProgress?.(S.copyingContent.label, `From ${sourceOrg}/${sourceSite}`);

    const contentSource = config.contentSource;

    // Aggregate per-page content-patch results so the final reportUnapplied call
    // can surface them in one warning toast (ADR-006 D1 — mirrors the create/reset
    // pipeline behavior). Without this, content patches that fail their precondition
    // would silent-debug-log here and the import path would miss the user signal.
    const patchReport = createPatchReport();

    // The paths the storefront's own code loads, read as the shared pipeline reads them,
    // so this copy carries the same pages a reset would (EDS-40). Until 2026-10-19 it
    // used the fixed lists only. Code that cannot be read falls back to them, as there.
    const codePaths = await (deps.readCodePaths
        ? deps.readCodePaths(repoInfo)
        : readCodePathsFromGitHub(deps.secrets, repoInfo, logger));

    const contentResult = await daLiveContentOps.copyOps.copyContentFromSource(
        {
            org: contentSource.org,
            site: contentSource.site,
            indexUrl: contentIndexUrl(contentSource),
        },
        config.daLiveOrg,
        config.daLiveSite,
        (progress) => {
            const count = countLine(progress.processed, progress.total, 'file');
            const msg = progress.message || jobLine(STOREFRONT_JOBS.copyingContent, count);
            onProgress?.(S.copyingContent.label, msg);
        },
        config.contentPatches,
        config.contentPatchSource,
        patchReport,
        undefined,
        codePaths,
    );

    if (!contentResult.success) {
        logger.warn(`[EDS Content] Content copy had failures: ${contentResult.failedFiles.length} files failed`);
    } else {
        logger.info(`[EDS Content] Content copied: ${contentResult.totalFiles} files`);
    }

    // Hybrid packages: overlay the B2B account chrome (/customer/* + /customer/nav)
    // from the canonical B2B content site on top of the brand content.
    if (config.accountContentSource) {
        onProgress?.(S.copyingContent.label, 'Adding the B2B account pages');
        const overlay = await daLiveContentOps.copyOps.overlayAccountChrome(
            config.accountContentSource, config.daLiveOrg, config.daLiveSite, patchReport,
        );
        logger.info(`[EDS Content] Account-chrome overlay: ${overlay.totalFiles} file(s) from ${config.accountContentSource.org}/${config.accountContentSource.site}`);
    }

    // Service dependencies for remaining operations (daLiveAuthService + daLiveTokenProvider created above)
    const { HelixService } = await import('@/features/eds/services/helix/helixService');
    const {
        configureDaLivePermissions,
        applyDaLiveOrgConfigSettings,
        publishLibraryPaths,
        publishSheetPaths,
        verifyLibraryPreviewed,
    } =
        await import('@/features/eds/handlers/edsHelpers');

    // The SHARED instance: its validation cache is per-instance, so a fresh one
    // would re-validate against GitHub.
    const { tokenService: githubTokenService } = getGitHubServices(deps.secrets);
    const makeHelix =
        deps.makeHelix ??
        ((l: Logger, gh: GitHubTokenService, tp: TokenProvider) => new HelixService(l, gh, tp));
    const helixService = makeHelix(logger, githubTokenService, daLiveTokenProvider);

    // DA.live permissions (non-fatal)
    onProgress?.(S.settingUpAuthoring.label, STOREFRONT_JOBS.settingSitePermissions);
    await nonFatal('Permissions setup', logger, async () => {
        const userEmail = await daLiveAuthService.getUserEmail();
        if (!userEmail) {
            logger.warn('[EDS Content] No user email available for permissions');
            return;
        }
        await configureDaLivePermissions(
            daLiveTokenProvider, config.daLiveOrg, config.daLiveSite, userEmail, logger,
        );
    });

    // Block library from the storefront's code and the package's content (non-fatal)
    let libraryPaths: string[] = [];
    onProgress?.(S.settingUpAuthoring.label, STOREFRONT_JOBS.buildingBlockLibrary);
    await nonFatal('Block library setup', logger, async () => {
        const { GitHubFileOperations } = await import('@/features/eds/services/github/githubFileOperations');
        const githubFileOps = new GitHubFileOperations(githubTokenService, logger);
        const libResult = await buildStorefrontBlockLibrary(
            { blockLibOps: daLiveContentOps.blockLibOps, files: githubFileOps, fetchImpl: fetch, logger },
            {
                daLiveOrg: config.daLiveOrg,
                daLiveSite: config.daLiveSite,
                repo: repoInfo,
                contentSource: config.contentSource,
                accountContentSource: config.accountContentSource,
                blockLibraries: config.blockLibraries,
                demoSite: config.demoContentSource,
            },
        );
        if (libResult.blocksCount > 0) {
            logger.info(`[EDS Content] Block library: ${libResult.blocksCount} blocks configured`);
            libraryPaths = libResult.paths;
        }
        if (libResult.needsExample) deps.onBlocksNeedingExamples?.(libResult.needsExample);
        if (!libResult.success && libResult.error) logger.warn(`[EDS Content] ${libResult.error}`);
    });

    // EDS settings — AEM Assets binding / editor row (non-fatal)
    onProgress?.(S.settingUpAuthoring.label, STOREFRONT_JOBS.applyingDaLiveSettings);
    await nonFatal('EDS settings', logger, () =>
        applyDaLiveOrgConfigSettings(daLiveContentOps, config.daLiveOrg, config.daLiveSite, logger),
    );

    // Cache purge before publishing (non-fatal)
    onProgress?.(S.publishingPages.label, STOREFRONT_JOBS.clearingCache);
    await nonFatal('Cache purge', logger, () =>
        helixService.purgeCacheAll(repoInfo.owner, repoInfo.repo, 'main'),
    );

    // Publish content to CDN (preview + live) — after a live authored-pages sheet is
    // current, so the overlay replaces no authored page at a category address (EDS-61).
    onProgress?.(S.publishingPages.label);
    const { beforeContentPublish } = deps;
    if (beforeContentPublish) await nonFatal('Authored-pages sheet', logger, beforeContentPublish);

    await helixService.publishAllSiteContent(
        `${repoInfo.owner}/${repoInfo.repo}`,
        'main',
        config.daLiveOrg,
        config.daLiveSite,
        (info) => onProgress?.(S.publishingPages.label, info.message),
    );

    // Publish the sheets the copy wrote, by path (non-fatal). publishAllSiteContent
    // publishes pages only, so a copied sheet is served only once this runs.
    if (contentResult.sheetPaths.length > 0) {
        onProgress?.(S.publishingPages.label, STOREFRONT_JOBS.publishingSheets);
        await nonFatal('Sheet publish', logger, async () => {
            await publishSheetPaths(
                helixService, repoInfo.owner, repoInfo.repo, contentResult.sheetPaths, logger,
            );
        });
    }

    // Publish block library paths (non-fatal, may be missed by publishAllSiteContent)
    if (libraryPaths.length > 0) {
        onProgress?.(S.publishingPages.label, STOREFRONT_JOBS.publishingBlockList);
        await nonFatal('Block library publish', logger, async () => {
            await publishLibraryPaths(helixService, repoInfo.owner, repoInfo.repo, libraryPaths, logger);
            // The publish reporting success proves nothing — see verifyLibraryPreviewed.
            await verifyLibraryPreviewed(repoInfo.owner, repoInfo.repo, logger, helixService);
        });
    }

    logger.info('[EDS Content] Content published to CDN');

    // Surface unapplied content patches via the unified toast — same D1 contract
    // as the create/reset pipeline. No-op when nothing failed precondition.
    await reportUnapplied(patchReport, logger, (message) => void showPlainWarning(notYetPlain(message)));
    deps.onBrokenLinks?.(patchReport.brokenLinks ?? []);

    return true;
}
