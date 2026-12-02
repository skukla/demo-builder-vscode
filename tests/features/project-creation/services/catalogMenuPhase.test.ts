/**
 * catalogMenuPhase — creation's turn at the catalog menu step (EDS-24): after sample
 * data, on the real project, never fatal. The step itself is tested in
 * `catalogMenuStep.test.ts`; this suite pins what creation adds — which storefront, the
 * progress line, the edit-mode record carry, and the swallow-and-warn contract.
 */

import { COMPONENT_IDS } from '@/core/constants';
import { OPERATION_STAGES } from '@/core/utils/operationStages';
import { readCatalogMenuRecord } from '@/features/eds/services/catalogMenu/catalogMenuRecord';
import type { CatalogMenuSite } from '@/features/eds/services/catalogMenu/catalogMenuStep';
import { hashOf, type StorefrontPages } from '@/features/eds/services/catalogMenu/ownedPages';
import {
    executeCatalogMenuPhase,
    SWAP_LINE,
    rewriteCatalogMenuPhase,
} from '@/features/project-creation/services/catalogMenuPhase';
import type { Project } from '@/types/base';
import { createMockHandlerContext } from '../../../helpers/handlerContextTestHelpers';
import {
    fakeCategoryHelix,
    fakeStorefront,
    type FakeCategoryHelix,
} from '../../eds/services/catalogMenu/catalogMenuService.testUtils';
import { createMockLogger } from '../../../helpers/loggerFake';
import { createMockProject } from '../../../helpers/projectFake';

const NAV = '<body><header></header><main><div><ul><li>Home</li></ul></div></main><footer></footer></body>';

function storefront(githubRepo = 'skukla/acme-tailspin', extra: Record<string, unknown> = {}): Project {
    return createMockProject({
        selectedStack: 'eds-accs',
        componentSelections: { frontend: COMPONENT_IDS.EDS_STOREFRONT },
        componentInstances: {
            [COMPONENT_IDS.EDS_STOREFRONT]: {
                id: COMPONENT_IDS.EDS_STOREFRONT,
                name: 'EDS Storefront',
                type: 'frontend',
                status: 'ready',
                metadata: { githubRepo, daLiveOrg: 'skukla', ...extra },
            },
        },
    });
}

const fakeSite = (initial: Record<string, string> = { '/nav': NAV }) => fakeStorefront(initial);

function siteOver(port: StorefrontPages, helix: FakeCategoryHelix = fakeCategoryHelix()): CatalogMenuSite {
    return {
        pages: port,
        hasBlock: async () => true,
        readCategories: async () => [{ id: '1', name: 'Signs and Labels', urlPath: 'signs' }],
        menuLine: async () => 'commerce' as const,
        overlay: true,
        categoryPages: helix.host,
        logger: createMockLogger(),
    };
}

describe('executeCatalogMenuPhase', () => {
    it("publishes the pages on this project's storefront and puts the outcome on the progress line", async () => {
        const project = storefront();
        const s = fakeSite();
        const helix = fakeCategoryHelix();
        const makeSite = jest.fn(() => siteOver(s.port, helix));
        const progress = jest.fn();

        await executeCatalogMenuPhase(createMockHandlerContext(), project, progress, undefined, makeSite);

        expect(makeSite).toHaveBeenCalledWith(
            expect.objectContaining({ repoOwner: 'skukla', repoName: 'acme-tailspin', daLiveSite: 'acme-tailspin' }),
        );
        expect(helix.published).toEqual(['/signs']);
        expect(s.pages.has('/categories/default')).toBe(true);
        expect(readCatalogMenuRecord(project).navSwitch).toBe(true);
        expect(progress).toHaveBeenCalledWith(
            OPERATION_STAGES.addingCatalogMenu.label,
            97,
            expect.stringContaining('Published 1 category page.'),
        );
    });

    // Walk F207 (2026-11-17): the step said nothing until it ended, so creation's screen sat on
    // the step before it ("Warming product pages, 49 of 49") for the 39 s it took.
    it('says its step as it starts, before any page is written', async () => {
        const project = storefront();
        const s = fakeSite();
        const helix = fakeCategoryHelix();
        const progress = jest.fn();

        await executeCatalogMenuPhase(createMockHandlerContext(), project, progress, undefined, () => siteOver(s.port, helix));

        expect(progress.mock.calls[0]).toEqual([OPERATION_STAGES.addingCatalogMenu.label, 97, OPERATION_STAGES.addingCatalogMenu.detail]);
        expect(progress).toHaveBeenCalledTimes(2);
    });

    it('builds nothing for a project without a storefront', async () => {
        const makeSite = jest.fn();
        const progress = jest.fn();

        await executeCatalogMenuPhase(createMockHandlerContext(), createMockProject(), progress, undefined, makeSite);

        expect(makeSite).not.toHaveBeenCalled();
        expect(progress).not.toHaveBeenCalled();
    });

    it('says nothing when the storefront does not have the block', async () => {
        const s = fakeSite();
        const progress = jest.fn();

        await executeCatalogMenuPhase(createMockHandlerContext(), storefront(), progress, undefined, () => ({
            ...siteOver(s.port),
            hasBlock: async () => false,
        }));

        expect(progress).not.toHaveBeenCalled();
        expect(s.pages.get('/nav')).toBe(NAV);
    });

    it('edit mode: keeps treating the template Demo Builder wrote as its own', async () => {
        const before = storefront();
        const s = fakeSite();
        await executeCatalogMenuPhase(createMockHandlerContext(), before, jest.fn(), undefined, () => siteOver(s.port));
        const rebuilt = storefront(); // edit mode rebuilds componentInstances without the record

        const progress = jest.fn();
        await executeCatalogMenuPhase(createMockHandlerContext(), rebuilt, progress, before, () => siteOver(s.port));

        expect(readCatalogMenuRecord(rebuilt).templateHash).toBe(readCatalogMenuRecord(before).templateHash);
        expect(progress.mock.calls[0][2]).not.toContain('template');
    });

    it('edit mode onto a different storefront: the old record does not follow', async () => {
        const before = storefront('skukla/old-site');
        before.componentInstances![COMPONENT_IDS.EDS_STOREFRONT]!.metadata!.catalogMenu = {
            pages: [{ path: '/signs', hash: 'x' }],
            navSwitch: true,
        };
        const rebuilt = storefront('skukla/new-site');
        const s = fakeSite();

        await executeCatalogMenuPhase(createMockHandlerContext(), rebuilt, jest.fn(), before, () => siteOver(s.port));

        expect(readCatalogMenuRecord(rebuilt).legacyPages).toStrictEqual([]);
    });

    // The pause offers Retry first for a failure that passes by itself. That is read from the raw
    // words, which the sentence no longer holds (PL-124).
    it('a timeout is still a failure to retry, though its words are only for an agent', async () => {
        const s = fakeSite();

        const failure = await executeCatalogMenuPhase(createMockHandlerContext(), storefront(), jest.fn(), undefined, () => ({
            ...siteOver(s.port),
            readCategories: async () => {
                throw new Error('request timeout after 30000ms');
            },
        }));

        expect(failure).toMatchObject({
            retryable: true,
            agentDetail: expect.stringContaining('request timeout after 30000ms'),
        });
        expect(failure?.reason).not.toContain('30000');
    });

    it('never fails creation: a site that cannot be built resolves its failure, and nothing is reported as written', async () => {
        const progress = jest.fn();
        const project = storefront();

        await expect(
            executeCatalogMenuPhase(createMockHandlerContext(), project, progress, undefined, () => {
                throw new Error('no DA.live session');
            }),
        ).resolves.toEqual({
            reason: 'The catalog menu could not be added. Check that DA.live and GitHub are signed in, then try again.',
            retryable: false,
        });
        expect(progress).not.toHaveBeenCalled();
        expect(readCatalogMenuRecord(project)).toEqual({ legacyPages: [], links: [], navSwitch: false });
    });
});

describe('rewriteCatalogMenuPhase — after an Edit removed the old datapack (PL-75)', () => {
    /** The storefront as the old pack left it: a page for its one category. */
    async function withOldPack() {
        const project = storefront();
        const s = fakeSite();
        const helix = fakeCategoryHelix();
        await executeCatalogMenuPhase(createMockHandlerContext(), project, jest.fn(), undefined, () =>
            siteOver(s.port, helix),
        );
        expect(helix.live.has('/signs')).toBe(true);
        return { project, s, helix };
    }

    /** The new pack's categories: Signs is gone, Gloves arrived. */
    const newPack = (port: StorefrontPages, helix: FakeCategoryHelix): CatalogMenuSite => ({
        ...siteOver(port, helix),
        readCategories: async () => [{ id: '2', name: 'Gloves', urlPath: 'gloves' }],
    });

    it("takes down the page of a category that is gone, and publishes the new pack's", async () => {
        const { project, s, helix } = await withOldPack();

        await rewriteCatalogMenuPhase(createMockHandlerContext(), project, jest.fn(), () => newPack(s.port, helix));

        expect([...helix.live]).toEqual(['/gloves']);
    });

    // A swap, Republish's step for the same job after a store change.
    it("shows the swap as Republish's 'Updating the catalog menu'", async () => {
        const { project, s, helix } = await withOldPack();
        const progress = jest.fn();

        await rewriteCatalogMenuPhase(createMockHandlerContext(), project, progress, () => newPack(s.port, helix));

        expect(progress).toHaveBeenCalledWith(OPERATION_STAGES.updatingCatalogMenu.label, 97, expect.any(String));
        expect(progress).not.toHaveBeenCalledWith(OPERATION_STAGES.addingCatalogMenu.label, 97, expect.anything());
    });

    // Owner, 2026-11-16: the removal's sentence stood alone while the new pages were published, so
    // the step read as if the menu were only taken away. The line says the new one is on its way.
    it('says the old menu came out and the new one is being built, while it is', async () => {
        const { project, s, helix } = await withOldPack();
        const progress = jest.fn();

        await rewriteCatalogMenuPhase(createMockHandlerContext(), project, progress, () => newPack(s.port, helix));

        expect(progress).toHaveBeenNthCalledWith(1, OPERATION_STAGES.updatingCatalogMenu.label, 97, SWAP_LINE);
    });

    it('never removes a page the SC edited since', async () => {
        const old = '<body><main><div><h1>Signs</h1></div></main></body>';
        const project = storefront('skukla/acme-tailspin', {
            catalogMenu: { pages: [{ path: '/signs', hash: hashOf(old) }], links: [], navSwitch: true },
        });
        const s = fakeSite({ '/nav': NAV, '/signs': `${old}<p>Edited by hand</p>` });
        const helix = fakeCategoryHelix();

        await rewriteCatalogMenuPhase(createMockHandlerContext(), project, jest.fn(), () => newPack(s.port, helix));

        expect(s.pages.get('/signs')).toContain('Edited by hand');
    });
});
