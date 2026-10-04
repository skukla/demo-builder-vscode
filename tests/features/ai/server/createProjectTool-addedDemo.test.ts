/**
 * create_project on an added demo: by its id from list_demo_packages, or from
 * a link (probed and added first). The row rides into the wizard state and the
 * storefront-setup payload exactly as the wizard sends it, and the derived
 * package joins the catalog the creation reads.
 */

jest.mock('@/features/project-creation/services/addedDemoSettings', () => ({
    readAddedDemos: jest.fn(() => []),
}));
jest.mock('@/features/ai/server/addedDemoTools', () => ({
    readDemoRow: jest.fn(),
}));
jest.mock('@/features/eds/handlers/addSharedDemoHandler', () => ({
    handleAddSharedDemo: jest.fn(),
}));

import { readDemoRow } from '@/features/ai/server/addedDemoTools';
import { handleAddSharedDemo } from '@/features/eds/handlers/addSharedDemoHandler';
import { readAddedDemos } from '@/features/project-creation/services/addedDemoSettings';
import type { StorefrontSetupCompletePayload } from '@/types/webviewPayloads';
import { makeAddedDemo } from '../../../helpers/demoPackageFixtures';
import {
    EDS,
    buildProjectConfig,
    capturedWizardState,
    defaultStorefrontSetup,
    executeProjectCreation,
    getStorefrontForStack,
    storefrontSetup,
    toolServer,
} from './createProjectTool.testUtils';

const mockRead = readAddedDemos as jest.Mock;
const mockRow = readDemoRow as jest.Mock;
const mockAdd = handleAddSharedDemo as jest.Mock;

const ROBIN = makeAddedDemo({
    source: { owner: 'robin', repo: 'isle5-demo', branch: 'demo' },
    contentSource: { org: 'robin', site: 'isle5-content', indexPath: '/full-index.json' },
});
const BOB = makeAddedDemo({ name: 'Bob', source: { owner: 'bob', repo: 'next-shop' }, storefrontKind: 'headless' });

beforeEach(() => {
    jest.clearAllMocks();
    defaultStorefrontSetup();
    mockRead.mockReturnValue([ROBIN, BOB]);
});

describe('create_project — an added demo by id', () => {
    it("builds on the row: the derived package, its repository as the template on the row's branch, and the row in both payloads", async () => {
        const res = await toolServer().call({ ...EDS, package: 'added:robin/isle5-demo' });

        expect(res.created).toBe(true);
        expect(getStorefrontForStack).not.toHaveBeenCalled();
        const payload = storefrontSetup.mock.calls[0][1];
        expect(payload).toMatchObject({
            selectedPackage: 'added:robin/isle5-demo',
            selectedStack: 'eds-paas',
            demo: ROBIN,
            edsConfig: { templateOwner: 'robin', templateRepo: 'isle5-demo', contentSource: { org: 'robin', site: 'isle5-content', indexPath: '/full-index.json' } },
        });
        expect(capturedWizardState()).toMatchObject({ selectedPackage: 'added:robin/isle5-demo', demo: ROBIN });
        const catalog = (buildProjectConfig as jest.Mock).mock.calls[0][2] as Array<{ id: string }>;
        expect(catalog.map((p) => p.id)).toEqual(['citisignal', 'added:robin/isle5-demo']);
        expect(executeProjectCreation).toHaveBeenCalled();
    });

    it("passes the user's yes to Demo Builder's fixes into storefront setup, and never on its own (EDS-13f)", async () => {
        await toolServer().call({ ...EDS, package: 'added:robin/isle5-demo' });
        await toolServer().call({ ...EDS, package: 'added:robin/isle5-demo', applyFixes: true });

        expect(storefrontSetup.mock.calls[0][1]).not.toHaveProperty('applyDemoFixes');
        expect(storefrontSetup.mock.calls[1][1]).toMatchObject({ applyDemoFixes: true });
    });

    it("says what the storefront setup said about the demo: the caveats and the offer (EDS-13f)", async () => {
        const offer = "1 of Demo Builder's fixes fits this storefront's code: empty product pages.";
        storefrontSetup.mockImplementationOnce(async (ctx: { sendMessage: (t: string, d?: unknown) => Promise<void> }) => {
            await ctx.sendMessage('storefront-setup-complete', {
                message: 'Done',
                githubRepo: 'https://github.com/o/r',
                warnings: [offer],
            } satisfies StorefrontSetupCompletePayload);
            return { success: true };
        });

        const res = await toolServer().call({ ...EDS, package: 'added:robin/isle5-demo' });

        expect(res).toMatchObject({ created: true, caveats: [offer] });
        expect('caveats' in (await toolServer().call({ ...EDS, package: 'added:robin/isle5-demo' }))).toBe(false);
    });

    it("leaves a zip card's record behind: neither payload's row carries it", async () => {
        mockRead.mockReturnValue([{ ...ROBIN, createdFromZip: true }, BOB]);

        await toolServer().call({ ...EDS, package: 'added:robin/isle5-demo' });

        expect(storefrontSetup.mock.calls[0][1].demo).toStrictEqual(ROBIN);
        expect(capturedWizardState()?.demo).toStrictEqual(ROBIN);
    });

    it('takes a headless demo down the headless path with the row', async () => {
        const res = await toolServer().call({ projectName: 'p', package: 'added:bob/next-shop', stack: 'headless-paas', confirm: true });

        expect(res.created).toBe(true);
        expect(storefrontSetup).not.toHaveBeenCalled();
        expect(capturedWizardState()).toMatchObject({ selectedPackage: 'added:bob/next-shop', demo: BOB });
        // The hint names only tools that work on a headless project: the block tools and
        // sync_storefront refuse one with no Edge Delivery storefront (projectSecurity.ts).
        expect(res.hint).not.toMatch(/list_blocks|sync_storefront/);
    });

    it('refuses a stack of the other kind, naming the stacks the demo has', async () => {
        const res = await toolServer().call({ ...EDS, package: 'added:bob/next-shop' });

        expect(res.error).toBe('"Bob" is a headless demo and has no "eds-paas" storefront.');
        expect(res.validStacksForPackage).toContain('headless-paas');
        expect(res.validStacksForPackage).not.toContain('eds-paas');
        expect(executeProjectCreation).not.toHaveBeenCalled();
    });

    it('refuses an id nobody remembers, listing the shipped and the added ids', async () => {
        const res = await toolServer().call({ ...EDS, package: 'added:nobody/x' });

        expect(res.error).toBe('Unknown added demo: added:nobody/x');
        expect(res.validPackages).toEqual(['citisignal', 'added:robin/isle5-demo', 'added:bob/next-shop']);
    });

    it('lists the added ids beside the shipped ones for an unknown shipped id too', async () => {
        const res = await toolServer().call({ ...EDS, package: 'nope' });
        expect(res.validPackages).toEqual(['citisignal', 'added:robin/isle5-demo', 'added:bob/next-shop']);
    });
});

describe('create_project — from a link', () => {
    it('reads the link, adds the demo, then builds on the remembered row, which reads from the link', async () => {
        mockRow.mockResolvedValue({ demo: ROBIN, read: { fullName: 'robin/isle5-demo' }, warnings: [] });
        mockAdd.mockResolvedValue({ success: true, result: { demo: ROBIN } });

        const { package: _omitted, ...rest } = EDS;
        const res = await toolServer().call({ ...rest, link: 'https://main--isle5-demo--robin.aem.live' });

        expect(mockRow).toHaveBeenCalledWith(expect.anything(), { link: 'https://main--isle5-demo--robin.aem.live' });
        expect(mockAdd).toHaveBeenCalledWith(expect.anything(), { demo: ROBIN });
        expect(res.created).toBe(true);
        expect(storefrontSetup.mock.calls[0][1]).toMatchObject({
            selectedPackage: 'added:robin/isle5-demo',
            demo: ROBIN,
            edsConfig: { templateOwner: 'robin', templateRepo: 'isle5-demo' },
        });
    });

    it('passes the probe refusal through and creates nothing', async () => {
        mockRow.mockResolvedValue({ error: { error: 'This repository is not a storefront we can build on.' } });
        const { package: _omitted, ...rest } = EDS;

        const res = await toolServer().call({ ...rest, link: 'https://github.com/robin/notes' });

        expect(res).toEqual({ error: 'This repository is not a storefront we can build on.' });
        expect(mockAdd).not.toHaveBeenCalled();
        expect(executeProjectCreation).not.toHaveBeenCalled();
    });

    it('still requires a package or a link', async () => {
        const { package: _omitted, ...rest } = EDS;
        const res = await toolServer().call(rest);
        expect(res.error).toMatch(/package \(or link\)/);
    });
});

describe("create_project — an added demo's Commerce endpoint (EDS-22)", () => {
    const SHARER_ENDPOINT = 'https://na1-sandbox.api.commerce.example/tenant/graphql';
    const PERSON_B = makeAddedDemo({
        source: { owner: 'org-e', repo: 'tailspin' },
        configDefaults: { ACCS_GRAPHQL_ENDPOINT: SHARER_ENDPOINT },
    });

    beforeEach(() => mockRead.mockReturnValue([PERSON_B]));

    it("needs no accsEndpoint when the demo's row names the instance, and records it on the backend", async () => {
        const res = await toolServer().call({ ...EDS, stack: 'eds-accs', package: 'added:org-e/tailspin' });

        expect(res.created).toBe(true);
        expect(capturedWizardState().edsConfig).toMatchObject({ accsEndpoint: SHARER_ENDPOINT });
        expect(capturedWizardState().componentConfigs).toStrictEqual({
            'adobe-commerce-accs': { ACCS_GRAPHQL_ENDPOINT: SHARER_ENDPOINT },
        });
    });

    it('an accsEndpoint the caller passes still wins over the row', async () => {
        await toolServer().call({
            ...EDS,
            stack: 'eds-accs',
            package: 'added:org-e/tailspin',
            accsEndpoint: 'https://mine.example/graphql',
        });

        expect(capturedWizardState().edsConfig).toMatchObject({ accsEndpoint: 'https://mine.example/graphql' });
    });
});
