/**
 * storefrontTeardown — taking an EDS storefront off the internet, in one place.
 *
 * Five steps, in an order that matters:
 *
 *   1. **Unpublish from the CDN.** aem.live keeps serving what was published even
 *      after the source is gone, so this goes FIRST. It is addressed by the
 *      GitHub repo, not by the DA.live site, because that is what the Helix admin
 *      API is keyed on (ADR 002; the DA.live Bearer token is the only credential
 *      that gets past "while source exists"). WHAT is unpublished is Helix's own
 *      record of the site, joined to the DA.live list, and the live host is checked
 *      afterwards (EDS-33, `storefrontUnpublish.ts`): a DA.live list alone is empty
 *      once the content is gone, and the site stayed up while this said it was down.
 *   2. **Remove the product pages** the overlay published (EDS-26,
 *      `productPageRemoval.ts`). They have no DA.live document, so step 1's listing
 *      never names them; Helix's own listing does. Left alone, with the reason, when
 *      another local project publishes to the same repository.
 *   3. Delete the site's Admin API key, which has nothing left to authorize.
 *   4. Delete the DA.live source documents.
 *   5. Remove the site's permission rows and its site config.
 *
 * **Why it is shared.** Step 1 lived only in the delete-project button
 * (`projectDeletionService`), so the agent's `cleanup_dalive_site` — which calls
 * `deleteAllSiteContent`, step 4 alone — deleted the source and left the
 * storefront LIVE, with `delete_page` (one page at a time) as its only other
 * route. An SC cannot return to zero through an agent that way, which is the
 * first property this extension holds (AI-9, answered 2026-09-19).
 *
 * **It stops while the pages are still live (EDS-65).** When the live check finds
 * pages still answering, nothing else is deleted: not the Admin API key, the DA.live
 * content or the site config, and `stopped` tells the caller to keep the repository
 * and the project too. Deleting them would leave a live site with nothing behind it
 * to take it down by: on 2026-10-25 Helix refused every unpublish of scratch-1022
 * ("[admin] not authenticated", an expired DA.live sign-in with the Adobe token as
 * the fallback), DA.live accepted the same token, and the delete went on to remove
 * the content, the repository and the project. `unknown` does not stop it: that is
 * also the answer for a site whose content is already gone and whose home page no
 * longer answers, and stopping there would leave the delete impossible to finish.
 *
 * **It stops when AEM refuses the sign-in, too.** A 401/403 on the listing of what is
 * published (`sign-in-refused`) or on the product pages (`signInRefused`) is a refused
 * sign-in, not "could not tell". On 2026-10-28 a forced Adobe sign-in cancelled the
 * DA.live token mid-delete: the product-page step reported "30 of 49 removed", a second
 * run had its listing refused with 403, read that as `unknown`, and deleted the DA.live
 * content and config anyway. Now both stop where `still-live` stops, and say to sign in
 * to DA.live again and delete again.
 *
 * **It runs on the DA.live sign-in only, and stops without one (PL-104 fix 7).** The
 * one rule for every door: the delete button, the agent's `delete_project` and
 * `cleanup_dalive_site`, and Manage DA.live Sites. Three of them used to fall back to
 * the Adobe IMS token (`firstUsableDaLiveToken`, deleted), which is the token the
 * 2026-10-25 delete above ran on: Helix refused every unpublish and DA.live deleted
 * the content. The IMS token also listed zero sites for an org that has many, and was
 * refused on a site the DA.live token had just written to (measured 2026-09-12). So
 * there is no fallback to choose: a door hands over the DA.live session, and an empty
 * one stops the teardown before any step (`STOPPED_NOT_SIGNED_IN`). Asking to sign in
 * first is the door's surface: the button asks, an agent is told to.
 *
 * Without a repo there is nothing to unpublish against: the teardown says so in
 * `stillPublished` rather than reporting a clean finish, because "the source is
 * gone" and "the site is down" are different claims. `stillPublished` is false
 * only when the live host was checked and the pages were gone.
 *
 * @module features/eds/services/storefront/storefrontTeardown
 */

import { checkLiveStatus } from './liveStatusCheck';
import { removeProductPages, type ProductPageRemovalResult } from './productPageRemoval';
import { unpublishStorefront, type LiveStatusCheck, type PublishState } from './storefrontUnpublish';
import { failureSentence } from '@/core/utils/failureSentence';
import { OPERATION_STAGES } from '@/core/utils/operationStages';
import { plain, plainLine, type PlainText } from '@/core/utils/plainText';
import { itemCount } from '@/core/utils/storefrontJobs';
import { DaLiveContentOperations } from '@/features/eds/services/daLive/daLiveContentOperations';
import { helixCauseInBrackets } from '@/features/eds/services/errorFormatters';
import { HelixService } from '@/features/eds/services/helix/helixService';
import { unregisterPublishKey } from '@/features/eds/services/pdp/publishKeyRegistrar';
import type { Logger } from '@/types/logger';

/** What a DA.live access token is read from, per call. */
export interface DaLiveTokenProvider {
    getAccessToken: () => Promise<string | null>;
}

/**
 * The four Helix calls the teardown makes, out of a class with dozens. A narrow
 * seam is what let this be tested at all — see `edsExternalCleanup`, whose
 * module mock once supplied a method the source had stopped calling.
 */
export interface TeardownHelix {
    listAllPages(org: string, site: string, path?: string): Promise<string[]>;
    unpublishPages(
        org: string,
        site: string,
        branch: string,
        webPaths: string[]
    ): Promise<{
        success: boolean;
        count: number;
        total: number;
        liveFailed: number;
        previewFailed: number;
    }>;
    deleteAdminApiKey(org: string, site: string): Promise<{ success: boolean; error?: string }>;
    /**
     * What the site has in preview or live matching a pattern: `/*` for the whole site
     * (EDS-33), `/products/*` for the product pages (EDS-26).
     */
    listPublishedPaths(org: string, site: string, branch: string, pattern: string): Promise<string[]>;
}

/** The DA.live content calls the teardown makes. */
export interface TeardownContentOps {
    deleteAllSiteContent(
        org: string,
        site: string,
        onProgress?: (info: { deleted: number; current: string }) => void
    ): Promise<{ success: boolean; deletedCount: number; deletedPaths: string[]; error?: string; said?: PlainText }>;
}

/** The storefront being taken down. */
export interface StorefrontTeardownTarget {
    daLiveOrg: string;
    daLiveSite: string;
    /**
     * `owner/repo`. Without it the CDN cannot be unpublished — see the module
     * docstring — and the result says the site is still published.
     */
    githubRepo?: string;
}

export interface StorefrontTeardownDeps {
    /**
     * The DA.live sign-in (`DaLiveAuthService`, or its token provider). Never the Adobe
     * IMS token: see the module docstring. Empty, it stops the teardown before any step.
     */
    daLiveSession: DaLiveTokenProvider;
    logger: Logger;
    /** Where the Helix admin key is kept; the unpublish needs it loaded. */
    initKeyStore: () => Promise<void>;
    /** Injectable for tests; defaults to the real Helix service. */
    makeHelix?: (logger: Logger, tokenProvider: DaLiveTokenProvider) => TeardownHelix;
    /** Injectable for tests; defaults to the real content operations. */
    makeContentOps?: (tokenProvider: DaLiveTokenProvider, logger: Logger) => TeardownContentOps;
    /** The status of a page on the live host, checked after the unpublish. Defaults to a GET. */
    checkLive?: LiveStatusCheck;
    /**
     * Display names of OTHER local projects publishing to this `owner/repo`. Product
     * pages are left alone when there are any (EDS-26). Required, so every caller says
     * which project, if any, it is acting for.
     */
    otherProjectsOnRepo: (githubRepo: string) => Promise<string[]>;
    /** Injectable for tests; defaults to taking the key off the shared PDP action (EDS-74). */
    unregisterPublishKey?: typeof unregisterPublishKey;
    /**
     * Each step as it starts, once: a label from the stage table, in the order
     * {@link teardownSteps} lists them, for a caller that is narrating progress.
     */
    onStep?: (step: string) => void;
    /** What a step is doing now ("12 files deleted"), for the line under it. */
    onStepDetail?: (step: string, detail: string) => void;
}

export interface StorefrontTeardownResult {
    /** How many pages were unpublished; undefined when it was not attempted. */
    unpublishedPages?: number;
    /**
     * FALSE only when the pages were unpublished AND the live host was checked and
     * no longer answers. TRUE when anything still answers, when the unpublish did not
     * run, and when it could not be told. A caller that says "deleted" without
     * reading this is lying to an SC about whether the site is down.
     */
    stillPublished: boolean;
    /**
     * `down`, `still-live`, `sign-in-refused` (AEM refused the sign-in), or `unknown` (could
     * not tell); `publishSummary` says which in words.
     */
    publishState: PublishState;
    /** What happened to the published pages, in one or two sentences for the SC and the agent. */
    publishSummary: PlainText;
    /**
     * What happened to the product pages the overlay published (EDS-26); undefined when
     * there was no repo to act against. Its `summary` is for the SC — a caller that
     * reports the teardown without it can hide pages that are still live.
     */
    productPages?: ProductPageRemovalResult;
    /**
     * Set when the teardown stopped because pages are still live or AEM refused the
     * sign-in: why, and what to do, for the SC. Nothing after the unpublish ran, and the caller must keep the
     * repository and the project too, so a second try can still take the pages down.
     */
    stopped?: PlainText;
    /** Whether the DA.live source documents went. */
    contentDeleted: boolean;
    /** How many source documents were deleted. */
    deletedCount?: number;
    /** Why the content did not go, for the SC. */
    error?: PlainText;
    /** The raw words behind every call that failed, `; ` between; in the log too. */
    agentDetail?: string;
}

/** What a teardown says when DA.live would not delete the content. */
const CONTENT_NOT_DELETED = plain("The site's content couldn't be deleted from DA.live");

/** What a stopped teardown says (EDS-65). */
export const STOPPED_STILL_LIVE = plain(
    'The pages could not be taken off the live site, so nothing else was deleted. Sign in to DA.live again, then try again.',
);

/** What a teardown with no DA.live sign-in says: nothing ran. */
export const STOPPED_NOT_SIGNED_IN = plain(
    'Not signed in to DA.live, so nothing was deleted. Sign in to DA.live, then delete again.',
);

/** What a teardown stopped by a refused sign-in says. */
export const STOPPED_SIGN_IN_REFUSED = plain(
    'AEM refused the DA.live sign-in, so nothing else was deleted. Sign in to DA.live again, then delete again.',
);

/** Why the teardown must stop after the CDN steps, or undefined to carry on. */
function stopReason(state: PublishState, productPages: ProductPageRemovalResult): PlainText | undefined {
    if (state === 'still-live') return STOPPED_STILL_LIVE;
    if (state === 'sign-in-refused' || productPages.signInRefused) return STOPPED_SIGN_IN_REFUSED;
    return undefined;
}

/** Whether there is a repository to take the pages off the CDN by. */
function repoOf(target: StorefrontTeardownTarget): { owner: string; repo: string } | undefined {
    const [owner, repo] = (target.githubRepo ?? '').split('/');
    return owner && repo ? { owner, repo } : undefined;
}

/**
 * The steps {@link tearDownStorefront} will narrate for `target`, in order, so a caller
 * can number them before any runs ("2 of 6"). A step that fails still counts: the
 * product pages are skipped when the unpublish throws, and the count moves on.
 */
export function teardownSteps(target: StorefrontTeardownTarget): string[] {
    const cdn = repoOf(target)
        ? [OPERATION_STAGES.takingPagesOffSite.label, OPERATION_STAGES.removingProductPages.label]
        : [];
    return [...cdn, OPERATION_STAGES.clearingDaLiveContent.label, OPERATION_STAGES.clearingSiteSettings.label];
}

/**
 * Take the storefront down: CDN first, then the source, then its config.
 *
 * Never throws: each step reports and the next still runs, because a half-torn
 * storefront is worse than a fully torn one, with two exceptions: pages found still
 * live, and AEM refusing the sign-in, stop it (`stopped`), since deleting the rest would
 * strand the pages. The result says what happened.
 */
export async function tearDownStorefront(
    target: StorefrontTeardownTarget,
    deps: StorefrontTeardownDeps,
): Promise<StorefrontTeardownResult> {
    const { logger, daLiveSession: tokenProvider, onStep, onStepDetail } = deps;
    const { daLiveOrg, daLiveSite } = target;
    const result: StorefrontTeardownResult = {
        stillPublished: true,
        publishState: 'unknown',
        publishSummary: plain(
            'No GitHub repository was given, so nothing was taken off the CDN. Anything published is still live.',
        ),
        contentDeleted: false,
    };
    const keepRaw = (words: string | undefined): void => {
        if (words) result.agentDetail = [result.agentDetail, words].filter(Boolean).join('; ');
    };

    if (!(await tokenProvider.getAccessToken())) {
        logger.warn(`[Teardown] ${daLiveOrg}/${daLiveSite}: ${STOPPED_NOT_SIGNED_IN}`);
        return {
            ...result,
            publishSummary: plain('Nothing was taken off the CDN. Anything published is still live.'),
            stopped: STOPPED_NOT_SIGNED_IN,
            error: STOPPED_NOT_SIGNED_IN,
        };
    }

    const cdnRepo = repoOf(target);
    if (cdnRepo) {
        const { owner, repo } = cdnRepo;
        onStep?.(OPERATION_STAGES.takingPagesOffSite.label);
        try {
            await deps.initKeyStore();
            const helix = (deps.makeHelix ?? ((l, tp) => new HelixService(l, undefined, tp)))(
                logger,
                tokenProvider,
            );
            const pages = await helix.listAllPages(daLiveOrg, daLiveSite);
            const unpublished = await unpublishStorefront({ owner, repo }, pages, {
                helix,
                checkLive: deps.checkLive ?? checkLiveStatus,
                logger,
            });
            result.unpublishedPages = unpublished.unpublishedPages;
            result.publishState = unpublished.publishState;
            result.publishSummary = unpublished.publishSummary;
            result.stillPublished = unpublished.publishState !== 'down';
            keepRaw(unpublished.agentDetail);

            // The DA.live pages just listed ARE the authored pages: anything else Helix
            // holds under /products/{urlKey}/{sku} was made through the overlay.
            onStep?.(OPERATION_STAGES.removingProductPages.label);
            onStepDetail?.(OPERATION_STAGES.removingProductPages.label, 'The page made for each product');
            result.productPages = await removeProductPages(
                { repoOwner: owner, repoName: repo },
                {
                    helix,
                    listAuthoredProductPages: async () => pages,
                    otherProjectsOnRepo: () => deps.otherProjectsOnRepo(`${owner}/${repo}`),
                    logger,
                },
            );

            keepRaw(result.productPages.agentDetail);

            const stopped = stopReason(unpublished.publishState, result.productPages);
            if (stopped) {
                logger.warn(`[Teardown] ${daLiveOrg}/${daLiveSite}: ${stopped}`);
                return { ...result, stopped, error: stopped };
            }

            const keyDeleted = await helix.deleteAdminApiKey(daLiveOrg, daLiveSite);
            if (!keyDeleted.success) {
                logger.debug(`[Teardown] Admin API key cleanup skipped: ${keyDeleted.error}`);
            }
            // Registration stored the key under owner/repo, so another project on the same
            // repository still uses it. Non-fatal: it logs its own reason.
            if ((await deps.otherProjectsOnRepo(`${owner}/${repo}`)).length === 0) {
                await (deps.unregisterPublishKey ?? unregisterPublishKey)(tokenProvider, { owner, repo }, logger);
            }
        } catch (error) {
            const reason = error instanceof Error ? error.message : String(error);
            logger.warn(`[Teardown] CDN unpublish failed: ${reason}`);
            keepRaw(reason);
            if (result.publishState !== 'down') {
                result.publishSummary = plainLine`Couldn't take the pages off the CDN${helixCauseInBrackets(error)}. They may still be live.`;
            }
        }
    } else {
        logger.warn(
            `[Teardown] No GitHub repo for ${daLiveOrg}/${daLiveSite} — the source will go, ` +
                'but whatever is published stays live on the CDN',
        );
    }

    onStep?.(OPERATION_STAGES.clearingDaLiveContent.label);
    const contentOps = (deps.makeContentOps ?? ((tp, l) => new DaLiveContentOperations(tp, l).sourceOps))(
        tokenProvider,
        logger,
    );
    // NOT wrapped: an org mismatch has to reach the caller as itself. The agent
    // surface maps it to a typed non-retryable answer, and swallowing it here
    // turned that into a plain "deletion failed" string.
    const deleted = await contentOps.deleteAllSiteContent(daLiveOrg, daLiveSite, ({ deleted: count }) =>
        onStepDetail?.(OPERATION_STAGES.clearingDaLiveContent.label, `${itemCount(count, 'file')} deleted`),
    );
    logger.debug(
        `[Teardown] DA.live content deleted: ${deleted.deletedCount} file(s) from ${daLiveOrg}/${daLiveSite}`,
    );
    result.contentDeleted = deleted.success;
    result.deletedCount = deleted.deletedCount;
    if (!deleted.success) {
        result.error = failureSentence(CONTENT_NOT_DELETED, deleted.error, () => deleted.said);
        keepRaw(deleted.error);
    }

    onStep?.(OPERATION_STAGES.clearingSiteSettings.label);
    const { DaLiveConfigService } = await import('@/features/eds/services/daLive/daLiveConfigService');
    const configService = new DaLiveConfigService(tokenProvider, logger);
    const permissions = await configService.removeSitePermissions(daLiveOrg, daLiveSite);
    if (!permissions.success) {
        logger.warn(`[Teardown] Permission cleanup failed: ${permissions.error}`);
    }
    const config = await configService.deleteSiteConfig(daLiveOrg, daLiveSite);
    if (!config.success) {
        logger.debug(`[Teardown] Site config cleanup skipped: ${config.error}`);
    }

    return result;
}
