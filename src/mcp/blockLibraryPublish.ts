/**
 * Block-library publish/unpublish steps for the promote/remove MCP tools.
 *
 * The commit-push-publish tail of `promote_block_to_library` and its inverse:
 * sync the storefront, then preview/publish (or unpublish) the block's DA.live
 * library doc page via the Helix admin API, and republish the block list sheet
 * the row was added to or taken out of (EDS-115: Configure's Save republishes it
 * through the library refresh, and these tools did not). Failures are reported
 * in the returned outcome, never thrown, because the earlier writes may have
 * already succeeded.
 *
 * The push goes through the agent's one sync door (`syncStorefrontForAgent`), so a push
 * refused because GitHub moved on is rebased and pushed once more, as `sync_storefront` and
 * the push hook do. A push that still fails is answered as the PUSH failing, with its reason,
 * and logged (EDS-134): it used to be swallowed into the page step's status, which then named
 * the wrong step and lost the reason.
 *
 * Split from `mcp-server.ts` (god-file decomposition, 2026-08-23).
 *
 * @module mcp/blockLibraryPublish
 */

import type { PromoteBlockContext } from './blockAuthoring';
import type { ProjectFileHooks } from './credentials';
import { plainOf, rawBehind, PlainError } from '@/core/utils/plainText';
import type { TokenProvider } from '@/features/eds/services/daLive/daLiveApiClient';
import { DaLiveContentOperations } from '@/features/eds/services/daLive/daLiveContentOperations';
import {
    HelixApiError,
    previewAndPublishPage,
    unpublishPage,
} from '@/features/eds/services/helix/helixApiClient';
import { syncStorefrontForAgent } from '@/features/eds/services/storefront/agentStorefrontSync';

/**
 * Build a static TokenProvider that returns the given token.
 * The promote flow resolves the DA.live token once (from the injected
 * credentials) and wraps it here — it does not fetch/refresh mid-call.
 */
export function staticTokenProvider(token: string): TokenProvider {
    return { getAccessToken: async () => token };
}

/** The block list sheet the DA.live palette lists blocks from. */
const BLOCK_LIST_SHEET = '/.da/library/blocks.json';

// The DA.live operations log to stderr in the real flow; the MCP tools suppress that noise.
const noopLogger = {
    trace: () => undefined,
    debug: () => undefined,
    info: () => undefined,
    warn: () => undefined,
    error: () => undefined,
};

/** The DA.live operations, signed in with the one token the block tool was handed. */
export function daLiveOpsFor(daLiveToken: string): DaLiveContentOperations {
    return new DaLiveContentOperations(staticTokenProvider(daLiveToken), noopLogger);
}

/** The tokens a block tool was handed. */
export interface BlockToolTokens {
    githubToken?: string;
    daLiveToken: string;
}

/** What the storefront push, and the page step after it, came to. */
export interface StorefrontPublishOutcome {
    /** The code change reached GitHub, there was nothing to push, or it did not reach GitHub. */
    push: 'pushed' | 'nothing-to-push' | 'failed';
    /** Why the push failed, in a sentence: present only with `push: 'failed'`. */
    pushError?: string;
    /**
     * The page step after the push: `'success'`, `'partial'` (an auth failure or error on the
     * page or the block list, or the code publish after the push failed), or `'not-run'` because
     * the push failed.
     */
    pages: 'success' | 'partial' | 'not-run';
}

type PushStep =
    | { push: 'pushed' | 'nothing-to-push'; codePublished: boolean }
    | { push: 'failed'; pushError: string };

/**
 * Commit and push through the agent's sync door. A Helix failure AFTER the push (the code
 * publish) leaves the push landed; anything else means the change did not reach GitHub.
 */
async function pushStorefront(
    ctx: PromoteBlockContext,
    commitMessage: string,
    tokens: BlockToolTokens,
    warn: ProjectFileHooks['warn'],
): Promise<PushStep> {
    try {
        const synced = await syncStorefrontForAgent({
            storefrontPath: ctx.storefrontPath,
            commitMessage,
            githubRepo: ctx.githubRepo,
            githubToken: tokens.githubToken,
            daLiveToken: tokens.daLiveToken,
        });
        return { push: synced.pushed ? 'pushed' : 'nothing-to-push', codePublished: true };
    } catch (err) {
        if (err instanceof HelixApiError) {
            warn?.(`[Block tools] "${commitMessage}" was pushed, but the code publish failed: ${err.message}`);
            return { push: 'pushed', codePublished: false };
        }
        const said = plainOf(err) ?? (err instanceof Error ? err.message : String(err));
        const raw = err instanceof PlainError ? rawBehind(err) : undefined;
        warn?.(`[Block tools] "${commitMessage}" did not reach GitHub: ${said}${raw ? ` (${raw})` : ''}`);
        return { push: 'failed', pushError: said };
    }
}

/** The outcome once the push ran: `pages` from the page step, at most partial if code missed. */
function afterPush(step: Exclude<PushStep, { push: 'failed' }>, pages: 'success' | 'partial'): StorefrontPublishOutcome {
    return { push: step.push, pages: step.codePublished ? pages : 'partial' };
}

/**
 * Storefront commit/push/publish step for promote. Failures are reported via
 * the returned outcome — a failure must NOT throw because the doc page +
 * sheet writes may have already succeeded.
 */
export async function publishStorefrontAndDaLive(
    ctx: PromoteBlockContext,
    blockId: string,
    tokens: BlockToolTokens,
    warn?: ProjectFileHooks['warn'],
): Promise<StorefrontPublishOutcome> {
    const step = await pushStorefront(ctx, `AI: promote block ${blockId} to library`, tokens, warn);
    if (step.push === 'failed') return { push: 'failed', pushError: step.pushError, pages: 'not-run' };
    // Publish the DA.live doc page + sheet via Helix admin API. Failures here are partial — the
    // storefront push already succeeded.
    const { githubToken, daLiveToken } = tokens;
    if (!ctx.githubRepo || !githubToken) return afterPush(step, 'success');
    const { owner, site, branch = 'main' } = ctx.githubRepo;
    try {
        await previewAndPublishPage(owner, site, `/.da/library/blocks/${blockId}`, branch, { githubToken, daLiveToken });
        await previewAndPublishPage(owner, site, BLOCK_LIST_SHEET, branch, { githubToken, daLiveToken });
    } catch {
        return afterPush(step, 'partial');
    }
    return afterPush(step, 'success');
}

/**
 * Reverse of {@link publishStorefrontAndDaLive}: commit/push the storefront
 * removal (the deleted `blocks/<blockId>/` folder), then unpublish the block's
 * library doc page from Helix and republish the block list without its row.
 * Failures are reported via the returned outcome — never thrown, because the
 * code + doc-page + sheet teardown may have already succeeded.
 *
 *   - `pages: 'success'` — the push and the unpublish both succeeded (or nothing to
 *     unpublish because no GitHub repo/token is configured).
 *   - `pages: 'partial'` — the push succeeded but the unpublish or the block list
 *     publish hit an auth failure (401/403) or errored.
 *   - `pages: 'not-run'` — the push failed (`push: 'failed'`, with `pushError`).
 */
export async function unpublishStorefrontAndDaLive(
    ctx: PromoteBlockContext,
    blockId: string,
    tokens: BlockToolTokens,
    warn?: ProjectFileHooks['warn'],
): Promise<StorefrontPublishOutcome> {
    const step = await pushStorefront(ctx, `AI: remove block ${blockId}`, tokens, warn);
    if (step.push === 'failed') return { push: 'failed', pushError: step.pushError, pages: 'not-run' };
    const { githubToken, daLiveToken } = tokens;
    if (!ctx.githubRepo || !githubToken) return afterPush(step, 'success');
    const { owner, site, branch = 'main' } = ctx.githubRepo;
    try {
        const ok = await unpublishPage(owner, site, `/.da/library/blocks/${blockId}`, branch, { githubToken, daLiveToken });
        await previewAndPublishPage(owner, site, BLOCK_LIST_SHEET, branch, { githubToken, daLiveToken });
        return afterPush(step, ok ? 'success' : 'partial');
    } catch {
        return afterPush(step, 'partial');
    }
}
