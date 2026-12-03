/**
 * Helix operations on a site's CODE and CDN cache — the GitHub side, no DA.live content.
 *
 * `previewCode` syncs a file from GitHub to the CDN (config.json after an
 * update); `purgeCacheAll` invalidates every cached page; `deleteCode` removes one
 * file from AEM's copy of the code once the repository is gone (EDS-67). None reads
 * authored content, so none sends the content-source credential.
 *
 * Extracted from `helixService.ts` on 2026-10-03 (EDS-8, its fourth cut). The
 * facade keeps both methods with their signatures and delegates here.
 *
 * @module features/eds/services/helix/helixCodeOperations
 */

import { helixStatusSaid } from '../errorFormatters';
import type { HelixAdminAuth } from './helixAdminAuth';
import { adminApi401, getXError, throwCredentialRefused } from './helixAdminErrors';
import { buildPartitionUrl, normalizeWebPath as normalizeHelixPath } from './helixApiClient';
import { plain, PlainError, plainLine, plainName } from '@/core/utils/plainText';
import { sleep } from '@/core/utils/sleep';
import { TIMEOUTS } from '@/core/utils/timeoutConfig';
import type { Logger } from '@/types/logger';

/**
 * Backoff (ms) before each `previewCode` retry after a 400 from Helix Admin.
 * A 400 immediately after a push means Helix's code mirror hasn't indexed the
 * new commit yet; it typically catches up in <10s, so 3 retries at 1s/3s/7s
 * (~11s total) span that window. Only 400 retries — other statuses throw at once.
 */
const PREVIEW_RETRY_DELAYS_MS = [1000, 3000, 7000];

/** What a code or cache operation needs: the credential seam and somewhere to log. */
interface CodeOperationDeps {
    auth: HelixAdminAuth;
    logger: Logger;
}

/**
 * Purge all cached content from the live CDN
 *
 * Use this before publishing when recreating a site with the same name,
 * or when resetting/republishing to ensure stale content is cleared.
 *
 * This is especially important when:
 * - A site was deleted and recreated with the same name
 * - Reset to template operations
 * - Republishing after content source changes
 *
 * The purge request is sent to all CDN edge nodes, but propagation
 * may take a few seconds to complete globally.
 *
 * @param deps - credential seam and logger
 * @param org - Organization/owner name
 * @param site - Site/repository name
 * @param branch - Branch name
 * @throws DaLiveAuthError on a 403 (a refused credential); Error on other failures
 */
export async function purgeCacheAll(
    deps: CodeOperationDeps,
    org: string,
    site: string,
    branch: string,
): Promise<void> {
    const { logger } = deps;
    const token = await deps.auth.getGitHubToken();
    const url = buildPartitionUrl('cache', org, site, branch, '/*');

    logger.debug(`[Helix] Purging all cached content: ${url}`);

    // Cache purge only needs GitHub token (x-auth-token) for caller auth.
    // No x-content-source-authorization needed — cache operations don't
    // access DA.live content, they only invalidate the CDN cache layer.
    const response = await fetch(url, {
        method: 'POST',
        headers: {
            ...(await deps.auth.tryAdminBearer()),
            'x-auth-token': token,
        },
        signal: AbortSignal.timeout(TIMEOUTS.NORMAL),
    });

    // 404 is acceptable (nothing cached yet)
    if (response.status === 404) {
        logger.debug('[Helix] No cached content to purge (404)');
        return;
    }

    // 401 is authentication failure
    if (response.status === 401) {
        throw adminApi401();
    }

    // 403 is a refused credential, as on preview and publish — an expired admin
    // Bearer is refused with the same x-error as a missing role.
    if (response.status === 403) {
        await throwCredentialRefused(response, plain('purge this site cache'));
    }

    if (!response.ok) {
        throw new PlainError(
            helixStatusSaid(response.status, plain('Failed to purge cache')),
            `Failed to purge cache: ${response.status} ${response.statusText}`,
        );
    }

    logger.debug('[Helix] Successfully purged all cached content');
}

/**
 * Preview a code file (sync from GitHub to CDN)
 *
 * This triggers the Helix Admin to fetch code from GitHub
 * and make it available on the CDN. Used for config files
 * like config.json that need to be refreshed after updates.
 *
 * Unlike content preview, code preview only requires GitHub auth
 * (no DA.live token needed since code comes from GitHub).
 *
 * @param deps - credential seam and logger
 * @param org - Organization/owner name
 * @param site - Site/repository name
 * @param path - File path (e.g., '/config.json')
 * @param branch - Branch name
 * @throws Error on access denied (403) or network error
 *
 * Retries on 400 only (up to {@link PREVIEW_RETRY_DELAYS_MS}.length times):
 * a 400 right after a push means Helix's code mirror hasn't indexed the new
 * commit yet, and it usually catches up within the backoff window. Every
 * other status keeps its immediate-throw semantics.
 */
export async function previewCode(
    deps: CodeOperationDeps,
    org: string,
    site: string,
    path: string,
    branch: string,
): Promise<void> {
    const { logger } = deps;
    const githubToken = await deps.auth.getGitHubToken();
    const cleanPath = normalizeHelixPath(path);
    const url = buildPartitionUrl('code', org, site, branch, cleanPath);

    logger.debug(`[Helix] Previewing code: ${url}`);

    // retryIndex 0 = initial attempt; 1..N = retries after a 400.
    for (let retryIndex = 0; ; retryIndex++) {
        const response = await fetch(url, {
            method: 'POST',
            headers: {
                ...(await deps.auth.tryAdminBearer()),
                'x-auth-token': githubToken,
            },
            // Fresh timeout signal per attempt — a reused signal from an
            // earlier attempt could already be aborted.
            signal: AbortSignal.timeout(TIMEOUTS.LONG),
        });

        if (response.status === 401) {
            throw adminApi401();
        }

        if (response.status === 403) {
            await throwCredentialRefused(response, plain('preview this code'));
        }

        // Helix's code mirror hasn't caught up with the just-pushed commit
        // yet. Back off and retry; the mirror typically indexes within ~10s.
        // A 400 also means "cannot fetch this code at all" (the App not
        // covering the repo, a bad fstab), and only `x-error` says which —
        // so it is logged on every attempt and carried into the final error.
        // Measured 2026-09-30: a fresh repo 400'd through every retry on two
        // publishes and this method reported nothing but "not caught up".
        const reason = getXError(response);
        if (response.status === 400 && retryIndex < PREVIEW_RETRY_DELAYS_MS.length) {
            const delayMs = PREVIEW_RETRY_DELAYS_MS[retryIndex];
            logger.debug(
                `[Helix] previewCode 400 on attempt ${retryIndex + 1} — ` +
                    `Helix mirror not caught up, retrying in ${delayMs}ms` +
                    (reason ? ` (x-error: ${reason})` : ''),
            );
            await sleep(delayMs);
            continue;
        }

        if (!response.ok) {
            throw new PlainError(
                helixStatusSaid(response.status, plain("Adobe didn't accept the code.")),
                `Failed to preview code: ${response.status} ${response.statusText}` +
                    (reason ? ` — ${reason}` : ''),
            );
        }

        logger.debug(`[Helix] Successfully previewed code: ${cleanPath}`);
        return;
    }
}

/**
 * Delete one file from AEM's copy of a site's code (the "code bus"), which also
 * purges it from the live CDN.
 *
 * Deleting the GitHub repository does not clear that copy: after skukla/scratch-1022-b
 * was deleted, its `scripts/aem.js` still answered 200 on aem.live while every page
 * answered 404 (EDS-67). The Admin API documents no wildcard for this DELETE, so a
 * caller removes the files one by one (`storefrontCodeRemoval.ts`).
 *
 * The DA.live IMS Bearer alone: measured 2026-10-28, AFTER the repository was gone,
 * it answered 204 and the live URL then answered 404. No GitHub token is sent, since
 * by then there is no repository for it to prove access to.
 *
 * @param deps - credential seam and logger
 * @param org - GitHub owner
 * @param site - GitHub repository name
 * @param path - the file's repository path (`/scripts/aem.js`)
 * @param branch - Branch name
 * @throws Error on a 401 (the admin-API refusal) and on any other failure, with its
 *   status and `x-error`; a 404 is success, the file being gone already
 */
export async function deleteCode(
    deps: CodeOperationDeps,
    org: string,
    site: string,
    path: string,
    branch: string,
): Promise<void> {
    const cleanPath = normalizeHelixPath(path);
    const url = buildPartitionUrl('code', org, site, branch, cleanPath);

    const response = await fetch(url, {
        method: 'DELETE',
        headers: await deps.auth.tryAdminBearer(),
        signal: AbortSignal.timeout(TIMEOUTS.NORMAL),
    });

    if (response.status === 404) {
        deps.logger.debug(`[Helix] Code already gone: ${cleanPath}`);
        return;
    }
    if (response.status === 401) {
        throw adminApi401();
    }
    if (!response.ok) {
        const reason = getXError(response);
        throw new PlainError(
            plainLine`Couldn't delete ${plainName(cleanPath)} from the site's code`,
            `Failed to delete code ${cleanPath}: ${response.status} ${response.statusText}` +
                (reason ? ` — ${reason}` : ''),
        );
    }
    deps.logger.debug(`[Helix] Deleted code: ${cleanPath}`);
}
