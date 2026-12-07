/**
 * EDS Pipeline — which steps run, and what an omitted flag means.
 *
 * Every gating flag is optional and resolves to a default here. The defaults
 * are the contract three callers rely on (create, reset, refresh-block-library),
 * and getting one backwards does not fail — it quietly does work nobody asked
 * for: purging a cache, rebuilding a library, pre-warming a catalog onto the
 * wrong site.
 */

import { createMockLogger } from '../../../helpers/loggerFake';
import {
    basePipelineParams,
    executeEdsPipeline,
    pipelineBlockLibOps,
    pipelineServices,
    type EdsPipelineParams,
    type EdsPipelineServices,
} from './edsPipeline.testUtils';
import { createMockProject } from '../../../helpers/projectFake';
import { publishLibraryPaths, publishSheetPaths } from '@/features/eds/handlers/edsHelpers';

jest.mock('@/features/eds/handlers/edsHelpers', () => ({
    applyDaLiveOrgConfigSettings: jest.fn().mockResolvedValue(undefined),
    resolveProjectAuthoringExperience: () => 'da-live-classic',
    publishLibraryPaths: jest.fn().mockResolvedValue(undefined),
    publishSheetPaths: jest.fn().mockResolvedValue({ published: 1, failed: 0 }),
    verifyLibraryPreviewed: jest.fn().mockResolvedValue(true),
}));

const mockApplyBlockCodePatches = jest.fn().mockResolvedValue([]);
jest.mock('@/features/eds/services/patches/codePatchPipelineHelpers', () => ({
    applyBlockCodePatches: (...args: unknown[]) => mockApplyBlockCodePatches(...args),
}));

const mockPrewarmCatalog = jest.fn();
jest.mock('@/features/eds/services/catalogPrewarmService', () => ({
    prewarmCatalog: (...args: unknown[]) => mockPrewarmCatalog(...args),
}));

const mockRefreshOwnSitemapImages = jest.fn();
jest.mock('@/features/eds/services/daLive/daLiveOwnSitemapImages', () => ({
    ...jest.requireActual('@/features/eds/services/daLive/daLiveOwnSitemapImages'),
    refreshOwnSitemapImages: (...args: unknown[]) => mockRefreshOwnSitemapImages(...args),
}));

const API_CLIENT = { name: 'the shared DA.live client' };
const PROJECT = createMockProject({ name: 'demo-project' });
const CODE_PATCH_SOURCE = { owner: 'patch-owner', repo: 'patches', path: 'ledger' };

describe('executeEdsPipeline - step gating', () => {
    let mockWriteBlockLibrary: jest.Mock;
    let mockPurgeCacheAll: jest.Mock;
    let mockPublishAllSiteContent: jest.Mock;
    let mockCopyContentFromSource: jest.Mock;
    let services: EdsPipelineServices;
    let params: EdsPipelineParams;

    beforeEach(() => {
        jest.clearAllMocks();
        mockPrewarmCatalog.mockResolvedValue({ skipped: false, succeeded: 3, attempted: 3 });
        const blockLibOps = pipelineBlockLibOps();
        mockWriteBlockLibrary = blockLibOps.writeStorefrontBlockLibrary;
        mockPurgeCacheAll = jest.fn().mockResolvedValue(undefined);
        mockPublishAllSiteContent = jest.fn().mockResolvedValue(undefined);
        mockCopyContentFromSource = jest.fn().mockResolvedValue({
            success: true,
            totalFiles: 1,
            copiedFiles: ['/page'],
            failedFiles: [],
            sheetPaths: [],
            codePathsOnSource: [],
        });
        mockRefreshOwnSitemapImages.mockResolvedValue({ updated: 2, written: true });

        services = pipelineServices({
            daLiveContentOps: {
                copyOps: {
                    copyContentFromSource: mockCopyContentFromSource,
                },
                apiClient: API_CLIENT,
                blockLibOps,
                sourceOps: {
                    deleteAllSiteContent: jest.fn(),
                },
            },
            githubFileOps: {
                getFileContent: jest.fn().mockResolvedValue({ content: '{}' }),
                listRepoFiles: jest.fn().mockResolvedValue([]),
            },
            helixService: {
                purgeCacheAll: mockPurgeCacheAll,
                publishAllSiteContent: mockPublishAllSiteContent,
            } as unknown as EdsPipelineServices['helixService'],
            logger: createMockLogger(),
        });

        // Nothing but the mandatory coordinates: every flag left to its default.
        params = basePipelineParams();
    });

    describe('what an omitted flag defaults to', () => {
        it('does not clear the site', async () => {
            const deleteAll = services.daLiveContentOps.sourceOps
                .deleteAllSiteContent as unknown as jest.Mock;

            await executeEdsPipeline({ ...params, skipContent: true }, services);

            expect(deleteAll).not.toHaveBeenCalled();
        });

        it('does copy content, so an omitted source is an error rather than a silent skip', async () => {
            const result = await executeEdsPipeline(params, services);

            expect(result.success).toBe(false);
            expect(result.error).toBe("The content couldn't be copied to DA.live.");
            expect(result.agentDetail).toBe('Content source is required when skipContent is false');
        });

        it('does not rebuild the block library', async () => {
            // Rebuilding one nobody asked for overwrites an SC's promoted blocks.
            await executeEdsPipeline({ ...params, skipContent: true }, services);

            expect(mockWriteBlockLibrary).not.toHaveBeenCalled();
        });

        it('does not purge the cache', async () => {
            await executeEdsPipeline({ ...params, skipContent: true }, services);

            expect(mockPurgeCacheAll).not.toHaveBeenCalled();
        });

        it('follows the content decision when publish is not stated', async () => {
            // skipPublish defaults to skipContent: a run that copied nothing has
            // nothing to publish, and one that copied has to publish or the CDN
            // keeps serving the old pages.
            await executeEdsPipeline({ ...params, skipContent: true }, services);

            expect(mockPublishAllSiteContent).not.toHaveBeenCalled();
        });

        it('publishes when content was copied', async () => {
            await executeEdsPipeline(
                { ...params, contentSource: { org: 'src-org', site: 'src-site', indexPath: '/full-index.json' } },
                services
            );

            expect(mockPublishAllSiteContent).toHaveBeenCalled();
        });
    });

    describe('block-targeting code patches', () => {
        // The step runs unconditionally; the guard is inside it, and each half
        // of the guard exists because a caller supplies one without the other.
        it('applies the patches when both a list and a ledger are supplied', async () => {
            await executeEdsPipeline(
                {
                    ...params,
                    skipContent: true,
                    codePatches: ['blocks/header/header.js'],
                    codePatchSource: CODE_PATCH_SOURCE,
                },
                services
            );

            expect(mockApplyBlockCodePatches).toHaveBeenCalledWith(
                services.githubFileOps,
                'test-owner',
                'test-repo',
                ['blocks/header/header.js'],
                CODE_PATCH_SOURCE,
                services.logger
            );
        });

        it('applies none when the list is absent', async () => {
            await executeEdsPipeline(
                { ...params, skipContent: true, codePatchSource: CODE_PATCH_SOURCE },
                services
            );

            expect(mockApplyBlockCodePatches).not.toHaveBeenCalled();
        });

        it('applies none when the list is empty', async () => {
            await executeEdsPipeline(
                {
                    ...params,
                    skipContent: true,
                    codePatches: [],
                    codePatchSource: CODE_PATCH_SOURCE,
                },
                services
            );

            expect(mockApplyBlockCodePatches).not.toHaveBeenCalled();
        });

        it('applies none when there is no ledger to read them from', async () => {
            await executeEdsPipeline(
                { ...params, skipContent: true, codePatches: ['blocks/header/header.js'] },
                services
            );

            expect(mockApplyBlockCodePatches).not.toHaveBeenCalled();
        });
    });

    describe('catalog pre-warming', () => {
        /** All three gates open. */
        const prewarmable = (over: Partial<EdsPipelineParams> = {}): EdsPipelineParams => ({
            ...basePipelineParams(),
            skipContent: true,
            skipPublish: false,
            byomOverlayUrl: 'https://overlay.example/render-pdp',
            project: PROJECT,
            ...over,
        });

        it('pre-warms the catalog when publishing, with an overlay, for a named project', async () => {
            await executeEdsPipeline(prewarmable(), services);

            expect(mockPrewarmCatalog).toHaveBeenCalledWith(
                PROJECT,
                'https://overlay.example/render-pdp',
                'test-org',
                'test-site',
                services.helixService,
                services.logger,
                undefined
            );
        });

        it('does not pre-warm on a run that publishes nothing', async () => {
            // refresh-block-library and similar narrow paths.
            await executeEdsPipeline(prewarmable({ skipPublish: true }), services);

            expect(mockPrewarmCatalog).not.toHaveBeenCalled();
        });

        it('does not pre-warm without an overlay', async () => {
            // Same gate as the smart-404 install: with no overlay a pre-warmed
            // path cannot render a product anyway.
            await executeEdsPipeline(prewarmable({ byomOverlayUrl: undefined }), services);

            expect(mockPrewarmCatalog).not.toHaveBeenCalled();
        });

        it('does not pre-warm without a project', async () => {
            // The caller opts in by passing one. On the create path there is no
            // project yet, and the last-opened one is the wrong catalog.
            await executeEdsPipeline(prewarmable({ project: undefined }), services);

            expect(mockPrewarmCatalog).not.toHaveBeenCalled();
        });

        it('finishes the pipeline when pre-warming throws', async () => {
            // Defence in depth: pre-warming is already non-fatal internally, and
            // a thrown exception must not lose a storefront that is otherwise
            // built and published.
            mockPrewarmCatalog.mockRejectedValue(new Error('Commerce enumerate failed'));

            const result = await executeEdsPipeline(prewarmable(), services);

            expect(result.success).toBe(true);
        });
    });

    // Configure's block library change (2026-10-15): the site's pages were published
    // again on every refresh (17s), and every doc page with them (37s).
    describe('a block library refresh', () => {
        const LIBRARY = ['/.da/library/blocks.json', '/.da/library/blocks/hero', '/.da/library/blocks/cards'];
        const TEMPLATES = ['/.da/library/templates.json', '/.da/library/templates/category-page'];

        beforeEach(() => {
            mockWriteBlockLibrary.mockResolvedValue({ success: true, blocksCount: 2, paths: LIBRARY });
            params = {
                ...basePipelineParams(),
                includeBlockLibrary: true,
                skipContent: true,
                skipPublish: true,
            };
        });

        it("publishes the library's pages and none of the site's", async () => {
            await executeEdsPipeline(params, services);

            expect(mockPublishAllSiteContent).not.toHaveBeenCalled();
            expect(publishLibraryPaths).toHaveBeenCalledWith(expect.anything(), 'test-owner', 'test-repo', LIBRARY, expect.anything());
        });

        it('publishes only the block list and the named blocks, when named', async () => {
            await executeEdsPipeline({ ...params, publishLibraryBlocksOnly: ['cards'] }, services);

            expect(publishLibraryPaths).toHaveBeenCalledWith(
                expect.anything(),
                'test-owner',
                'test-repo',
                ['/.da/library/blocks.json', '/.da/library/blocks/cards'],
                expect.anything(),
            );
        });

        it("publishes Adobe's templates with the named blocks: an older storefront has none live", async () => {
            mockWriteBlockLibrary.mockResolvedValue({
                success: true, blocksCount: 2, paths: [...LIBRARY, ...TEMPLATES],
            });

            await executeEdsPipeline({ ...params, publishLibraryBlocksOnly: ['cards'] }, services);

            expect((publishLibraryPaths as jest.Mock).mock.calls[0][3]).toEqual([
                '/.da/library/blocks.json', '/.da/library/blocks/cards', ...TEMPLATES,
            ]);
        });

        it('publishes just the block list when no block was added (a removal)', async () => {
            await executeEdsPipeline({ ...params, publishLibraryBlocksOnly: [] }, services);

            expect((publishLibraryPaths as jest.Mock).mock.calls[0][3]).toEqual(['/.da/library/blocks.json']);
        });
    });

    /**
     * EDS-61: an authored page at a category address must be on the published
     * authored-pages sheet BEFORE the bulk publish previews it, or the overlay replaces it.
     * The caller's hook runs after the copy (so it sees the content now in DA.live) and
     * before the publish.
     */
    describe('the hook before the content publish', () => {
        const SOURCE = { contentSource: { org: 'src-org', site: 'src-site', indexPath: '/full-index.json' } };

        it('runs after the content copy and before the bulk publish', async () => {
            const beforeContentPublish = jest.fn().mockResolvedValue(undefined);

            await executeEdsPipeline({ ...params, ...SOURCE, beforeContentPublish }, services);

            expect(beforeContentPublish).toHaveBeenCalledTimes(1);
            const hook = beforeContentPublish.mock.invocationCallOrder[0];
            expect(mockCopyContentFromSource.mock.invocationCallOrder[0]).toBeLessThan(hook);
            expect(hook).toBeLessThan(mockPublishAllSiteContent.mock.invocationCallOrder[0]);
        });

        it('does not run when nothing is published', async () => {
            const beforeContentPublish = jest.fn().mockResolvedValue(undefined);

            await executeEdsPipeline({ ...params, ...SOURCE, skipPublish: true, beforeContentPublish }, services);

            expect(beforeContentPublish).not.toHaveBeenCalled();
        });

        it('never stops the publish: a hook that throws is logged and the content still goes out', async () => {
            const beforeContentPublish = jest.fn().mockRejectedValue(new Error('DA.live 503'));

            const result = await executeEdsPipeline({ ...params, ...SOURCE, beforeContentPublish }, services);

            expect(mockPublishAllSiteContent).toHaveBeenCalled();
            expect(result.success).toBe(true);
        });
    });

    /**
     * EDS-75 live check, 2026-12-07: a copied page can serve its image under a new name,
     * known only once the page is published. So the sitemap's rows take their pages' own
     * images after the page publish and before the sheet publish puts the sitemap live.
     */
    describe("the sitemap's images", () => {
        const SOURCE = { contentSource: { org: 'src-org', site: 'src-site', indexPath: '/full-index.json' } };

        function copyWrites(sheetPaths: string[]): void {
            mockCopyContentFromSource.mockResolvedValue({
                success: true,
                totalFiles: 1,
                copiedFiles: ['/page'],
                failedFiles: [],
                sheetPaths,
                codePathsOnSource: [],
            });
        }

        it('are refreshed on the destination after the pages are published and before the sheets', async () => {
            copyWrites(['/sitemap.json']);

            await executeEdsPipeline({ ...params, ...SOURCE }, services);

            expect(mockRefreshOwnSitemapImages).toHaveBeenCalledWith(
                { apiClient: API_CLIENT, logger: services.logger },
                { org: params.daLiveOrg, site: params.daLiveSite },
            );
            const refresh = mockRefreshOwnSitemapImages.mock.invocationCallOrder[0];
            expect(mockPublishAllSiteContent.mock.invocationCallOrder[0]).toBeLessThan(refresh);
            expect(refresh).toBeLessThan((publishSheetPaths as jest.Mock).mock.invocationCallOrder[0]);
        });

        it('are not refreshed when the copy wrote no sitemap', async () => {
            copyWrites(['/metadata.json']);

            await executeEdsPipeline({ ...params, ...SOURCE }, services);

            expect(mockRefreshOwnSitemapImages).not.toHaveBeenCalled();
        });

        it('are not refreshed on a run that publishes nothing', async () => {
            copyWrites(['/sitemap.json']);

            await executeEdsPipeline({ ...params, ...SOURCE, skipPublish: true }, services);

            expect(mockRefreshOwnSitemapImages).not.toHaveBeenCalled();
        });

        it('never stop the run: a failed refresh still publishes the sitemap', async () => {
            copyWrites(['/sitemap.json']);
            mockRefreshOwnSitemapImages.mockRejectedValue(new Error('DA.live 503'));

            const result = await executeEdsPipeline({ ...params, ...SOURCE }, services);

            expect(publishSheetPaths).toHaveBeenCalled();
            expect(result.success).toBe(true);
        });
    });
});
