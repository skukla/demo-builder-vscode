/**
 * DaLiveContentCopy — a created storefront gets its OWN sitemap, not the source's.
 *
 * EDS-75 (walk U3.1, 2026-11-18): a created storefront's `/sitemap.json` was the
 * template's, byte for byte: 131 paths, 60 of them French pages the demo never had,
 * and image URLs on the template's site. The copy took the source's sheet as it was.
 * Now the sheet is written after every page is copied, from the pages that were,
 * with the source site's address swapped for the destination's. Creation and reset
 * both copy through `copyContentFromSource`, so both get the same sheet.
 */

import {
    createCopyHarness,
    mockResponse,
    routeFetch,
    uploadedTextOf,
    type CopyHarness,
} from './daLiveContentCopy.testUtils';
import type { DaLiveContentSource } from '@/features/eds/services/types';

const SOURCE: DaLiveContentSource = {
    org: 'src-org',
    site: 'src-site',
    indexUrl: 'https://main--src-site--src-org.aem.live/full-index.json',
};
const LIVE = 'https://main--src-site--src-org.aem.live';
const DEST_LIVE = 'https://main--dest-site--dest-org.aem.live';
const DEST = 'https://admin.da.live/source/dest-org/dest-site';

/** The source's sitemap as aem.live serves it: pages the demo gets, and one it does not. */
const SOURCE_SITEMAP = {
    total: 3,
    offset: 0,
    limit: 3,
    columns: ['path', 'lastModified', 'title', 'image'],
    data: [
        { path: '/', lastModified: 1, title: 'Home', image: `${LIVE}/media_abc.png?width=1200` },
        {
            path: '/about',
            lastModified: 2,
            title: 'About',
            image: `${LIVE}/default-meta-image.png`,
        },
        { path: '/fr/', lastModified: 3, title: 'Accueil', image: `${LIVE}/media_def.png` },
    ],
    ':type': 'sheet',
};

/** The one sheet of an uploaded sitemap document. */
interface WrittenSheet {
    data: Array<Record<string, unknown>>;
    ':colWidths': unknown[];
}

describe("DaLiveContentCopy.copyContentFromSource — the storefront's own sitemap", () => {
    let h: CopyHarness;

    const writtenUrls = (): string[] =>
        h.apiClient.fetchWithRetry.mock.calls.map((c) => c[0] as string);

    async function writtenSitemap(): Promise<WrittenSheet> {
        const index = writtenUrls().indexOf(`${DEST}/sitemap.json`);
        const text = await uploadedTextOf(h.apiClient.fetchWithRetry, index);
        return (JSON.parse(text) as { data: WrittenSheet }).data;
    }

    beforeEach(() => {
        jest.clearAllMocks();
        h = createCopyHarness();
        // The source serves its home page, /about and (as a sheet) /sitemap; /fr/ answers 404.
        routeFetch([
            {
                when: (u, i) => i?.method === 'HEAD' && u === `${LIVE}/sitemap.json`,
                respond: mockResponse(200, undefined, 'application/json'),
            },
            { when: (_u, i) => i?.method === 'HEAD', respond: mockResponse(404) },
            {
                when: (u) => u === `${LIVE}/sitemap.json`,
                respond: mockResponse(200, SOURCE_SITEMAP, 'application/json'),
            },
            {
                when: (u) => [`${LIVE}/about.plain.html`, `${LIVE}/index.plain.html`].includes(u),
                respond: mockResponse(200, '<p/>', 'text/html'),
            },
        ]);
    });

    it('lists only the pages the copy wrote, the home page read as /', async () => {
        h.discoveryOps.getContentPathsFromDaLive.mockResolvedValue([
            '/sitemap',
            '/index',
            '/about',
            '/fr/',
        ]);

        await h.copy.copyContentFromSource(SOURCE, 'dest-org', 'dest-site');

        expect((await writtenSitemap()).data.map((r) => r.path)).toStrictEqual(['/', '/about']);
    });

    it('points every address in the sheet at the new storefront, not the source', async () => {
        h.discoveryOps.getContentPathsFromDaLive.mockResolvedValue([
            '/sitemap',
            '/index',
            '/about',
        ]);

        await h.copy.copyContentFromSource(SOURCE, 'dest-org', 'dest-site');

        expect((await writtenSitemap()).data).toStrictEqual([
            {
                path: '/',
                lastModified: 1,
                title: 'Home',
                image: `${DEST_LIVE}/media_abc.png?width=1200`,
            },
            {
                path: '/about',
                lastModified: 2,
                title: 'About',
                image: `${DEST_LIVE}/default-meta-image.png`,
            },
        ]);
    });

    it('moves an address on another Edge Delivery site to the new storefront too', async () => {
        // The template's /customer/sidebar-fragment row, measured 2026-12-07: its image is
        // on a second template site, which a swap of the source's address alone missed.
        const other = 'https://main--boilerplate-b2b-accs--adobe-commerce.aem.live';
        routeFetch([
            {
                when: (u, i) => i?.method === 'HEAD' && u === `${LIVE}/sitemap.json`,
                respond: mockResponse(200, undefined, 'application/json'),
            },
            { when: (_u, i) => i?.method === 'HEAD', respond: mockResponse(404) },
            {
                when: (u) => u === `${LIVE}/sitemap.json`,
                respond: mockResponse(
                    200,
                    {
                        ...SOURCE_SITEMAP,
                        data: [{ path: '/about', title: 'About', image: `${other}/media_x.png?w=1` }],
                    },
                    'application/json',
                ),
            },
            {
                when: (u) => u === `${LIVE}/about.plain.html`,
                respond: mockResponse(200, '<p/>', 'text/html'),
            },
        ]);
        h.discoveryOps.getContentPathsFromDaLive.mockResolvedValue(['/sitemap', '/about']);

        await h.copy.copyContentFromSource(SOURCE, 'dest-org', 'dest-site');

        expect((await writtenSitemap()).data).toStrictEqual([
            { path: '/about', title: 'About', image: `${DEST_LIVE}/media_x.png?w=1` },
        ]);
    });

    it('lists a folder page at its slash address and leaves out a page the publish skips', async () => {
        // Measured 2026-12-07: `/docs/library/blocks/metadata` was copied but is never
        // published (a page named `metadata` is skipped), so its row answered 404.
        const paths = ['/sales/order/view/index', '/docs/library/blocks/metadata', '/experiments/a'];
        routeFetch([
            {
                when: (u, i) => i?.method === 'HEAD' && u === `${LIVE}/sitemap.json`,
                respond: mockResponse(200, undefined, 'application/json'),
            },
            { when: (_u, i) => i?.method === 'HEAD', respond: mockResponse(404) },
            {
                when: (u) => u === `${LIVE}/sitemap.json`,
                respond: mockResponse(
                    200,
                    {
                        ...SOURCE_SITEMAP,
                        data: ['/sales/order/view/', '/docs/library/blocks/metadata', '/experiments/a'].map(
                            (path) => ({ path, title: 'x' }),
                        ),
                    },
                    'application/json',
                ),
            },
            { when: (u) => u.endsWith('.plain.html'), respond: mockResponse(200, '<p/>', 'text/html') },
        ]);
        h.discoveryOps.getContentPathsFromDaLive.mockResolvedValue(['/sitemap', ...paths]);

        await h.copy.copyContentFromSource(SOURCE, 'dest-org', 'dest-site');

        expect((await writtenSitemap()).data.map((r) => r.path)).toStrictEqual(['/sales/order/view/']);
    });

    it('writes the sheet once, after the pages, and lists it for publishing', async () => {
        h.discoveryOps.getContentPathsFromDaLive.mockResolvedValue(['/sitemap', '/about']);

        const result = await h.copy.copyContentFromSource(SOURCE, 'dest-org', 'dest-site');

        expect(writtenUrls()).toStrictEqual([`${DEST}/about.html`, `${DEST}/sitemap.json`]);
        expect(result.sheetPaths).toStrictEqual(['/sitemap.json']);
        expect(result.copiedFiles).toStrictEqual(['/about', '/sitemap']);
        expect(result.totalFiles).toBe(2);
    });

    it('writes no sitemap for a source that has none', async () => {
        h.discoveryOps.getContentPathsFromDaLive.mockResolvedValue(['/about']);

        const result = await h.copy.copyContentFromSource(SOURCE, 'dest-org', 'dest-site');

        expect(writtenUrls()).toStrictEqual([`${DEST}/about.html`]);
        expect(result.sheetPaths).toStrictEqual([]);
    });

    it('keeps the columns when no listed page was copied, so the sheet stays a sitemap', async () => {
        h.discoveryOps.getContentPathsFromDaLive.mockResolvedValue(['/sitemap', '/fr/']);

        await h.copy.copyContentFromSource(SOURCE, 'dest-org', 'dest-site');

        const sheet = await writtenSitemap();
        expect(sheet.data).toStrictEqual([]);
        expect(sheet[':colWidths']).toHaveLength(4);
    });

    it('skips a listed sitemap the source does not serve, and the copy succeeds', async () => {
        const unserved = { ...SOURCE, site: 'unserved-site' };
        h.discoveryOps.getContentPathsFromDaLive.mockResolvedValue(['/sitemap']);

        const result = await h.copy.copyContentFromSource(unserved, 'dest-org', 'dest-site');

        expect(result.success).toBe(true);
        expect(writtenUrls()).toStrictEqual([]);
        expect(result.sheetPaths).toStrictEqual([]);
        expect(result.totalFiles).toBe(0);
    });

    it("never copies the source's sheet as it is when a page links to /sitemap", async () => {
        routeFetch([
            {
                when: (u, i) => i?.method === 'HEAD' && u === `${LIVE}/sitemap.json`,
                respond: mockResponse(200, undefined, 'application/json'),
            },
            { when: (_u, i) => i?.method === 'HEAD', respond: mockResponse(404) },
            {
                when: (u) => u === `${LIVE}/sitemap.json`,
                respond: mockResponse(200, SOURCE_SITEMAP, 'application/json'),
            },
            {
                when: (u) => u === `${LIVE}/about.plain.html`,
                respond: mockResponse(200, '<p><a href="/sitemap">Sitemap</a></p>', 'text/html'),
            },
        ]);
        h.discoveryOps.getContentPathsFromDaLive.mockResolvedValue(['/sitemap', '/about']);

        const result = await h.copy.copyContentFromSource(SOURCE, 'dest-org', 'dest-site');

        expect(writtenUrls()).toStrictEqual([`${DEST}/about.html`, `${DEST}/sitemap.json`]);
        expect(result.sheetPaths).toStrictEqual(['/sitemap.json']);
        expect((await writtenSitemap()).data.map((r) => r.path)).toStrictEqual(['/about']);
    });

    it('copies an authored /sitemap page as a page', async () => {
        const pageSource = { ...SOURCE, site: 'page-site' };
        const pageLive = 'https://main--page-site--src-org.aem.live';
        routeFetch([
            { when: (_u, i) => i?.method === 'HEAD', respond: mockResponse(404) },
            {
                when: (u) => u === `${pageLive}/sitemap.plain.html`,
                respond: mockResponse(200, '<p>All our pages</p>', 'text/html'),
            },
        ]);
        h.discoveryOps.getContentPathsFromDaLive.mockResolvedValue(['/sitemap']);

        const result = await h.copy.copyContentFromSource(pageSource, 'dest-org', 'dest-site');

        expect(writtenUrls()).toStrictEqual([`${DEST}/sitemap.html`]);
        expect(result.copiedFiles).toStrictEqual(['/sitemap']);
        expect(result.sheetPaths).toStrictEqual([]);
    });

    it('fails the copy when the sitemap could not be written', async () => {
        h.discoveryOps.getContentPathsFromDaLive.mockResolvedValue(['/sitemap', '/about']);
        h.apiClient.fetchWithRetry.mockImplementation(async (url: string) =>
            mockResponse(url.endsWith('/sitemap.json') ? 500 : 200)
        );

        const result = await h.copy.copyContentFromSource(SOURCE, 'dest-org', 'dest-site');

        expect(result.success).toBe(false);
        expect(result.failedFiles).toStrictEqual([{ path: '/sitemap', error: 'Copy failed' }]);
    });
});
