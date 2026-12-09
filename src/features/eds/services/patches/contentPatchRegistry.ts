/**
 * Content Patch Registry
 *
 * Loads and applies patches to DA.live HTML content during the content copy process.
 * Supports both local patches (bundled in config/content-patches.json) and external
 * patches (fetched from a GitHub repository at runtime).
 *
 * External patches allow decoupling patch maintenance from the Demo Builder release cycle.
 * External repo structure: {path}/patches.json (same format as local content-patches.json)
 *
 * Unlike the v1 templatePatchRegistry (which used separate .ts files for multi-line JS
 * replacements that benefit from syntax highlighting), content patches are short
 * string replacements that fit naturally in JSON.
 */

import contentPatchesConfig from '../../config/content-patches.json';
import { fetchExternalPatches } from './externalPatchFetcher';
import { plain } from '@/core/utils/plainText';
import type { ContentPatchSource } from '@/types/demoPackages';
import type { Logger } from '@/types/logger';


/**
 * Content patch definition (loaded directly from JSON)
 */
export interface ContentPatch {
    id: string;
    pagePath: string;
    description: string;
    searchPattern: string;
    replacement: string;
}

/**
 * Result of applying a content patch
 */
export interface ContentPatchResult {
    patchId: string;
    pagePath: string;
    applied: boolean;
    reason?: string;
}

/**
 * All available content patches (local/bundled)
 */
export const CONTENT_PATCHES: ContentPatch[] = contentPatchesConfig.patches;

/**
 * Gets a content patch by its ID from local patches
 */
export function getContentPatchById(id: string): ContentPatch | undefined {
    return CONTENT_PATCHES.find((p) => p.id === id);
}

const CONTENT_PATCHES_FILENAME = 'patches.json';

/**
 * Get content patches - from external source if configured, else local.
 *
 * External fetch uses the shared `externalPatchFetcher` (same per-source
 * promise cache + failed-promise eviction that `codePatchRegistry` uses).
 *
 * @param patchIds - Array of patch IDs to retrieve
 * @param source - Optional external patch source configuration
 * @param logger - Logger instance
 * @returns Array of ContentPatch objects matching the requested IDs
 */
export async function getContentPatches(
    patchIds: string[],
    source: ContentPatchSource | undefined,
    logger: Logger,
): Promise<ContentPatch[]> {
    let allPatches: ContentPatch[];

    if (source) {
        try {
            allPatches = await fetchExternalPatches<ContentPatch>(source, CONTENT_PATCHES_FILENAME, logger);
        } catch (error) {
            logger.warn(`[ContentPatch] External fetch failed, falling back to local: ${(error as Error).message}`);
            allPatches = CONTENT_PATCHES;
        }
    } else {
        allPatches = CONTENT_PATCHES;
    }

    // Filter to requested patch IDs
    const patchMap = new Map(allPatches.map((p) => [p.id, p]));
    return patchIds
        .map((id) => patchMap.get(id))
        .filter((patch): patch is ContentPatch => patch !== undefined);
}

/**
 * Applies content patches to HTML content for a specific page path.
 *
 * Filters patches to only those matching both the page path AND the provided patch IDs,
 * then applies search/replace on the HTML string.
 *
 * Supports both local patches (bundled) and external patches (fetched from GitHub repo).
 *
 * @param html - HTML content to patch
 * @param pagePath - Current page path (e.g., "/index", "/phones")
 * @param patchIds - Array of patch IDs to apply (from demo-packages.json)
 * @param logger - Logger instance
 * @param contentPatchSource - Optional external patch source configuration
 * @returns Object with patched HTML and results array
 */
export async function applyContentPatches(
    html: string,
    pagePath: string,
    patchIds: string[],
    logger: Logger,
    contentPatchSource?: ContentPatchSource,
): Promise<{ html: string; results: ContentPatchResult[] }> {
    const results: ContentPatchResult[] = [];

    if (!patchIds || patchIds.length === 0) {
        return { html, results };
    }

    // Get patches from external source or local
    const allPatches = await getContentPatches(patchIds, contentPatchSource, logger);

    // Unknown patch IDs are reported BEFORE the page filter. An id no ledger
    // defines yields no patches at all, so guarding this on the FILTERED list
    // swallowed exactly the typo the warning exists to surface: the more of the
    // requested ids were wrong the quieter it got, and a list where every id was
    // wrong said nothing whatsoever.
    const foundIds = new Set(allPatches.map((p) => p.id));
    const unknownIds = patchIds.filter((id) => !foundIds.has(id));
    if (unknownIds.length > 0) {
        logger.warn(`[ContentPatch] Unknown content patch IDs: ${unknownIds.join(', ')}`);
    }

    // Filter to patches matching the current page path. No early return on an
    // empty list: the loop below does not run, and the result is the same
    // untouched html either way.
    const patchesToApply = allPatches.filter((patch) => patch.pagePath === pagePath);

    let patchedHtml = html;

    for (const patch of patchesToApply) {
        if (!patchedHtml.includes(patch.searchPattern)) {
            results.push({
                patchId: patch.id,
                pagePath: patch.pagePath,
                applied: false,
                reason: plain('Search pattern not found in content'),
            });
            continue;
        }

        patchedHtml = patchedHtml.replace(patch.searchPattern, patch.replacement);

        logger.info(`[ContentPatch] Applied '${patch.id}' to ${patch.pagePath}`);
        results.push({
            patchId: patch.id,
            pagePath: patch.pagePath,
            applied: true,
        });
    }

    return { html: patchedHtml, results };
}
