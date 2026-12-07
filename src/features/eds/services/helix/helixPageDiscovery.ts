/**
 * HelixPageDiscovery — which DA.live documents are publishable pages.
 *
 * Walks the site's DA.live tree and returns the web paths a publish should
 * cover: HTML documents only, minus the exclusion lists that keep non-content
 * files (metadata, redirects, placeholders) and config folders out of a
 * publish, with `/x/index` named by its folder's address `/x/`.
 *
 * Extracted from `helixSiteContent.ts` on 2026-10-08 (EDS-8). This knows
 * DA.live's listing shape and nothing about the Admin API.
 *
 * @module features/eds/services/helix/helixPageDiscovery
 */

import type { DaLiveSourceOperations } from '../daLive/daLiveSourceOperations';
import { DaLiveAuthError } from '../types';
import type { Logger } from '@/types/logger';

/**
 * File names to exclude from publishing (non-content files). Read outside this
 * module only through {@link isSkippedByPublish}: a reset's leftover-page check must
 * not read "not republished" as "left over" for a page this step never publishes.
 */
const EXCLUDED_NAMES = [
    'metadata', // metadata.json
    'redirects', // redirects.json
    'placeholders', // placeholders.json
    'query-index', // query-index.json
    'test-index', // test files
];

/**
 * Folder names to exclude from publishing. Read outside this module the same way
 * as {@link EXCLUDED_NAMES}.
 *
 * `enrichment` is NOT here: its pages are what a storefront's enrichment block loads
 * (`fetchIndex('enrichment/enrichment')`), so a copy that leaves them unpublished
 * shows an empty block (EDS-40, measured on a colleague's demo 2026-10-12). The
 * generated robots.txt already keeps them out of search.
 */
const EXCLUDED_FOLDERS = [
    '.helix',
    '.milo',
    'placeholders',
    'experiments', // A/B test variants: kept off a copy on purpose (owner, 2026-10-12; EDS-40 research)
];

/**
 * Whether the whole-site publish leaves a page out: one with an excluded name, or
 * under an excluded folder. A copied page it leaves out is never on the live site,
 * so the reset's leftover check, the missing-page check and the storefront's own
 * sitemap all read it with this.
 *
 * @param path - a content or web path, with or without a leading or trailing slash
 */
export function isSkippedByPublish(path: string): boolean {
    const segments = path.split('/').filter(Boolean);
    const name = segments[segments.length - 1] ?? '';
    if (EXCLUDED_NAMES.includes(name)) return true;
    return segments.slice(0, -1).some((folder) => EXCLUDED_FOLDERS.includes(folder));
}

/** What page discovery needs: the DA.live listing and somewhere to log. */
export interface HelixPageDiscoveryDeps {
    logger: Logger;
    daLiveOps: Pick<DaLiveSourceOperations, 'listDirectory'>;
}

/**
 * Lists the publishable pages of a DA.live site.
 */
export class HelixPageDiscovery {
    constructor(private deps: HelixPageDiscoveryDeps) {}

    private get logger(): Logger {
        return this.deps.logger;
    }

    /**
     * Recursively list all publishable pages from DA.live
     *
     * DA.live API response structure:
     * - Files have: { name, path, ext, lastModified }
     * - Folders have: { name, path } (no ext field)
     *
     * @param org - Organization name (DA.live org)
     * @param site - Site name in DA.live
     * @param path - Starting path (default: root)
     * @returns Array of web paths to publish
     */
    async listAllPages(org: string, site: string, path: string = '/'): Promise<string[]> {
        const pages: string[] = [];
        // DA.live paths include org/site prefix, need to strip it for recursion
        const pathPrefix = `/${org}/${site}`;

        try {
            const entries = await this.deps.daLiveOps.listDirectory(org, site, path);

            for (const entry of entries) {
                // Determine if it's a folder (no ext field) or file (has ext field)
                const isFolder = !entry.ext;

                if (isFolder) {
                    // Skip excluded folders
                    if (EXCLUDED_FOLDERS.includes(entry.name)) {
                        continue;
                    }

                    // Recursively list subdirectory
                    // The path in the response is like /org/site/folder, need to strip prefix for recursion
                    const relativePath = entry.path.replace(pathPrefix, '') || '/';
                    const subPages = await this.listAllPages(org, site, relativePath);
                    pages.push(...subPages);
                } else {
                    // It's a file - check if it's publishable HTML content
                    if (entry.ext !== 'html') {
                        continue;
                    }

                    // Skip excluded names
                    if (EXCLUDED_NAMES.includes(entry.name)) {
                        continue;
                    }

                    // Convert DA.live path to web path
                    // entry.path is like /org/site/accessories.html
                    // We need /accessories (strip prefix and .html)
                    const webPath = this.daLivePathToWebPath(entry.path, pathPrefix);
                    pages.push(webPath);
                }
            }
        } catch (error) {
            // An expired sign-in fails EVERY folder, so the listing would come back empty
            // and a publish would answer "no publishable pages" to an SC whose fix is to
            // sign in (EDS-29). It goes up as itself; other failures lose one folder.
            if (error instanceof DaLiveAuthError) throw error;
            this.logger.warn(`[Helix] Failed to list ${path}: ${(error as Error).message}`);
        }

        return pages;
    }

    /**
     * Convert a DA.live path to a web path
     * DA.live path: /org/site/accessories.html -> /accessories
     * DA.live path: /org/site/products/index.html -> /products/
     *
     * A folder's index keeps its trailing slash: aem.live serves it at `/products/`,
     * and `/products` is the document `products`, which 404s. Published without the
     * slash, the page never went live (EDS-75, 2026-12-07: `/sales/order/view/` and the
     * other folder pages answered 404 on a new storefront while the template served them).
     */
    private daLivePathToWebPath(daLivePath: string, pathPrefix: string): string {
        // Strip the org/site prefix
        let webPath = daLivePath.replace(pathPrefix, '');

        // Remove .html extension
        webPath = webPath.replace(/\.html$/i, '');

        webPath = webPath.replace(/\/index$/, '/');

        return webPath || '/';
    }
}
