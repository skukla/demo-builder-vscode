/**
 * The block library publishes PAGE BY PAGE, because the bulk API will not take it.
 *
 * MEASURED against a live site (skukla/team-bodea-demo, 2026-08-18), not reasoned:
 *
 *   bulk, relative paths   ~78 paths, job reports success, 0 previewed
 *   bulk, ABSOLUTE paths   ~78 paths, job reports success, 0 previewed
 *   single page, `/.da/library/blocks/text`    404 -> 200
 *   single page, `.da/library/blocks/cards`    404 -> 200  (endpoint adds the slash itself)
 *
 * The leading slash was the first hypothesis and the spike killed it: the bulk
 * endpoint accepts these paths, creates a job, polls clean — `data.resources`
 * comes back with nothing failed, because it comes back with nothing at all — and
 * publishes none of them. Whatever the reason (`.`-prefixed paths look hidden to
 * the job), no amount of fixing the paths reaches it.
 *
 * The single-page endpoint publishes them fine, twice out of twice. So the
 * library uses that one. Paths are still normalised to absolute, because the
 * producer's shape should be right whichever endpoint consumes it.
 */


import {
    publishLibraryPaths,
    publishSheetPaths,
    verifyLibraryPreviewed,
} from '@/features/eds/handlers/blockLibraryPublish';
import type { HelixService } from '@/features/eds/services/helix/helixService';
import type { Logger } from '@/types/logger';
import { createMockLogger } from '../../../helpers/loggerFake';

const logger = createMockLogger() as unknown as Logger;

function makeHelix() {
    return {
        previewAllContent: jest.fn().mockResolvedValue(undefined),
        publishAllContent: jest.fn().mockResolvedValue(undefined),
        previewAndPublishPage: jest.fn().mockResolvedValue(undefined),
    } as unknown as HelixService & {
        previewAllContent: jest.Mock;
        publishAllContent: jest.Mock;
        previewAndPublishPage: jest.Mock;
    };
}

/** Make one path fail on every attempt, retry included; every other path publishes. */
function failAlways(helix: ReturnType<typeof makeHelix>, failing: string, reason: string) {
    helix.previewAndPublishPage.mockImplementation((_owner: string, _repo: string, path: string) =>
        path === failing ? Promise.reject(new Error(reason)) : Promise.resolve(undefined),
    );
}

beforeEach(() => jest.clearAllMocks());

describe('publishLibraryPaths', () => {
    it('publishes each path individually — the bulk endpoint drops these', async () => {
        const helix = makeHelix();

        await publishLibraryPaths(
            helix, 'owner', 'repo',
            ['/.da/library/blocks.json', '/.da/library/blocks/text'],
            logger,
        );

        expect(helix.previewAndPublishPage).toHaveBeenCalledWith(
            'owner', 'repo', '/.da/library/blocks.json',
        );
        expect(helix.previewAndPublishPage).toHaveBeenCalledWith(
            'owner', 'repo', '/.da/library/blocks/text',
        );
        expect(helix.previewAllContent).not.toHaveBeenCalled();
    });

    it('adds the leading slash a relative path is missing', async () => {
        const helix = makeHelix();

        await publishLibraryPaths(helix, 'owner', 'repo', ['.da/library/blocks/text'], logger);

        expect(helix.previewAndPublishPage).toHaveBeenCalledWith(
            'owner', 'repo', '/.da/library/blocks/text',
        );
    });

    /**
     * Pages go out in batches of five because the admin API is rate-sensitive —
     * so a run longer than one batch must still publish each path EXACTLY once.
     * Dropping the slice republishes the whole list per batch, which reads as a
     * clean run and quietly doubles the call volume the batching exists to cap.
     */
    it('publishes each path once across several batches, not once per batch', async () => {
        const helix = makeHelix();
        const paths = Array.from({ length: 7 }, (_, i) => `/.da/library/blocks/b${i}`);

        const result = await publishLibraryPaths(helix, 'owner', 'repo', paths, logger);

        expect(helix.previewAndPublishPage).toHaveBeenCalledTimes(7);
        expect(result).toStrictEqual({ published: 7, failed: 0 });
    });

    it('one failing page does not abandon the rest', async () => {
        // A single missing doc page must not cost the other 77 blocks their
        // preview — the palette degrades block by block.
        const helix = makeHelix();
        failAlways(helix, '/a', '404');

        const result = await publishLibraryPaths(
            helix, 'owner', 'repo', ['/a', '/b', '/c'], logger,
        );

        // /a twice (its one retry), /b and /c once each.
        expect(helix.previewAndPublishPage).toHaveBeenCalledTimes(4);
        expect(result).toStrictEqual({ published: 2, failed: 1 });
    });

    it('reports what it dropped rather than logging a bare success', async () => {
        const helix = makeHelix();
        helix.previewAndPublishPage.mockRejectedValue(new Error('403'));

        await publishLibraryPaths(helix, 'owner', 'repo', ['/a'], logger);

        expect(logger.warn).toHaveBeenCalledWith(expect.stringContaining('1'));
    });

    /**
     * A run where most of the library fails (a site with no doc pages yet) must
     * count every failure, not only the handful the warning names, and still
     * give each page its one retry whichever batch it went out in.
     */
    it('counts and retries every failure when more pages fail than one batch holds', async () => {
        const helix = makeHelix();
        helix.previewAndPublishPage.mockRejectedValue(new Error('404'));
        const paths = Array.from({ length: 7 }, (_, i) => `/.da/library/blocks/b${i}`);

        const result = await publishLibraryPaths(helix, 'owner', 'repo', paths, logger);

        expect(helix.previewAndPublishPage).toHaveBeenCalledTimes(14);
        expect(result).toStrictEqual({ published: 0, failed: 7 });
        expect(logger.warn).toHaveBeenCalledTimes(1);
    });

    it('does not call the admin API at all for an empty list', async () => {
        const helix = makeHelix();

        const result = await publishLibraryPaths(helix, 'owner', 'repo', [], logger);

        expect(helix.previewAndPublishPage).not.toHaveBeenCalled();
        // Zero of zero, not an empty object: the caller reports these counts.
        expect(result).toStrictEqual({ published: 0, failed: 0 });
        // And it returns before it says anything. A project with no block
        // library should leave no trace of a publish in the log at all.
        expect(logger.debug).not.toHaveBeenCalled();
    });

    // A clean run says nothing. The failure warning is the signal, and a warning
    // on every run is the same as no warning at all.
    it('warns about nothing when every path published', async () => {
        const helix = makeHelix();

        await publishLibraryPaths(helix, 'owner', 'repo', ['/a', '/b'], logger);

        expect(logger.warn).not.toHaveBeenCalled();
    });
});

describe('publishSheetPaths', () => {
    // Copied sheets take the same single-page route: the whole-site publish
    // lists .html documents only, so a sheet is published by its .json path.
    it('previews and publishes each sheet at its .json path, one at a time', async () => {
        const helix = makeHelix();

        const result = await publishSheetPaths(
            helix, 'owner', 'repo', ['/metadata.json', '/placeholders/cart.json'], logger,
        );

        expect(helix.previewAndPublishPage.mock.calls).toStrictEqual([
            ['owner', 'repo', '/metadata.json'],
            ['owner', 'repo', '/placeholders/cart.json'],
        ]);
        expect(helix.previewAllContent).not.toHaveBeenCalled();
        expect(result).toStrictEqual({ published: 2, failed: 0 });
    });

    it('counts a sheet that failed without abandoning the rest', async () => {
        const helix = makeHelix();
        failAlways(helix, '/metadata.json', '404');

        const result = await publishSheetPaths(
            helix, 'owner', 'repo', ['/metadata.json', '/redirects.json'], logger,
        );

        expect(result).toStrictEqual({ published: 1, failed: 1 });
    });

    /**
     * One sheet in 15 failed a reset's publish with a bare "400 Bad Request" and
     * was fine on the site afterwards (release row 3.17, 2026-10-17). A one-off
     * refusal is cleared by asking again, and the first answer's reason is logged
     * either way, so the next one can be explained rather than guessed at.
     */
    it('retries a failed sheet once, and counts it published when the retry works', async () => {
        const helix = makeHelix();
        helix.previewAndPublishPage
            .mockRejectedValueOnce(new Error('Failed to preview page: 400 Bad Request (busy)'))
            .mockResolvedValue(undefined);

        const result = await publishSheetPaths(
            helix, 'owner', 'repo', ['/placeholders/checkout.json'], logger,
        );

        expect(helix.previewAndPublishPage.mock.calls).toStrictEqual([
            ['owner', 'repo', '/placeholders/checkout.json'],
            ['owner', 'repo', '/placeholders/checkout.json'],
        ]);
        expect(result).toStrictEqual({ published: 1, failed: 0 });
        // A recovered page is not a failure: no warning, one info line for the record.
        expect(logger.warn).not.toHaveBeenCalled();
        expect(logger.info).toHaveBeenCalledTimes(1);
    });

    it('retries only once, and names the reason when the retry fails too', async () => {
        const helix = makeHelix();
        failAlways(helix, '/placeholders/checkout.json', '400 Bad Request (bad sheet)');

        const result = await publishSheetPaths(
            helix, 'owner', 'repo', ['/placeholders/checkout.json'], logger,
        );

        expect(helix.previewAndPublishPage).toHaveBeenCalledTimes(2);
        expect(result).toStrictEqual({ published: 0, failed: 1 });
        expect(logger.warn).toHaveBeenCalledTimes(1);
        expect(logger.info).not.toHaveBeenCalled();
    });
});

/**
 * A publish that reports success is not evidence the library works.
 *
 * That is how this shipped: the bulk job accepted paths that matched nothing,
 * returned success, and the only log line said the library was published. The
 * palette said otherwise, and nothing in between ever looked.
 *
 * One HEAD against the preview CDN is the whole check — the same host DA.live's
 * Insert-block modal resolves before it renders a block.
 */
describe('verifyLibraryPreviewed', () => {
    const fetchMock = jest.fn();
    const originalFetch = global.fetch;

    beforeAll(() => {
        global.fetch = fetchMock as unknown as typeof fetch;
    });
    afterAll(() => {
        global.fetch = originalFetch;
    });
    beforeEach(() => fetchMock.mockReset());

    it('asks the preview CDN for the sheet the palette actually reads', async () => {
        fetchMock.mockResolvedValue({ ok: true, status: 200 });

        await verifyLibraryPreviewed('skukla', 'team-bodea-demo', logger);

        expect(fetchMock).toHaveBeenCalledWith(
            'https://main--team-bodea-demo--skukla.aem.page/.da/library/blocks.json',
            expect.objectContaining({ method: 'HEAD' }),
        );
    });

    it('returns true when the library is previewed', async () => {
        fetchMock.mockResolvedValue({ ok: true, status: 200 });

        await expect(verifyLibraryPreviewed('o', 'r', logger)).resolves.toBe(true);
        expect(logger.warn).not.toHaveBeenCalled();
    });

    it('warns in words an author can act on when it is not', async () => {
        fetchMock.mockResolvedValue({ ok: false, status: 404 });

        await expect(verifyLibraryPreviewed('o', 'r', logger)).resolves.toBe(false);
        expect(logger.warn).toHaveBeenCalledWith(expect.stringContaining('not previewed'));
    });

    /**
     * When the CDN says the sheet is missing, Helix knows WHY — and the reason
     * belongs in the log the user pastes rather than in a session nobody kept.
     * The status call is the whole point of handing this a helix service.
     */
    it('asks Helix why, for the same path the CDN could not serve', async () => {
        fetchMock.mockResolvedValue({ ok: false, status: 404 });
        const getResourceStatus = jest.fn().mockResolvedValue({
            httpStatus: 404,
            previewStatus: 404,
            liveStatus: 404,
            error: 'not found',
        });

        await verifyLibraryPreviewed('o', 'r', logger, {
            previewAndPublishPage: jest.fn(),
            getResourceStatus,
        });

        expect(getResourceStatus).toHaveBeenCalledWith('o', 'r', '/.da/library/blocks.json');
    });

    it('does not ask Helix anything when the sheet IS previewed', async () => {
        fetchMock.mockResolvedValue({ ok: true, status: 200 });
        const getResourceStatus = jest.fn();

        await verifyLibraryPreviewed('o', 'r', logger, {
            previewAndPublishPage: jest.fn(),
            getResourceStatus,
        });

        expect(getResourceStatus).not.toHaveBeenCalled();
    });

    /**
     * A headless caller hands in no helix service at all. Skipping the admin
     * lookup must be a skip — not an exception that lands in the outer catch and
     * reports the check itself as broken.
     */
    it('skips the admin lookup, quietly, when no helix service was handed in', async () => {
        fetchMock.mockResolvedValue({ ok: false, status: 404 });

        await expect(verifyLibraryPreviewed('o', 'r', logger)).resolves.toBe(false);
        // Exactly one warning: "not previewed". A second one means the skip threw.
        expect(logger.warn).toHaveBeenCalledTimes(1);
    });

    it('reports unverified rather than throwing when the CDN is unreachable', async () => {
        // A network blip must not fail a creation whose library may be fine.
        fetchMock.mockRejectedValue(new Error('ENOTFOUND'));

        await expect(verifyLibraryPreviewed('o', 'r', logger)).resolves.toBe(false);
    });
});
