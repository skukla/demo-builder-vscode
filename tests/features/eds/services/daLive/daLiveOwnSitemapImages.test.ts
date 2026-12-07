/**
 * refreshOwnSitemapImages — the sitemap's images are the ones the
 * new storefront's own pages name, read once the pages are published.
 *
 * EDS-75 live check, 2026-12-07: the rows for `/docs/library/blocks/hero` and `/cards`
 * named the template's image files (`media_1dc0a2d...jpg`), but the copied pages on
 * the new site use new names (`media_1061934...jpg`), so those images 404ed. A page's
 * image name is known only after the page is previewed, so the sheet the copy wrote
 * is read back after the publish and each row takes its page's own `og:image`.
 */

import {
    createCopyHarness,
    mockResponse,
    routeFetch,
    TEST_TOKEN,
    uploadedTextOf,
    type CopyHarness,
} from './daLiveContentCopy.testUtils';
import type { DaLiveApiClient } from '@/features/eds/services/daLive/daLiveApiClient';
import { DaLiveAuthError } from '@/features/eds/services/types';
import { refreshOwnSitemapImages as refresh } from '@/features/eds/services/daLive/daLiveOwnSitemapImages';

const DEST = { org: 'dest-org', site: 'dest-site' };
const DEST_LIVE = 'https://main--dest-site--dest-org.aem.live';
const SOURCE_SHEET = 'https://admin.da.live/source/dest-org/dest-site/sitemap.json';
const OLD_IMAGE = `${DEST_LIVE}/docs/library/blocks/media_1dc0a2d.jpg?width=1200&format=pjpg&optimize=medium`;
const NEW_IMAGE = `${DEST_LIVE}/docs/library/blocks/media_1061934.jpg?width=1200&format=pjpg&optimize=medium`;

/** The sitemap as the copy stored it in DA.live: one sheet, named `data`. */
function storedSitemap(rows: Array<Record<string, unknown>>): unknown {
    return {
        data: {
            total: rows.length,
            limit: rows.length,
            offset: 0,
            data: rows,
            ':colWidths': [300, 300, 300],
        },
        ':names': ['data'],
        ':version': 3,
        ':type': 'multi-sheet',
    };
}

/** A published page's head as aem.live serves it: `&` in the address written `&#x26;`. */
function pageWithImage(image: string): string {
    return `<html><head><meta property="og:image" content="${image.replace(/&/g, '&#x26;')}"></head></html>`;
}

describe('refreshOwnSitemapImages', () => {
    let h: CopyHarness;

    /** The refresh, run with the harness's fake DA.live client (built as the class's own fake is). */
    const refreshOwnSitemapImages = (harness: CopyHarness, destination: typeof DEST) =>
        refresh({ apiClient: harness.apiClient as unknown as DaLiveApiClient, logger: harness.logger }, destination);

    function storeSitemap(rows: Array<Record<string, unknown>>): void {
        h.apiClient.fetchWithRetry.mockImplementation(async (url: string, init: unknown) => {
            const method =
                typeof init === 'function'
                    ? (init as () => RequestInit)().method
                    : (init as RequestInit).method;
            if (url === SOURCE_SHEET && method === 'GET') {
                return mockResponse(200, storedSitemap(rows), 'application/json');
            }
            return mockResponse(200);
        });
    }

    const writes = (): number[] =>
        h.apiClient.fetchWithRetry.mock.calls
            .map((call, index) => ({ call, index }))
            .filter(({ call }) => typeof call[1] === 'function')
            .map(({ index }) => index);

    beforeEach(() => {
        jest.clearAllMocks();
        h = createCopyHarness();
    });

    it("gives a row its published page's own image, and writes the sheet back", async () => {
        storeSitemap([{ path: '/docs/library/blocks/hero', title: 'Hero', image: OLD_IMAGE }]);
        routeFetch([
            {
                when: (u) => u === `${DEST_LIVE}/docs/library/blocks/hero`,
                respond: mockResponse(200, pageWithImage(NEW_IMAGE)),
            },
        ]);

        const result = await refreshOwnSitemapImages(h, DEST);

        expect(result).toStrictEqual({ updated: 1, written: true });
        const [index] = writes();
        expect(h.apiClient.fetchWithRetry.mock.calls[index][0]).toBe(SOURCE_SHEET);
        const written = JSON.parse(await uploadedTextOf(h.apiClient.fetchWithRetry, index)) as {
            data: { data: unknown[] };
        };
        expect(written.data.data).toStrictEqual([
            { path: '/docs/library/blocks/hero', title: 'Hero', image: NEW_IMAGE },
        ]);
    });

    it("reads an og:image written with single quotes, attributes in either order, and &amp;", async () => {
        storeSitemap([{ path: '/docs/library/blocks/hero', image: OLD_IMAGE }]);
        const html = `<meta content='${NEW_IMAGE.replace(/&/g, '&amp;')}' property='og:image'>`;
        routeFetch([{ when: () => true, respond: mockResponse(200, `<html><head>${html}</head></html>`) }]);

        const result = await refreshOwnSitemapImages(h, DEST);

        expect(result).toStrictEqual({ updated: 1, written: true });
        const written = JSON.parse(await uploadedTextOf(h.apiClient.fetchWithRetry, writes()[0])) as {
            data: { data: Array<{ image: string }> };
        };
        expect(written.data.data[0].image).toBe(NEW_IMAGE);
    });

    it('stops on an expired DA.live token, so the caller hears of it', async () => {
        h.apiClient.fetchWithRetry.mockResolvedValue(mockResponse(401));

        await expect(refreshOwnSitemapImages(h, DEST)).rejects.toBeInstanceOf(DaLiveAuthError);
    });

    it('reads the sheet with the DA.live token', async () => {
        storeSitemap([]);

        await refreshOwnSitemapImages(h, DEST);

        expect(h.apiClient.fetchWithRetry).toHaveBeenCalledWith(SOURCE_SHEET, {
            method: 'GET',
            headers: { Authorization: `Bearer ${TEST_TOKEN}` },
        });
    });

    it("writes nothing when every image is already the page's own", async () => {
        storeSitemap([{ path: '/docs/library/blocks/hero', image: NEW_IMAGE }]);
        routeFetch([{ when: () => true, respond: mockResponse(200, pageWithImage(NEW_IMAGE)) }]);

        const result = await refreshOwnSitemapImages(h, DEST);

        expect(result).toStrictEqual({ updated: 0, written: false });
        expect(writes()).toStrictEqual([]);
    });

    it('asks only about images that are page media on this site', async () => {
        // `/default-meta-image.png` is a code file, not page media; the template's own
        // sitemap names it too, and it 404s there as well, so it is left as it is.
        storeSitemap([
            { path: '/', image: `${DEST_LIVE}/default-meta-image.png?width=1200` },
            { path: '/about', image: '' },
        ]);
        const calls = routeFetch([]);

        const result = await refreshOwnSitemapImages(h, DEST);

        expect(calls).toStrictEqual([]);
        expect(result).toStrictEqual({ updated: 0, written: false });
    });

    it('keeps a row as it is when its page cannot be read or names no image', async () => {
        storeSitemap([
            { path: '/gone', image: OLD_IMAGE },
            { path: '/bare', image: OLD_IMAGE },
        ]);
        routeFetch([
            {
                when: (u) => u === `${DEST_LIVE}/bare`,
                respond: mockResponse(200, '<html><head></head></html>'),
            },
        ]);

        const result = await refreshOwnSitemapImages(h, DEST);

        expect(result).toStrictEqual({ updated: 0, written: false });
    });

    it('does nothing when the site has no sitemap sheet', async () => {
        h.apiClient.fetchWithRetry.mockResolvedValue(mockResponse(404));

        const result = await refreshOwnSitemapImages(h, DEST);

        expect(result).toStrictEqual({ updated: 0, written: false });
        expect(h.apiClient.fetchWithRetry).toHaveBeenCalledTimes(1);
    });
});
