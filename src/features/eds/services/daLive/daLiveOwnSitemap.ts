/**
 * The created storefront's own sitemap sheet, written from the pages the copy wrote.
 *
 * A source site serves `/sitemap.json` (the shipped brands' content index, and the
 * template's search-engine list). Copied as it was, the new storefront listed the
 * source's pages and pointed at the source's images: measured 2026-11-18, a created
 * storefront's sitemap was the template's byte for byte, 131 paths, 60 of them French
 * pages the demo never had (EDS-75). So the main copy leaves the sheet out, and it is
 * written once every page is in: the source's rows for the pages that were copied
 * and that the publish puts live, with every Edge Delivery site's address replaced
 * by the destination's. A template's rows can name a second template site (measured
 * 2026-12-07: the Starter template's `/customer/sidebar-fragment` image is on
 * `boilerplate-b2b-accs`), so any such address moves, not only the source's.
 *
 * Image addresses keep their file name here and change only the site. That name is
 * not always the one the new site serves: measured 2026-12-07, `.png` page images
 * kept their names on the copy and `.jpg` ones did not. So once the pages are
 * published, `daLiveOwnSitemapImages.ts` gives each row its page's own `og:image`.
 * `/default-meta-image.png` is left as it is: it 404s on the template sites too.
 *
 * Creation and reset both copy through `DaLiveContentCopy.copyContentFromSource`,
 * so both write the same sheet.
 *
 * @module features/eds/services/daLive/daLiveOwnSitemap
 */

import { isSkippedByPublish } from '../helix/helixPageDiscovery';
import type { DaLiveApiClient } from './daLiveApiClient';
import { COPY_FAILED } from './daLiveFileCopy';
import { copySpreadsheetFile, isSpreadsheetPath, sheetWebPath } from './daLiveSpreadsheetCopy';
import type { ServedSheet, SheetRow } from './daLiveSpreadsheetUtils';
import type { Logger } from '@/types/logger';

/**
 * The content path of the sitemap sheet. Reference discovery is told it has been
 * seen, so a page linking to it never copies the source's sheet as it is.
 */
export const SITEMAP_PATH = '/sitemap';

/**
 * Take the sitemap sheet out of the paths the main copy will copy.
 *
 * Only a `/sitemap` the source serves as a sheet is taken. Anything else at that
 * path (an authored page, or a listed path the source does not serve) stays with
 * the main copy, which copies a page and skips a path the source does not have
 * (walk F287), as it did before.
 *
 * @returns whether the source has a sitemap sheet, so it is written after the pages
 */
export async function takeSitemapSheet(
    contentPaths: string[],
    source: { org: string; site: string },
): Promise<boolean> {
    const index = contentPaths.indexOf(SITEMAP_PATH);
    if (index === -1 || !(await isSpreadsheetPath(liveOrigin(source), SITEMAP_PATH))) return false;
    contentPaths.splice(index, 1);
    return true;
}

/** A copied content path as a sitemap row names it: DA.live's `/x/index` is the page `/x/`. */
function asSitemapPath(contentPath: string): string {
    return contentPath.replace(/\/index$/, '/');
}

/** An Edge Delivery site's address: `https://<branch>--<site>--<org>.aem.live` (or `.page`, `hlx.`). */
const EDS_ORIGIN = /https:\/\/[a-z0-9-]+--[a-z0-9-]+--[a-z0-9-]+\.(?:aem|hlx)\.(?:live|page)/gi;

/** Every string value of a row with any Edge Delivery site's address replaced by the destination's. */
function rehomeRow(row: SheetRow, destOrigin: string): SheetRow {
    const rehomed: SheetRow = {};
    for (const [key, value] of Object.entries(row)) {
        rehomed[key] = typeof value === 'string' ? value.replace(EDS_ORIGIN, destOrigin) : value;
    }
    return rehomed;
}

/** The published origin of an Edge Delivery site. */
export function liveOrigin(site: { org: string; site: string }): string {
    return `https://main--${site.site}--${site.org}.aem.live`;
}

/**
 * The source's sitemap sheets rewritten for the destination: only rows whose
 * `path` was copied and is published (a page the publish skips, such as one named
 * `metadata`, is never live), every address moved to the destination site.
 * Columns are kept even when no row is, so the sheet is still a sitemap.
 */
function ownSitemapSheets(
    sheets: ServedSheet[],
    copiedPaths: readonly string[],
    destination: { org: string; site: string },
): ServedSheet[] {
    const live = new Set(copiedPaths.filter((p) => !isSkippedByPublish(p)).map(asSitemapPath));
    const destOrigin = liveOrigin(destination);
    return sheets.map((sheet) => {
        const rows = sheet.rows
            .filter((row) => typeof row.path === 'string' && live.has(row.path))
            .map((row) => rehomeRow(row, destOrigin));
        const columns = sheet.columns ?? Object.keys(sheet.rows[0] ?? {});
        return { ...sheet, rows, total: rows.length, columns };
    });
}

/** What a whole-site copy records about its sitemap, appended to like every other file. */
interface SitemapOutcome {
    copiedFiles: string[];
    failedFiles: { path: string; error: string }[];
    sheetPaths: string[];
}

/**
 * Write the destination's own sitemap from the source's, after every page is copied.
 * Recorded like any copied sheet: in `copiedFiles` and `sheetPaths` (so it is
 * published), or in `failedFiles` when it could not be written.
 *
 * @throws DaLiveAuthError on a 401, as every sheet copy does
 */
export async function writeOwnSitemap(
    deps: { apiClient: DaLiveApiClient; logger: Logger },
    source: { org: string; site: string },
    destination: { org: string; site: string },
    outcome: SitemapOutcome,
): Promise<void> {
    const copiedPaths = [...outcome.copiedFiles];
    const written = await copySpreadsheetFile(
        deps,
        await deps.apiClient.getImsToken(),
        source,
        SITEMAP_PATH,
        destination,
        SITEMAP_PATH,
        (sheets) => ownSitemapSheets(sheets, copiedPaths, destination),
    );
    if (!written) {
        outcome.failedFiles.push({ path: SITEMAP_PATH, error: COPY_FAILED });
        return;
    }
    outcome.copiedFiles.push(SITEMAP_PATH);
    outcome.sheetPaths.push(sheetWebPath(SITEMAP_PATH));
}
