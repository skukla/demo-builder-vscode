/**
 * tearDownStorefront — the four steps that take an EDS storefront off the
 * internet, shared by the delete-project button and the agent's cleanup (AI-9).
 *
 * What these pin is the ORDER and the honesty of the answer: the CDN unpublish
 * goes before the source deletion, because aem.live keeps serving what was
 * published after the source is gone — and when there is no repo to unpublish
 * against, the result says the site is still published rather than reporting a
 * clean teardown.
 */

import type { UnpublishPagesResult } from '@/features/eds/services/helix/helixPageDeletion';
import { OPERATION_STAGES } from '@/core/utils/operationStages';
import { DaLiveAuthError } from '@/features/eds/services/types';
import { plain } from '@/core/utils/plainText';
import {
    STOPPED_NOT_SIGNED_IN,
    STOPPED_SIGN_IN_REFUSED,
    STOPPED_STILL_LIVE,
    tearDownStorefront,
    teardownSteps,
    type TeardownHelix,
} from '@/features/eds/services/storefront/storefrontTeardown';
import { createMockLogger } from '../../../../helpers/loggerFake';

const removeSitePermissions = jest.fn().mockResolvedValue({ success: true });
const deleteSiteConfig = jest.fn().mockResolvedValue({ success: true });

jest.mock('@/features/eds/services/daLive/daLiveConfigService', () => ({
    DaLiveConfigService: jest.fn().mockImplementation(() => ({
        removeSitePermissions,
        deleteSiteConfig,
    })),
}));

const DA_LIVE_SESSION = { getAccessToken: async (): Promise<string | null> => 'token' };

/** An unpublish where every path went from live and preview (the shape `unpublishPages` returns). */
function unpublishedAll(n: number): UnpublishPagesResult {
    return { success: n > 0, count: n, total: n, liveFailed: 0, previewFailed: 0 };
}

/**
 * What Helix says the site has published, by the pattern asked for. `/products/*` holds
 * two pages made through the overlay and the authored one DA.live also lists (EDS-26);
 * `/*` is the whole site (EDS-33) and holds those plus the authored pages.
 */
const PUBLISHED: Record<string, string[]> = {
    '/products/*': ['/products/drum/dc-100', '/products/sign/es-2', '/products/shirt'],
    '/*': ['/index', '/products/shirt', '/products/drum/dc-100', '/products/sign/es-2'],
};

type HelixFake = { [K in keyof TeardownHelix]: jest.Mock<ReturnType<TeardownHelix[K]>, Parameters<TeardownHelix[K]>> };

function helixFake(overrides: Partial<HelixFake> = {}): HelixFake {
    return {
        listAllPages: jest.fn<Promise<string[]>, [string, string, string?]>().mockResolvedValue(['/index', '/products/shirt']),
        unpublishPages: jest
            .fn<Promise<UnpublishPagesResult>, [string, string, string, string[]]>()
            .mockImplementation(async (_o, _s, _b, paths) => unpublishedAll(paths.length)),
        deleteAdminApiKey: jest
            .fn<Promise<{ success: boolean; error?: string }>, [string, string]>()
            .mockResolvedValue({ success: true }),
        listPublishedPaths: jest
            .fn<Promise<string[]>, [string, string, string, string]>()
            .mockImplementation(async (_o, _s, _b, pattern) => PUBLISHED[pattern] ?? []),
        ...overrides,
    };
}

function contentFake(overrides: Record<string, unknown> = {}) {
    return {
        deleteAllSiteContent: jest.fn().mockResolvedValue({
            success: true,
            deletedCount: 7,
            deletedPaths: [],
        }),
        ...overrides,
    };
}

/** What the live host answers for each URL checked after the unpublish; 404 = gone. */
function liveCheck(answers: Record<string, number> = {}, otherwise = 404) {
    return jest.fn<Promise<number>, [string]>().mockImplementation(async (url) => answers[url] ?? otherwise);
}

const LIVE_HOST = 'https://main--storefront--acme.aem.live';

function depsWith(helix = helixFake(), content = contentFake(), onStep?: (s: string) => void) {
    return {
        deps: {
            checkLive: liveCheck(),
            daLiveSession: DA_LIVE_SESSION,
            logger: createMockLogger(),
            initKeyStore: jest.fn().mockResolvedValue(undefined),
            makeHelix: () => helix,
            makeContentOps: () => content,
            otherProjectsOnRepo: jest.fn().mockResolvedValue([] as string[]),
            unregisterPublishKey: jest
                .fn<Promise<{ removed: boolean; reason?: string }>, [unknown, { owner: string; repo: string }, unknown]>()
                .mockResolvedValue({ removed: true }),
            onStep,
        },
        helix,
        content,
    };
}

const SITE = { daLiveOrg: 'acme', daLiveSite: 'shop', githubRepo: 'acme/storefront' };

beforeEach(() => {
    jest.clearAllMocks();
    removeSitePermissions.mockResolvedValue({ success: true });
    deleteSiteConfig.mockResolvedValue({ success: true });
});

describe('with a repo to unpublish against', () => {
    it('takes the pages off the CDN BEFORE deleting the source', async () => {
        const { deps, helix, content } = depsWith();

        const result = await tearDownStorefront(SITE, deps);

        expect(helix.unpublishPages).toHaveBeenCalledWith(
            'acme',
            'storefront',
            'main',
            ['/index', '/products/shirt'],
        );
        expect(helix.unpublishPages.mock.invocationCallOrder[0]).toBeLessThan(
            content.deleteAllSiteContent.mock.invocationCallOrder[0],
        );
        expect(result).toEqual({
            unpublishedPages: 2,
            stillPublished: false,
            publishState: 'down',
            publishSummary: expect.stringContaining('main--storefront--acme.aem.live'),
            contentDeleted: true,
            deletedCount: 7,
            error: undefined,
            productPages: expect.objectContaining({ status: 'removed', found: 2 }),
        });
    });

    it('clears the site permissions and config last', async () => {
        const { deps, content } = depsWith();

        await tearDownStorefront(SITE, deps);

        expect(removeSitePermissions).toHaveBeenCalledWith('acme', 'shop');
        expect(deleteSiteConfig).toHaveBeenCalledWith('acme', 'shop');
        expect(content.deleteAllSiteContent.mock.invocationCallOrder[0]).toBeLessThan(
            removeSitePermissions.mock.invocationCallOrder[0],
        );
    });

    // EDS-65: Helix refused every unpublish of scratch-1022 and DA.live accepted the
    // same token, so the content went and the pages stayed with nothing behind them.
    // Pages still live stop the teardown before anything a second try needs is gone.
    it('stops before deleting anything else when pages are still live, and says why', async () => {
        const helix = helixFake({
            unpublishPages: jest.fn().mockResolvedValue({
                success: false,
                count: 0,
                total: 2,
                liveFailed: 2,
                previewFailed: 0,
            }),
        });
        const { deps, content } = depsWith(helix);

        const result = await tearDownStorefront(SITE, deps);

        expect(content.deleteAllSiteContent).not.toHaveBeenCalled();
        expect(helix.deleteAdminApiKey).not.toHaveBeenCalled();
        expect(removeSitePermissions).not.toHaveBeenCalled();
        expect(deleteSiteConfig).not.toHaveBeenCalled();
        expect(result).toMatchObject({
            stillPublished: true,
            publishState: 'still-live',
            contentDeleted: false,
            stopped: STOPPED_STILL_LIVE,
            error: STOPPED_STILL_LIVE,
        });
    });

    // 2026-10-28: a forced Adobe sign-in cancelled the DA.live token mid-delete. The
    // product-page step said "30 of 49 removed" and the delete carried on; a second run had
    // its listing refused with 403, read it as "could not tell", and deleted the content.
    describe('when AEM refuses the sign-in', () => {
        const refused = () => new DaLiveAuthError(plain('Helix refused to list the published pages (HTTP 403)'));

        function expectStoppedBeforeTheSource(
            result: Awaited<ReturnType<typeof tearDownStorefront>>,
            content: ReturnType<typeof contentFake>,
            helix: HelixFake,
        ) {
            expect(content.deleteAllSiteContent).not.toHaveBeenCalled();
            expect(helix.deleteAdminApiKey).not.toHaveBeenCalled();
            expect(removeSitePermissions).not.toHaveBeenCalled();
            expect(deleteSiteConfig).not.toHaveBeenCalled();
            expect(result).toMatchObject({
                contentDeleted: false,
                stopped: STOPPED_SIGN_IN_REFUSED,
                error: STOPPED_SIGN_IN_REFUSED,
            });
        }

        it('stops on a refused listing, and calls it a refused sign-in, not "could not tell"', async () => {
            const helix = helixFake({ listPublishedPaths: jest.fn().mockRejectedValue(refused()) });
            const { deps, content } = depsWith(helix);

            const result = await tearDownStorefront(SITE, deps);

            expect(result).toMatchObject({ publishState: 'sign-in-refused', stillPublished: true });
            expect(result.publishSummary).toContain('AEM refused the DA.live sign-in');
            expectStoppedBeforeTheSource(result, content, helix);
        });

        it('stops the second run too: content already gone, listing refused, home page 404', async () => {
            const helix = helixFake({
                listAllPages: jest.fn().mockResolvedValue([]),
                listPublishedPaths: jest.fn().mockRejectedValue(refused()),
            });
            const { deps, content } = depsWith(helix);

            const result = await tearDownStorefront(SITE, deps);

            expect(result.publishState).toBe('sign-in-refused');
            expectStoppedBeforeTheSource(result, content, helix);
        });

        it('stops when the product pages could not all be removed (every failed removal is a 401/403)', async () => {
            const helix = helixFake();
            helix.unpublishPages
                .mockResolvedValueOnce({ success: true, count: 2, total: 2, liveFailed: 0, previewFailed: 0 })
                .mockResolvedValueOnce({ success: true, count: 1, total: 2, liveFailed: 1, previewFailed: 1 });
            const { deps, content } = depsWith(helix);

            const result = await tearDownStorefront(SITE, deps);

            expect(result.publishState).toBe('down');
            expect(result.productPages).toMatchObject({ status: 'incomplete', signInRefused: true });
            expectStoppedBeforeTheSource(result, content, helix);
        });
    });

    // Could not tell is not "still live": it is also the answer for a site whose content
    // is already gone, and stopping there would leave the delete impossible to finish.
    it('carries on when it could not tell whether the site is down', async () => {
        const { deps, content } = depsWith();
        // Nothing answered the check at all: no 200, and no 404 either.
        deps.checkLive = liveCheck({}, 0);

        const result = await tearDownStorefront(SITE, deps);

        expect(result.publishState).toBe('unknown');
        expect(result.stopped).toBeUndefined();
        expect(content.deleteAllSiteContent).toHaveBeenCalled();
    });

    // Each a step from the stage table, so the progress modal shows it with its
    // expectation (progress vocabulary slice 2, owner 2026-10-16).
    it('narrates each step for a caller that is showing progress', async () => {
        const steps: string[] = [];
        const { deps } = depsWith(helixFake(), contentFake(), (step) => steps.push(step));

        await tearDownStorefront(SITE, deps);

        expect(steps).toEqual([
            OPERATION_STAGES.takingPagesOffSite.label,
            OPERATION_STAGES.removingProductPages.label,
            OPERATION_STAGES.clearingDaLiveContent.label,
            OPERATION_STAGES.clearingSiteSettings.label,
        ]);
    });

    // A caller numbers the steps ("2 of 6") from this list before any runs.
    it('lists the steps it will narrate, in order, before it runs', async () => {
        const steps: string[] = [];
        const { deps } = depsWith(helixFake(), contentFake(), (step) => steps.push(step));

        const listed = teardownSteps(SITE);
        await tearDownStorefront(SITE, deps);

        expect(listed).toStrictEqual(steps);
    });

    // A count belongs on the line under the step, never in its name.
    it('says how many DA.live documents are gone so far, under the step', async () => {
        const content = contentFake({
            deleteAllSiteContent: jest.fn(async (_org: string, _site: string, onProgress?: (info: { deleted: number; current: string }) => void) => {
                onProgress?.({ deleted: 1, current: '/index.html' });
                onProgress?.({ deleted: 2, current: '/about.html' });
                return { success: true, deletedCount: 2, deletedPaths: [] };
            }),
        });
        const { deps } = depsWith(helixFake(), content);
        const details: Array<[string, string]> = [];

        await tearDownStorefront(SITE, { ...deps, onStepDetail: (step, detail) => details.push([step, detail]) });

        expect(details).toContainEqual([OPERATION_STAGES.clearingDaLiveContent.label, '1 file deleted']);
        expect(details).toContainEqual([OPERATION_STAGES.clearingDaLiveContent.label, '2 files deleted']);
    });

    // The delete's own words under it: the table's line for this step is the
    // republish's ("the old store's product pages").
    it('says what the product pages are, under their step', async () => {
        const { deps } = depsWith();
        const details: Array<[string, string]> = [];

        await tearDownStorefront(SITE, { ...deps, onStepDetail: (step, detail) => details.push([step, detail]) });

        expect(details).toContainEqual([OPERATION_STAGES.removingProductPages.label, 'The page made for each product']);
    });
});

describe('the steps it lists', () => {
    it('lists only the DA.live steps when there is no repo to unpublish against', () => {
        expect(teardownSteps({ daLiveOrg: 'acme', daLiveSite: 'shop' })).toStrictEqual([
            OPERATION_STAGES.clearingDaLiveContent.label,
            OPERATION_STAGES.clearingSiteSettings.label,
        ]);
    });

    it('narrates only those it listed when there is no repo', async () => {
        const steps: string[] = [];
        const { deps } = depsWith(helixFake(), contentFake(), (step) => steps.push(step));
        const target = { daLiveOrg: 'acme', daLiveSite: 'shop' };

        await tearDownStorefront(target, deps);

        expect(steps).toStrictEqual(teardownSteps(target));
    });
});

// The shared PDP action holds the site's publish key, stored under owner/repo (EDS-74).
describe('the publish key registered with the shared PDP action', () => {
    it('is unregistered by owner/repo, after the admin key is deleted', async () => {
        const { deps, helix } = depsWith();

        await tearDownStorefront(SITE, deps);

        expect(deps.unregisterPublishKey).toHaveBeenCalledWith(
            DA_LIVE_SESSION,
            { owner: 'acme', repo: 'storefront' },
            deps.logger,
        );
        expect(helix.deleteAdminApiKey.mock.invocationCallOrder[0]).toBeLessThan(
            deps.unregisterPublishKey.mock.invocationCallOrder[0],
        );
    });

    it('is left when another project publishes to the same repository, which still uses it', async () => {
        const { deps } = depsWith();
        deps.otherProjectsOnRepo.mockResolvedValue(['Other Demo']);

        await tearDownStorefront(SITE, deps);

        expect(deps.otherProjectsOnRepo).toHaveBeenCalledWith('acme/storefront');
        expect(deps.unregisterPublishKey).not.toHaveBeenCalled();
    });

    it('is left when there is no repository to name the site by', async () => {
        const { deps } = depsWith();

        await tearDownStorefront({ daLiveOrg: 'acme', daLiveSite: 'shop' }, deps);

        expect(deps.unregisterPublishKey).not.toHaveBeenCalled();
    });

    it('does not stop the teardown when the action refuses', async () => {
        const { deps, content } = depsWith();
        deps.unregisterPublishKey.mockResolvedValue({ removed: false, reason: 'the action refused the delete' });

        const result = await tearDownStorefront(SITE, deps);

        expect(content.deleteAllSiteContent).toHaveBeenCalled();
        expect(result.contentDeleted).toBe(true);
    });
});

// Product pages are published through the overlay and have no DA.live document, so the
// DA.live listing above never names them (EDS-26).
describe('the product pages the overlay published', () => {
    it('are listed from Helix by owner/repo and removed, after the DA.live pages and before the source', async () => {
        const { deps, helix, content } = depsWith();

        const result = await tearDownStorefront(SITE, deps);

        expect(helix.listPublishedPaths).toHaveBeenCalledWith('acme', 'storefront', 'main', '/products/*');
        expect(helix.unpublishPages).toHaveBeenCalledTimes(2);
        expect(helix.unpublishPages).toHaveBeenNthCalledWith(2, 'acme', 'storefront', 'main', [
            '/products/drum/dc-100',
            '/products/sign/es-2',
        ]);
        expect(helix.unpublishPages.mock.invocationCallOrder[1]).toBeLessThan(
            content.deleteAllSiteContent.mock.invocationCallOrder[0],
        );
        expect(helix.unpublishPages.mock.invocationCallOrder[1]).toBeLessThan(
            helix.deleteAdminApiKey.mock.invocationCallOrder[0],
        );
        expect(result.productPages?.summary).toBe('Removed 2 product pages from acme/storefront, live and preview.');
    });

    it('are left alone, with the reason, when another project publishes to the same repository', async () => {
        const { deps, helix } = depsWith();
        deps.otherProjectsOnRepo.mockResolvedValue(['Other Demo']);

        const result = await tearDownStorefront(SITE, deps);

        expect(deps.otherProjectsOnRepo).toHaveBeenCalledWith('acme/storefront');
        expect(helix.listPublishedPaths).not.toHaveBeenCalledWith('acme', 'storefront', 'main', '/products/*');
        expect(helix.unpublishPages).toHaveBeenCalledTimes(1);
        expect(result.productPages).toMatchObject({ status: 'refused' });
        expect(result.productPages?.summary).toContain('"Other Demo" also publishes to acme/storefront');
    });

    it('a listing that fails for another reason does not stop the teardown, and is not reported as clean', async () => {
        const helix = helixFake({ listPublishedPaths: jest.fn().mockRejectedValue(new Error('HTTP 500')) });
        const { deps, content } = depsWith(helix);

        const result = await tearDownStorefront(SITE, deps);

        expect(content.deleteAllSiteContent).toHaveBeenCalled();
        expect(result.productPages).toMatchObject({ status: 'failed' });
        expect(result.productPages?.summary).toContain('may still be live');
    });

    it('says the preview copies remain when Helix refuses to remove them', async () => {
        const helix = helixFake();
        helix.unpublishPages
            .mockResolvedValueOnce({ success: true, count: 2, total: 2, liveFailed: 0, previewFailed: 0 })
            .mockResolvedValueOnce({ success: true, count: 2, total: 2, liveFailed: 0, previewFailed: 2 });
        const { deps } = depsWith(helix);

        const result = await tearDownStorefront(SITE, deps);

        expect(result.productPages).toMatchObject({ status: 'live-only' });
        expect(result.productPages?.summary).toContain('those preview copies remain');
    });
});

// EDS-33, measured 2026-10-09: a site whose DA.live content was already gone listed
// nothing, unpublished nothing, and answered stillPublished:false while all 174 of its
// pages kept answering 200 at aem.live. What is published is Helix's record, not DA.live's.
describe('what is published comes from Helix, not from DA.live', () => {
    it('unpublishes what Helix lists when the DA.live content is already gone', async () => {
        const helix = helixFake({
            listAllPages: jest.fn<Promise<string[]>, [string, string, string?]>().mockResolvedValue([]),
            listPublishedPaths: jest
                .fn<Promise<string[]>, [string, string, string, string]>()
                .mockImplementation(async (_o, _s, _b, pattern) =>
                    pattern === '/*' ? ['/', '/about', '/nav', '/products/drum/dc-100'] : ['/products/drum/dc-100'],
                ),
        });
        const { deps } = depsWith(helix);

        const result = await tearDownStorefront(SITE, deps);

        // Asked by the GitHub owner/repo Helix is keyed on, for the whole site.
        expect(helix.listPublishedPaths).toHaveBeenCalledWith('acme', 'storefront', 'main', '/*');
        // The generated product page is left to the product-page removal, which
        // refuses on a shared repository; everything else goes here.
        expect(helix.unpublishPages).toHaveBeenNthCalledWith(1, 'acme', 'storefront', 'main', [
            '/',
            '/about',
            '/nav',
        ]);
        expect(helix.unpublishPages).toHaveBeenNthCalledWith(2, 'acme', 'storefront', 'main', [
            '/products/drum/dc-100',
        ]);
        expect(result.unpublishedPages).toBe(3);
        expect(result.stillPublished).toBe(false);
        expect(result.publishState).toBe('down');
    });

    it('unpublishes the union when both lists can be read, DA.live first', async () => {
        const helix = helixFake({
            listAllPages: jest.fn<Promise<string[]>, [string, string, string?]>().mockResolvedValue(['/', '/about']),
            listPublishedPaths: jest
                .fn<Promise<string[]>, [string, string, string, string]>()
                .mockImplementation(async (_o, _s, _b, pattern) => (pattern === '/*' ? ['/', '/old-page'] : [])),
        });
        const { deps } = depsWith(helix);

        await tearDownStorefront(SITE, deps);

        expect(helix.listAllPages).toHaveBeenCalledWith('acme', 'shop');
        expect(helix.unpublishPages).toHaveBeenNthCalledWith(1, 'acme', 'storefront', 'main', [
            '/',
            '/about',
            '/old-page',
        ]);
    });

    it('falls back to the DA.live list when Helix cannot be read, and says so', async () => {
        const helix = helixFake({
            listPublishedPaths: jest
                .fn<Promise<string[]>, [string, string, string, string]>()
                .mockRejectedValue(new Error('Helix refused to list the published pages (HTTP 401)')),
        });
        const { deps } = depsWith(helix);

        const result = await tearDownStorefront(SITE, deps);

        expect(helix.unpublishPages).toHaveBeenNthCalledWith(1, 'acme', 'storefront', 'main', [
            '/index',
            '/products/shirt',
        ]);
        expect(result.publishSummary).toContain(
            'Helix could not list what is published, so the list came from DA.live alone.',
        );
        expect(result.publishSummary).not.toContain('401');
        // For an agent: the pages' listing and the product pages' both failed on it.
        expect(result.agentDetail).toContain('HTTP 401');
    });
});

describe('the answer about whether the site is down', () => {
    it('checks the live host after unpublishing: the home page and the first pages it unpublished', async () => {
        const { deps, helix } = depsWith();

        await tearDownStorefront(SITE, deps);

        expect(deps.checkLive).toHaveBeenCalledWith(`${LIVE_HOST}/`);
        expect(deps.checkLive).toHaveBeenCalledWith(`${LIVE_HOST}/index`);
        expect(deps.checkLive).toHaveBeenCalledWith(`${LIVE_HOST}/products/shirt`);
        expect(deps.checkLive.mock.invocationCallOrder[0]).toBeGreaterThan(
            helix.unpublishPages.mock.invocationCallOrder[0],
        );
    });

    it('is still published, naming the page, when a checked page still answers', async () => {
        const { deps } = depsWith();
        deps.checkLive = liveCheck({ [`${LIVE_HOST}/`]: 200 });

        const result = await tearDownStorefront(SITE, deps);

        expect(result.stillPublished).toBe(true);
        expect(result.publishState).toBe('still-live');
        expect(result.publishSummary).toContain('/');
        expect(result.publishSummary).toContain('still answer');
    });

    it('is never false when the check got no answer: it says it could not tell', async () => {
        const { deps } = depsWith();
        deps.checkLive = liveCheck({}, 0);

        const result = await tearDownStorefront(SITE, deps);

        expect(result.stillPublished).toBe(true);
        expect(result.publishState).toBe('unknown');
        expect(result.publishSummary).toContain('Could not tell');
    });

    it('is never false when neither Helix nor DA.live could list anything', async () => {
        const helix = helixFake({
            listAllPages: jest.fn<Promise<string[]>, [string, string, string?]>().mockResolvedValue([]),
            listPublishedPaths: jest
                .fn<Promise<string[]>, [string, string, string, string]>()
                .mockRejectedValue(new Error('HTTP 401')),
        });
        const { deps } = depsWith(helix);

        const result = await tearDownStorefront(SITE, deps);

        expect(result.stillPublished).toBe(true);
        expect(result.publishState).toBe('unknown');
        expect(result.publishSummary).toContain('Could not tell');
    });

    it('is still published when some live copies could not be removed, even if the checked ones are gone', async () => {
        const helix = helixFake();
        helix.unpublishPages.mockResolvedValueOnce({ success: true, count: 1, total: 2, liveFailed: 1, previewFailed: 0 });
        const { deps } = depsWith(helix);

        const result = await tearDownStorefront(SITE, deps);

        expect(result.stillPublished).toBe(true);
        expect(result.publishState).toBe('still-live');
        expect(result.publishSummary).toContain('1 of 2');
    });
});

describe('with no repo', () => {
    it('deletes the source, touches no CDN, and reports the site as still published', async () => {
        const { deps, helix, content } = depsWith();

        const result = await tearDownStorefront({ daLiveOrg: 'acme', daLiveSite: 'shop' }, deps);

        expect(helix.unpublishPages).not.toHaveBeenCalled();
        expect(helix.listPublishedPaths).not.toHaveBeenCalled();
        // The callback is the count under the step (progress vocabulary slice 2).
        expect(content.deleteAllSiteContent).toHaveBeenCalledWith('acme', 'shop', expect.any(Function));
        expect(result.stillPublished).toBe(true);
        expect(result.publishState).toBe('unknown');
        expect(result.publishSummary).toContain('No GitHub repository');
        expect(result.unpublishedPages).toBeUndefined();
        expect(deps.checkLive).not.toHaveBeenCalled();
    });
});

// The agent surface maps an org mismatch to a typed, non-retryable answer. A
// teardown that turned it into a message string took that away (2026-09-19).
describe('a content deletion that throws', () => {
    it('lets the error through to the caller, as itself', async () => {
        const content = contentFake({
            deleteAllSiteContent: jest.fn().mockRejectedValue(new Error('ORG_MISMATCH')),
        });
        const { deps } = depsWith(helixFake(), content);

        await expect(tearDownStorefront(SITE, deps)).rejects.toThrow('ORG_MISMATCH');
    });
});

// PL-104 fix 7: one DA.live token rule, here. Three doors used to fall back to the Adobe
// IMS token, which DA.live and Helix refuse; on 2026-10-25 that fallback had DA.live
// delete the content while Helix refused every unpublish, leaving a live site behind.
describe('with no DA.live sign-in', () => {
    it('stops before any step, so nothing is deleted on a token AEM would refuse', async () => {
        const { deps, helix, content } = depsWith();
        const onStep = jest.fn();

        const result = await tearDownStorefront(SITE, {
            ...deps,
            onStep,
            daLiveSession: { getAccessToken: async () => null },
        });

        expect(result).toMatchObject({ stopped: STOPPED_NOT_SIGNED_IN, contentDeleted: false, stillPublished: true });
        expect(deps.initKeyStore).not.toHaveBeenCalled();
        expect(helix.listAllPages).not.toHaveBeenCalled();
        expect(content.deleteAllSiteContent).not.toHaveBeenCalled();
        expect(removeSitePermissions).not.toHaveBeenCalled();
        expect(onStep).not.toHaveBeenCalled();
    });
});
