/**
 * Shared external-patch fetcher.
 *
 * Both {@link contentPatchRegistry} and {@link codePatchRegistry} fetch
 * `{file}.json` patch ledgers from a GitHub-hosted `eds-demo-patches`-style
 * repo with the same shape (`{ patches: T[], retired?: R[] }`), the same per-source
 * caching, and the same failure-evicts-from-cache discipline. This module
 * is the one place that knows the HTTP shape + URL convention.
 *
 * Caching: the cache key is the full path (owner/repo/path/fileName), so
 * different file names (e.g. `patches.json` vs `code-patches.json`) for
 * the same source coexist without interference. On rejection the entry
 * is evicted so the next call retries from network.
 *
 * @module features/eds/services/patches/externalPatchFetcher
 */

import { readLatestTagFromWeb, readNewestRelease } from '@/core/releases/readNewestRelease';
import { releasedRepoOf } from '@/core/releases/releasedRepos';
import { PlainError, plainLine, plainName } from '@/core/utils/plainText';
import { TIMEOUTS } from '@/core/utils/timeoutConfig';
import type { Logger } from '@/types/logger';

/** Minimal shape both ContentPatchSource and CodePatchSource satisfy. */
interface PatchSourceLike {
    owner: string;
    repo: string;
    path: string;
}

interface PatchFetchResponse<T, R> {
    patches?: T[];
    retired?: R[];
}

/**
 * One ledger file as read: its patches, and the patches it retired (EDS-62). `retired`
 * names what Demo Builder used to write and now takes back out; a ledger with none
 * answers an empty list.
 */
export interface ExternalLedger<T, R> {
    patches: T[];
    retired: R[];
}

const sharedCache = new Map<string, Promise<ExternalLedger<unknown, unknown>>>();

/** Resolved git ref per `owner/repo`. Only successful tag resolutions are
 *  cached — see {@link resolveRef}. */
const refCache = new Map<string, Promise<string>>();

/** Branch used when a patches repo someone else owns has no published release. */
export const UNPINNED_REF = 'main';

/** Forget the resolved release of a repo, so the next read asks GitHub again. */
export function forgetPatchRef(owner: string, repo: string): void {
    refCache.delete(`${owner}/${repo}`);
}

/**
 * Resolve which git ref to read patches from: the repo's latest published release, so shipping a
 * patch is a deliberate act with a record and a rollback target.
 *
 * A repository the builder owns never falls back to `main`: a push reaches nobody until it is
 * released, and a failed lookup must not hand a storefront an unreleased commit. If neither the
 * API nor the web address can say, this throws, and the caller treats the patches as unreadable.
 * Someone else's repository may have no releases at all, so it does read `main`, and says so.
 *
 * A fallback is never cached: a transient failure on the release lookup must
 * not leave the channel unpinned for the rest of the session.
 *
 * Exported as the ONE ref authority for the patches repo: `readLkgSha`
 * (lkgReader) resolves through this too, so the ledger and the LKG pointer
 * always come from the same snapshot, which a release freezes together.
 * Split refs meant release-day ledgers applied against a daily-advancing canonical.
 */
export async function resolvePatchRef(
    owner: string,
    repo: string,
    logger: Logger,
): Promise<string> {
    const key = `${owner}/${repo}`;
    const cached = refCache.get(key);
    if (cached) return cached;

    const release = await readNewestRelease(key, 'stable', {
        timeoutMs: TIMEOUTS.PREREQUISITE_CHECK,
    });
    const tag = release?.tag_name ?? (await readLatestTagFromWeb(key));
    if (tag) {
        refCache.set(key, Promise.resolve(tag));
        logger.info(`[Patch] Pinned ${key} to release ${tag}`);
        return tag;
    }

    if (releasedRepoOf(`https://github.com/${key}`)) {
        throw new PlainError(plainLine`Could not read the newest release of ${plainName(key)}.`);
    }

    logger.warn(
        `[Patch] No published release for ${key} — falling back to ${UNPINNED_REF}. `
            + `Patches are unpinned until a release is cut.`,
    );
    return UNPINNED_REF;
}

/**
 * Fetch an external patches-style JSON ledger with per-source caching.
 *
 * The expected file shape is `{ patches: T[], retired?: R[] }`. Returns both lists (each
 * `[]` when the field is missing). Throws on HTTP error or fetch timeout — callers
 * translate that into the appropriate non-applied result + warning.
 *
 * @param source - `{owner, repo, path}` of the patches repo + family directory
 * @param fileName - File name within `path`, e.g. `'patches.json'` or `'code-patches.json'`
 * @param logger - Logger for `[Patch]` info/warn lines
 */
export async function fetchExternalLedger<T, R = never>(
    source: PatchSourceLike,
    fileName: string,
    logger: Logger,
): Promise<ExternalLedger<T, R>> {
    // Keyed by release: a window left open past a new release must read the new ledger.
    const ref = await resolvePatchRef(source.owner, source.repo, logger);
    const cacheKey = `${source.owner}/${source.repo}/${ref}/${source.path}/${fileName}`;
    const cached = sharedCache.get(cacheKey);
    if (cached) return cached as Promise<ExternalLedger<T, R>>;

    logger.info(`[Patch] Fetching ${fileName} from ${source.owner}/${source.repo} at ${ref}`);

    const promise = (async (): Promise<ExternalLedger<T, R>> => {
        const url = `https://raw.githubusercontent.com/${source.owner}/${source.repo}/${ref}/${source.path}/${fileName}`;
        const response = await fetch(url, {
            signal: AbortSignal.timeout(TIMEOUTS.PREREQUISITE_CHECK),
        });
        if (!response.ok) {
            throw new Error(`Failed to fetch ${fileName}: ${response.status} ${response.statusText}`);
        }
        const data = (await response.json()) as PatchFetchResponse<T, R>;
        return { patches: data.patches ?? [], retired: data.retired ?? [] };
    })();

    sharedCache.set(cacheKey, promise as Promise<ExternalLedger<unknown, unknown>>);
    promise.catch(() => sharedCache.delete(cacheKey));

    return promise;
}

/**
 * {@link fetchExternalLedger}'s `patches` alone: what both patch registries apply.
 *
 * @param source - `{owner, repo, path}` of the patches repo + family directory
 * @param fileName - File name within `path`, e.g. `'patches.json'` or `'code-patches.json'`
 * @param logger - Logger for `[Patch]` info/warn lines
 */
export async function fetchExternalPatches<T>(
    source: PatchSourceLike,
    fileName: string,
    logger: Logger,
): Promise<T[]> {
    return (await fetchExternalLedger<T>(source, fileName, logger)).patches;
}

/**
 * Test helper: clear the shared cache between tests.
 *
 * Not part of the production API. Test files for either patch registry
 * call this in `beforeEach` to avoid cross-test cache pollution.
 */
export function _clearExternalPatchCacheForTests(): void {
    sharedCache.clear();
    refCache.clear();
}
