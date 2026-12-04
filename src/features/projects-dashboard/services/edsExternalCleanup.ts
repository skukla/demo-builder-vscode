/**
 * What deleting an EDS project removes ONLINE, once the SC has said which.
 *
 * Two resources, in this order: the DA.live site (through the shared storefront
 * teardown, which also takes the pages off the CDN and retires the site's Admin
 * API key), then the GitHub repository, with AEM's copy of its code after it
 * (`storefrontCodeRemoval`, EDS-67). Each asks for its own sign-in only when it
 * actually runs, and each records what happened on the cleanup results rather
 * than throwing, so one failure never stops the local delete.
 *
 * Split from `projectDeletionService.ts` on 2026-10-09 (EDS-8). Its sign-in checks
 * are not the reset's: DA.live wraps the shared `ensureDaLiveAuth` guard into a
 * skipped result, and GitHub asks first and then signs in through the one GitHub
 * sign-in (`signInToGitHub`), where the reset checks the Code Sync App.
 */

import * as vscode from 'vscode';
import { AUTH_FAILED, AUTH_REQUIRED, checkDaLiveWithoutAsking, refuseGitHubSignIn } from './deleteSignInRefusals';
import { agentDetailOf, failureSentence } from '@/core/utils/failureSentence';
import { OPERATION_STAGES } from '@/core/utils/operationStages';
import { plain, type PlainText } from '@/core/utils/plainText';
import { askDuringOperation } from '@/core/vscode/operationPrompt';
import type { GitHubSignInTokenStore } from '@/features/eds/handlers/edsGitHubHandlers';
import { ensureDaLiveAuth as ensureDaLiveAuthShared, getDaLiveAuthService } from '@/features/eds/handlers/edsHelpers';
import { DaLiveAuthService } from '@/features/eds/services/daLive/daLiveAuthService';
import type { ImsTokenVerdict } from '@/features/eds/services/daLive/daLiveSignInCheck';
import { knownGitHubPlain } from '@/features/eds/services/errorFormatters';
import { HelixService } from '@/features/eds/services/helix/helixService';
import type { CleanupResultItem, EdsProjectMetadata } from '@/features/eds/services/resourceCleanupHelpers';
import type { ProductPageRemovalResult } from '@/features/eds/services/storefront/productPageRemoval';
import { otherProjectsPublishingTo } from '@/features/eds/services/storefront/sharedRepoProjects';
import {
    deleteStorefrontRepository,
    type CodeRemovalResult,
} from '@/features/eds/services/storefront/storefrontCodeRemoval';
import {
    tearDownStorefront,
    teardownSteps,
    type StorefrontTeardownResult,
    type StorefrontTeardownTarget,
} from '@/features/eds/services/storefront/storefrontTeardown';
import type { HandlerContext } from '@/types/handlers';
import type { Logger } from '@/types/logger';

/**
 * What the SC chose to remove beside the project's files: which online resources, and the
 * datapack's data.
 */
export interface CleanupOptions {
    deleteGitHubRepo: boolean;
    deleteDaLiveSite: boolean;
    /** Also remove its datapack's data from Commerce, its changes saved first. Absent means keep it. */
    removeDatapackData?: boolean;
    /** The project being deleted: it does not count as "another project on the repository". */
    projectPath?: string;
    /**
     * Set by a door with nobody to ask (the agent's `delete_project`, PL-104 fix 6): each
     * sign-in the delete would ask for is refused instead, with the sentence saying which,
     * and the step that needed it does not run.
     */
    nobodyToAsk?: true;
}

/**
 * What the online cleanup did, beside its result rows: why it stopped, and the storefront
 * teardown's and the site code's own results, for a caller that reports them in detail.
 */
export interface EdsCleanupOutcome {
    stopped?: PlainText;
    storefront?: StorefrontTeardownResult;
    siteCode?: CodeRemovalResult;
}


/**
 * The Helix calls the delete makes, out of a class with dozens: four for the CDN
 * unpublish, and `deleteCode` for the site's code once the repository is gone.
 */
export interface DeletionHelix {
    listAllPages(org: string, site: string, path?: string): Promise<string[]>;
    unpublishPages(
        org: string,
        site: string,
        branch: string,
        webPaths: string[],
    ): Promise<{
        success: boolean;
        count: number;
        total: number;
        liveFailed: number;
        previewFailed: number;
    }>;
    deleteAdminApiKey(org: string, site: string): Promise<{ success: boolean; error?: string }>;
    listPublishedPaths(org: string, site: string, branch: string, pattern: string): Promise<string[]>;
    deleteCode(org: string, site: string, path: string, branch?: string): Promise<void>;
}

/**
 * Service seam. Defaults to the real Helix, built from the DA.live credential this
 * deletion holds; production never passes it.
 *
 * `HelixService` is STATELESS — credentials arrive at construction and are never
 * mutated — so ADR-015 leaves the construction here. What it cost was test design,
 * and in this file it cost more than that. The suite's module mock supplied
 * `unpublishAllContent`, a method the source stopped calling, and supplied no
 * `initKeyStore` STATIC — so the key-store init threw a TypeError on the first line
 * of the try block, the catch swallowed it as a warning, and every Helix call in
 * this path was unreachable while 23 tests passed. Measured 2026-08-31 by planting a
 * throw inside the try: the suite stayed green.
 *
 * `initKeyStore` rides here for the same reason: it is a side effect this path
 * performs, and a test needs to say whether it happened rather than have it fail
 * invisibly.
 */
export interface DeletionServices {
    initKeyStore?: (
        secrets: vscode.SecretStorage,
        globalState: vscode.Memento,
    ) => Promise<void>;
    makeHelix?: (
        logger: Logger,
        daLiveTokenProvider: { getAccessToken: () => Promise<string | null> },
    ) => DeletionHelix;
    /** Whether IMS accepts the DA.live token, before a storefront's repository goes (EDS-67). */
    checkDaLiveSignIn?: (token: string) => Promise<ImsTokenVerdict>;
}

/**
 * Report a step of the cleanup as it starts, with what it is doing under it: a label
 * from the stage table (progress vocabulary slice 2, owner 2026-10-16).
 */
export type CleanupStepReport = (stage: string, step?: string) => void;

/** The storefront the DA.live cleanup takes down, when the SC chose it and it can. */
function daLiveTarget(
    edsMetadata: EdsProjectMetadata,
    options: CleanupOptions,
): StorefrontTeardownTarget | undefined {
    if (!options.deleteDaLiveSite || !edsMetadata.daLiveOrg || !edsMetadata.daLiveSite) return undefined;
    return { daLiveOrg: edsMetadata.daLiveOrg, daLiveSite: edsMetadata.daLiveSite, githubRepo: edsMetadata.githubRepo };
}

/** The repository the GitHub cleanup deletes, when the SC chose it. */
function repoToDelete(edsMetadata: EdsProjectMetadata, options: CleanupOptions): string | undefined {
    return options.deleteGitHubRepo ? edsMetadata.githubRepo : undefined;
}

/**
 * The steps {@link performEdsCleanup} will report, in order, so the delete can number
 * them before any runs: the DA.live sign-in, the storefront's teardown, the repository
 * and then its code on aem.live.
 */
export function edsCleanupSteps(edsMetadata: EdsProjectMetadata, options: CleanupOptions): string[] {
    const site = daLiveTarget(edsMetadata, options);
    return [
        ...(site ? [OPERATION_STAGES.checkingRequirements.label, ...teardownSteps(site)] : []),
        ...(repoToDelete(edsMetadata, options)
            ? [OPERATION_STAGES.deletingRepository.label, OPERATION_STAGES.removingSiteCode.label]
            : []),
    ];
}

/**
 * Ensure DA.live authentication, prompting user if needed.
 * Returns the auth service if authenticated, or null if auth was declined/failed.
 *
 * Delegates to the shared ensureDaLiveAuth guard from edsHelpers,
 * then wraps the result to match the caller's expected signature.
 */
async function ensureDaLiveAuth(
    context: HandlerContext,
    resourceName: string,
    results: CleanupResultItem[],
    nobodyToAsk: boolean,
): Promise<DaLiveAuthService | null> {
    const authResult = nobodyToAsk
        ? await checkDaLiveWithoutAsking(getDaLiveAuthService(context.context))
        : await ensureDaLiveAuthShared(context, '[Delete Project]');

    if (authResult.authenticated) {
        return getDaLiveAuthService(context.context);
    }

    results.push({
        type: 'daLive',
        name: resourceName,
        success: false,
        skipped: true,
        error: authResult.error || AUTH_REQUIRED,
    });
    return null;
}

/**
 * Delete DA.live site content and clean up config.
 *
 * @returns `stopped`, why the delete must stop here, when the storefront's pages are still
 *   live (EDS-65); `storefront`, the teardown's result when it ran
 */
async function performDaLiveCleanup(
    context: HandlerContext,
    edsMetadata: EdsProjectMetadata,
    options: CleanupOptions,
    results: CleanupResultItem[],
    report: CleanupStepReport,
    services?: DeletionServices,
): Promise<EdsCleanupOutcome> {
    const site = daLiveTarget(edsMetadata, options);
    if (!site) return {};

    report(OPERATION_STAGES.checkingRequirements.label, 'Your DA.live sign-in');
    const resourceName = `${site.daLiveOrg}/${site.daLiveSite}`;

    try {
        const daLiveAuthService = await ensureDaLiveAuth(context, resourceName, results, options.nobodyToAsk === true);
        if (!daLiveAuthService) return {};

        // The DA.live session itself: the teardown runs on nothing else (PL-104 fix 7).
        const torn = await tearDownStorefront(
            site,
            {
                daLiveSession: daLiveAuthService,
                logger: context.logger,
                initKeyStore: async () => {
                    const initKeyStore =
                        services?.initKeyStore ??
                        ((secrets: vscode.SecretStorage, globalState: vscode.Memento) =>
                            HelixService.initKeyStore(secrets, globalState));
                    await initKeyStore(context.context.secrets, context.context.globalState);
                },
                makeHelix: services?.makeHelix,
                otherProjectsOnRepo: (repo) =>
                    otherProjectsPublishingTo(context.stateManager, repo, options.projectPath),
                onStep: (step) => report(step),
                onStepDetail: (step, detail) => report(step, detail),
            },
        );
        reportProductPages(torn.productPages, site.githubRepo ?? resourceName, results);

        // Only when pages actually came down: nothing was published means nothing
        // to report as cleaned up.
        if ((torn.unpublishedPages ?? 0) > 0 && !torn.stillPublished) {
            results.push({
                type: 'helix',
                name: site.githubRepo ?? resourceName,
                success: true,
            });
        } else if (torn.stillPublished && site.githubRepo) {
            // Pages still answer, or it could not be told (EDS-33): never a silent "deleted".
            results.push({
                type: 'helix',
                name: site.githubRepo,
                success: false,
                error: torn.publishSummary,
            });
        }

        results.push({
            type: 'daLive',
            name: resourceName,
            success: torn.contentDeleted,
            error: torn.error,
            ...(torn.agentDetail ? { agentDetail: torn.agentDetail } : {}),
        });
        return { stopped: torn.stopped, storefront: torn };
    } catch (error) {
        context.logger.error('[Delete Project] DA.live cleanup failed', error as Error);
        results.push({
            type: 'daLive',
            name: resourceName,
            success: false,
            error: failureSentence(plain("The DA.live site couldn't be deleted"), error),
            ...agentDetailOf(error),
        });
    }
    return {};
}

/**
 * Put the product pages' outcome on the cleanup results (EDS-26). Clean removal is a
 * success row; anything short of it — refused, live-only, could not list — is shown with
 * its sentence, so "deleted" is never said over pages that may still be up.
 */
function reportProductPages(
    productPages: ProductPageRemovalResult | undefined,
    site: string,
    results: CleanupResultItem[],
): void {
    if (!productPages || productPages.status === 'nothing') return;
    const clean = productPages.status === 'removed';
    results.push({
        type: 'helix',
        name: `product pages, ${site}`,
        success: clean,
        ...(clean ? {} : { error: productPages.summary }),
    });
}

/**
 * Put what happened to the site's code on the cleanup results (EDS-67). Nothing left is
 * a success row; anything else carries its sentence, so "deleted" is never said over
 * code that still answers.
 */
function reportSiteCode(code: CodeRemovalResult | undefined, githubRepo: string, results: CleanupResultItem[]): void {
    if (!code) return;
    results.push({
        type: 'helix',
        name: `site code, ${githubRepo}`,
        success: code.summary === undefined,
        ...(code.summary ? { error: code.summary } : {}),
    });
}

/**
 * Delete the GitHub repository with authentication handling, then the site's code on
 * aem.live (`deleteStorefrontRepository`: the files are listed before the repository goes).
 *
 * @returns why the delete must stop, when the repository was kept because there was no
 *   working DA.live sign-in to remove its site code with (EDS-67); `siteCode`, what happened
 *   to the code on aem.live once the repository went
 */
async function performGitHubCleanup(
    context: HandlerContext,
    githubRepo: string,
    results: CleanupResultItem[],
    report: CleanupStepReport,
    options: { services?: DeletionServices; nobodyToAsk: boolean },
): Promise<EdsCleanupOutcome> {
    const { services } = options;
    report(OPERATION_STAGES.deletingRepository.label);

    try {
        const { getGitHubServices, tryCreateDaLiveTokenProvider } = await import('@/features/eds/handlers/edsHelpers');
        const { tokenService, repoLifecycle, fileOperations } = getGitHubServices(context.context.secrets);

        const existingToken = await tokenService.getToken();
        if (!existingToken) {
            const authenticated = options.nobodyToAsk
                ? refuseGitHubSignIn(githubRepo, results)
                : await promptGitHubAuth(tokenService, githubRepo, results, context.logger);
            if (!authenticated) return {};
        }

        const [owner, repo] = githubRepo.split('/');
        if (!owner || !repo) {
            results.push({ type: 'github', name: githubRepo, success: false, error: plain('Invalid repository name format') });
            return {};
        }

        const deletion = await deleteStorefrontRepository(
            { owner, repo },
            {
                files: fileOperations,
                deleteRepository: (o, r) => repoLifecycle.deleteRepository(o, r),
                // The DA.live session, read without asking: the DA.live cleanup before
                // this has asked already when it ran.
                tokenProvider: tryCreateDaLiveTokenProvider(context.context),
                logger: context.logger,
                makeHelix: services?.makeHelix,
                checkSignIn: services?.checkDaLiveSignIn,
                onStep: (step) => report(step),
                onStepDetail: (step, detail) => report(step, detail),
            },
        );
        if (deletion.kept) {
            // The project is kept with it, so "delete again" has something to start from.
            results.push({ type: 'github', name: githubRepo, success: false, error: deletion.kept });
            return { stopped: deletion.kept };
        }
        results.push({ type: 'github', name: githubRepo, success: true });
        context.logger.info(`[Delete Project] Deleted GitHub repository: ${githubRepo}`);
        reportSiteCode(deletion.code, githubRepo, results);
        return { siteCode: deletion.code };
    } catch (error) {
        context.logger.error('[Delete Project] GitHub cleanup failed', error as Error);
        const why = failureSentence(plain("The GitHub repository couldn't be deleted"), error, knownGitHubPlain);
        results.push({ type: 'github', name: githubRepo, success: false, error: why, ...agentDetailOf(error) });
    }
    return {};
}

/**
 * Ask the SC to sign in to GitHub, then sign in through the one GitHub sign-in
 * (`signInToGitHub`): every scope the extension uses, and the stale-session recovery.
 * The token it stores is the one every later GitHub call reads, so a narrower one
 * here was what later storefront work got (PL-104 fix 2). Returns true if signed in.
 */
async function promptGitHubAuth(
    tokenService: GitHubSignInTokenStore,
    githubRepo: string,
    results: CleanupResultItem[],
    logger: Logger,
): Promise<boolean> {
    const selection = await askDuringOperation(
        { title: plain('Sign In to GitHub'), message: plain('Sign in to GitHub to delete the repository.') },
        'Sign In',
    );

    if (selection !== 'Sign In') {
        results.push({ type: 'github', name: githubRepo, success: false, skipped: true, error: AUTH_REQUIRED });
        return false;
    }

    try {
        const { signInToGitHub } = await import('@/features/eds/handlers/edsGitHubHandlers');
        const outcome = await signInToGitHub(tokenService, logger);
        if ('error' in outcome) {
            const error = outcome.cancelled ? AUTH_REQUIRED : AUTH_FAILED;
            results.push({ type: 'github', name: githubRepo, success: false, skipped: true, error });
            return false;
        }
        return true;
    } catch {
        results.push({ type: 'github', name: githubRepo, success: false, skipped: true, error: AUTH_FAILED });
        return false;
    }
}

/**
 * Perform EDS external resource cleanup, reporting each step in the order
 * {@link edsCleanupSteps} lists them.
 *
 * @returns `stopped`, why the delete must stop, when the storefront's pages are still live or
 *   AEM refused the sign-in (EDS-65), or when the repository was kept for want of a working
 *   DA.live sign-in (EDS-67): the repository is then kept, and the caller keeps the project.
 *   Beside it, the teardown's and the site code's own results, when each ran
 */
export async function performEdsCleanup(
    context: HandlerContext,
    edsMetadata: EdsProjectMetadata,
    options: CleanupOptions,
    results: CleanupResultItem[],
    report: CleanupStepReport,
    services?: DeletionServices,
): Promise<EdsCleanupOutcome> {
    // 1. Delete DA.live site
    const site = await performDaLiveCleanup(context, edsMetadata, options, results, report, services);
    if (site.stopped) return site;

    // 2. Delete GitHub repository
    const repo = repoToDelete(edsMetadata, options);
    if (!repo) return site;
    const nobodyToAsk = options.nobodyToAsk === true;
    const code = await performGitHubCleanup(context, repo, results, report, { services, nobodyToAsk });
    return { ...site, ...code };
}
