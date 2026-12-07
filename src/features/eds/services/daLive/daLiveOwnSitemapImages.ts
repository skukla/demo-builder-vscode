/**
 * The created storefront's sitemap images, taken from its own published pages.
 *
 * The copy writes the sitemap with the template's image addresses moved to the new
 * site (`daLiveOwnSitemap.ts`). The file name is kept, and that is not always the
 * name the new site serves: measured 2026-12-07 (EDS-75 live check), the `.png`
 * page images kept their names, but the `.jpg` ones on `/docs/library/blocks/hero`
 * and `/cards` did not (`media_1dc0a2d...jpg` on the template, `media_1061934...jpg`
 * on the copy), so those rows' images 404ed. A page's image name is known only once
 * the page is previewed, so after the publish this reads each listed page's own
 * `og:image` and writes any row whose image differs. The sheet publish that follows
 * puts the result live.
 *
 * Only images that are page media on the new site (`<origin>/.../media_*`) are
 * asked about. `/default-meta-image.png` is a code file the template's own sitemap
 * names too, and it 404s there as well, so it is left as it is.
 *
 * @module features/eds/services/daLive/daLiveOwnSitemapImages
 */

import { DaLiveAuthError } from '../types';
import type { DaLiveApiClient } from './daLiveApiClient';
import { DA_LIVE_BASE_URL } from './daLiveConstants';
import { liveOrigin, SITEMAP_PATH } from './daLiveOwnSitemap';
import { sheetWebPath, writeSheetFile } from './daLiveSpreadsheetCopy';
import { readServedSheets, type SheetRow } from './daLiveSpreadsheetUtils';
import { plain } from '@/core/utils/plainText';
import { TIMEOUTS } from '@/core/utils/timeoutConfig';
import type { Logger } from '@/types/logger';

/** How many pages are read at once. */
const PAGE_READ_BATCH = 5;

/** What the refresh did: how many rows took a new image, and whether the sheet was written. */
export interface SitemapImageRefresh {
    updated: number;
    written: boolean;
}

const NOTHING: SitemapImageRefresh = { updated: 0, written: false };

/** Whether a copy wrote its own sitemap, read from the sheets it recorded for publishing. */
export function wroteOwnSitemap(sheetPaths: readonly string[]): boolean {
    return sheetPaths.includes(sheetWebPath(SITEMAP_PATH));
}

/** The `content` of a page's `og:image` meta tag, its HTML entities for `&` decoded. */
function readOgImage(html: string): string | null {
    for (const tag of html.match(/<meta\b[^>]*>/gi) ?? []) {
        if (!/\bproperty\s*=\s*["']og:image["']/i.test(tag)) continue;
        const content = /\bcontent\s*=\s*"([^"]*)"|\bcontent\s*=\s*'([^']*)'/i.exec(tag);
        const value = content?.[1] ?? content?.[2];
        if (value) return value.replace(/&#x26;|&#38;|&amp;/gi, '&');
    }
    return null;
}

/** The published page's own image, or null when the page cannot be read or names none. */
async function pageImage(origin: string, path: string): Promise<string | null> {
    try {
        const response = await fetch(`${origin}${path}`, {
            signal: AbortSignal.timeout(TIMEOUTS.NORMAL),
        });
        return response.ok ? readOgImage(await response.text()) : null;
    } catch {
        return null;
    }
}

/** A row whose image is page media on this site, so its page may serve it under another name. */
function isPageMedia(row: SheetRow, origin: string): boolean {
    const { image, path } = row;
    return (
        typeof path === 'string' &&
        typeof image === 'string' &&
        image.startsWith(`${origin}/`) &&
        image.includes('/media_')
    );
}

/** Give each row its page's own image. Returns how many rows changed. */
async function refreshRows(rows: SheetRow[], origin: string): Promise<number> {
    const candidates = rows.filter((row) => isPageMedia(row, origin));
    let updated = 0;
    for (let i = 0; i < candidates.length; i += PAGE_READ_BATCH) {
        const batch = candidates.slice(i, i + PAGE_READ_BATCH);
        const images = await Promise.all(batch.map((row) => pageImage(origin, String(row.path))));
        batch.forEach((row, index) => {
            const image = images[index];
            if (image && image !== row.image) {
                row.image = image;
                updated++;
            }
        });
    }
    return updated;
}

/**
 * Read the destination's sitemap sheet back from DA.live, give each row its
 * published page's own `og:image`, and write the sheet once if any row changed.
 * Run after the pages are published and before the sheets are.
 *
 * @throws DaLiveAuthError on a 401, from the read or the write. The pipeline step
 *   that runs this logs it and goes on: the sitemap is still published as written.
 */
export async function refreshOwnSitemapImages(
    deps: { apiClient: DaLiveApiClient; logger: Logger },
    destination: { org: string; site: string },
): Promise<SitemapImageRefresh> {
    const token = await deps.apiClient.getImsToken();
    const site = `${DA_LIVE_BASE_URL}/source/${destination.org}/${destination.site}`;
    const response = await deps.apiClient.fetchWithRetry(`${site}${sheetWebPath(SITEMAP_PATH)}`, {
        method: 'GET',
        headers: { Authorization: `Bearer ${token}` },
    });
    if (response.status === 401) {
        throw new DaLiveAuthError(plain('DA.live token expired while reading the sitemap'));
    }
    if (!response.ok) return NOTHING;

    const sheets = readServedSheets(await response.json());
    if (!sheets) return NOTHING;

    const origin = liveOrigin(destination);
    let updated = 0;
    for (const sheet of sheets) updated += await refreshRows(sheet.rows, origin);
    if (updated === 0) return NOTHING;

    const written = await writeSheetFile(deps, token, destination, SITEMAP_PATH, sheets);
    deps.logger.info(`[DA.live] Sitemap: ${updated} image(s) taken from the published pages`);
    return { updated, written };
}
