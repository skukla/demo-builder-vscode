/**
 * read_page_history — a page's saved versions in DA.live: when, and by whom.
 *
 * Exists to answer "when did this change enter the page, and who saved it"
 * (EDS-126), which no other tool could. The version shape below was read live
 * on 2026-12-08 from DA.live's versionlist for two real sites, not composed.
 */

import {
    DaLiveOpsDouble,
    register,
    setupContentAuthoring,
} from './contentAuthoringTools.testUtils';

let daOps: DaLiveOpsDouble;

beforeEach(() => {
    jest.clearAllMocks();
    ({ daOps } = setupContentAuthoring());
});

/** One entry as DA.live's versionlist answers it. */
const entry = (timestamp: number, email = 'author@example.com') => ({
    users: [{ email }],
    timestamp,
    path: 'bodea/index.html',
});

describe('read_page_history', () => {
    it("reads the page's .html source path from DA.live's version list", async () => {
        await register().call('read_page_history', { path: '/' });
        expect(daOps.readVersionList).toHaveBeenCalledWith('skukla', 'bodea', 'index.html');
    });

    it('answers newest first, each save as a date and who made it', async () => {
        daOps.readVersionList.mockResolvedValueOnce({
            status: 200,
            versions: [
                entry(Date.UTC(2026, 11, 3, 18, 51)),
                entry(Date.UTC(2026, 11, 7, 21, 49), 'sc@example.com'),
            ],
        });

        const res = await register().call('read_page_history', { path: '/' });

        expect(res).toEqual({
            path: '/',
            sourcePath: 'index.html',
            total: 2,
            versions: [
                { savedAt: '2026-12-07T21:49:00.000Z', by: ['sc@example.com'] },
                { savedAt: '2026-12-03T18:51:00.000Z', by: ['author@example.com'] },
            ],
        });
    });

    it("reads a demo package's source site, and names it in the answer", async () => {
        daOps.readVersionList.mockResolvedValueOnce({ status: 200, versions: [entry(1)] });

        const res = await register().call('read_page_history', { path: '/', demoPackage: 'bodea' });

        expect(daOps.readVersionList).toHaveBeenCalledWith('skukla', 'bodea-source', 'index.html');
        expect(res).toMatchObject({ site: 'skukla/bodea-source', path: '/', total: 1 });
    });

    it("names the package's source site when it has no saves", async () => {
        daOps.readVersionList.mockResolvedValueOnce({ status: 404, versions: null });
        const res = await register().call('read_page_history', { path: '/x', demoPackage: 'bodea' });
        expect(res).toMatchObject({ site: 'skukla/bodea-source', path: '/x' });
    });

    it('returns at most 50 saves and says how many there are', async () => {
        daOps.readVersionList.mockResolvedValueOnce({
            status: 200,
            versions: Array.from({ length: 70 }, (_, i) => entry(i)),
        });
        const res = (await register().call('read_page_history', { path: '/' })) as {
            total: number;
            versions: unknown[];
        };
        expect(res.total).toBe(70);
        expect(res.versions).toHaveLength(50);
    });

    it('says a page with no saves has none, rather than failing', async () => {
        daOps.readVersionList.mockResolvedValueOnce({ status: 404, versions: null });
        expect(await register().call('read_page_history', { path: '/nope' })).toMatchObject({
            error: 'No saved versions found for /nope. The page was never saved, or does not exist.',
        });
    });

    it('says DA.live refused, and carries the status beside the sentence', async () => {
        daOps.readVersionList.mockResolvedValueOnce({ status: 403, versions: null });
        expect(await register().call('read_page_history', { path: '/' })).toEqual({
            error: "DA.live refused to list the page's versions.",
            status: 403,
            path: '/',
        });
    });

    it('says DA.live did not answer when the read throws', async () => {
        daOps.readVersionList.mockRejectedValueOnce(new Error('unexpected end of input'));
        expect(await register().call('read_page_history', { path: '/' })).toEqual({
            error: "DA.live didn't answer with the page's versions.",
            path: '/',
        });
    });
});
