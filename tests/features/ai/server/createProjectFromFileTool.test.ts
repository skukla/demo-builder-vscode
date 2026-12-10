/**
 * create_project_from_file — start a project from an exported project file.
 *
 * What is pinned is the CREATION WIRE: the `ProjectConfigSource` handed to
 * `buildProjectConfig` (the wizard's own assembler) and the payload handed to
 * storefront setup. PL-56d asked for exactly that — asserting the answer alone
 * would test the mocks, and the defect this exists to prevent is a file whose
 * integrations, mesh or settings are silently dropped on the way in.
 *
 * The files are REAL files in a temp directory, read through the real
 * `readProjectFile`. The v1 fixture is the shape `createExportSettings` writes
 * today (`SettingsFile`, typed below so the compiler checks it); the v2 fixture
 * is a `ProjectFile`.
 */

import AdmZip from 'adm-zip';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { COMPONENT_IDS } from '@/core/constants';
import type { ProjectFile } from '@/types/projectFile';
import type { SettingsFile } from '@/types/settingsFile';
import {
    authManager,
    buildProjectConfig,
    capturedWizardState,
    ctxFactory,
    defaultStorefrontSetup,
    executeProjectCreation,
    fakeServer,
    getGitHubServices,
    registerCreateProjectFromFileTool,
    storefrontSetup,
} from './createProjectTool.testUtils';

jest.mock('@/features/data-installer/services/recordedPack', () => ({
    ...jest.requireActual('@/features/data-installer/services/recordedPack'),
    checkRecordedPack: jest.fn(),
}));
import { checkRecordedPack } from '@/features/data-installer/services/recordedPack';

const mockedCheck = checkRecordedPack as jest.MockedFunction<typeof checkRecordedPack>;

const TOOL = 'create_project_from_file';

/** What Export writes today: version 1, no `kind`. */
const V1_HEADLESS: SettingsFile = {
    version: 1,
    exportedAt: '2026-10-03T00:00:00.000Z',
    source: { project: 'sent-demo', extension: '1.0.0' },
    selectedPackage: 'citisignal',
    selectedStack: 'headless-paas',
    selectedAddons: ['adobe-commerce-aco'],
    selections: {
        frontend: 'headless',
        backend: 'adobe-commerce-paas',
        dependencies: [COMPONENT_IDS.HEADLESS_COMMERCE_MESH],
        appBuilder: ['erp-sync', 'owner-custom-app'],
    },
    configs: {
        headless: { ADOBE_COMMERCE_URL: 'https://shop.example', ADOBE_CATALOG_API_KEY: 'leaked' },
    },
    adobe: { orgId: 'sender-org', projectId: 'sender-project', workspaceId: 'sender-ws' },
    appBuilderComponentSources: { 'owner-custom-app': { owner: 'owner', repo: 'custom-app' } },
    componentApiPicks: { 'erp-sync': ['CCAPI'] },
};

const V2_EDS: ProjectFile = {
    kind: 'project',
    version: 2,
    exportedAt: '2026-10-03T00:00:00.000Z',
    source: {
        project: 'sent-storefront',
        extension: '1.0.0',
        storefront: { githubRepo: 'sender/their-repo', daLiveOrg: 'sender', daLiveSite: 'theirs' },
    },
    title: 'Sent Storefront',
    selectedPackage: 'citisignal',
    selectedStack: 'eds-accs',
    selectedBlockLibraries: ['isle5'],
    customBlockLibraries: [{ name: 'Mine', source: { owner: 'me', repo: 'blocks', branch: 'main' } }],
    configs: {
        'adobe-commerce-accs': { ACCS_GRAPHQL_ENDPOINT: 'https://accs.example/graphql' },
    },
    datapack: { name: 'acme-demo-1a2b3c', version: '20261029-183000', store: 'library' as const, origin: { name: 'citisignal', version: '1.2.0', store: 'installer' as const } },
};

let dir: string;

function write(name: string, content: unknown): string {
    const file = path.join(dir, name);
    fs.writeFileSync(file, typeof content === 'string' ? content : JSON.stringify(content));
    return file;
}

function toolServer() {
    const server = fakeServer(TOOL);
    registerCreateProjectFromFileTool(server, ctxFactory);
    return server;
}

beforeEach(() => {
    jest.clearAllMocks();
    mockedCheck.mockResolvedValue({ verdict: 'unknown' });
    defaultStorefrontSetup();
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'project-file-'));
});

afterEach(() => {
    fs.rmSync(dir, { recursive: true, force: true });
});

describe('create_project_from_file — the file is checked before anything is created', () => {
    const refusals: Array<[string, () => Record<string, unknown>, RegExp]> = [
        ['a relative path', () => ({ filePath: 'demo.json' }), /absolute path/],
        ['a path with nothing at it', () => ({ filePath: path.join(dir, 'gone.json') }), /No file at/],
        ['a folder', () => ({ filePath: dir }), /not a file/],
        ['text that is not JSON', () => ({ filePath: write('bad.json', '{nope') }), /couldn't be read/],
        [
            'JSON that is not a project file',
            () => ({ filePath: write('other.json', { hello: 'world' }) }),
            /doesn't appear to be a Demo Builder project file/,
        ],
        [
            'a project file that names no stack',
            () => ({ filePath: write('nostack.json', { ...V1_HEADLESS, selectedStack: undefined }) }),
            /names no stack/,
        ],
        [
            'a project file that names no package',
            () => ({ filePath: write('nopkg.json', { ...V1_HEADLESS, selectedPackage: undefined }) }),
            /names no demo package/,
        ],
    ];

    it.each(refusals)('refuses %s', async (_label, args, message) => {
        const res = await toolServer().call({ projectName: 'new-demo', confirm: true, ...args() });

        expect(res.error).toMatch(message);
        expect(buildProjectConfig).not.toHaveBeenCalled();
        expect(executeProjectCreation).not.toHaveBeenCalled();
        // AI-89: the window used to say "done" after each of these.
        expect(await toolServer().outcome({ projectName: 'new-demo', confirm: true, ...args() })).toMatchObject({
            kind: 'failed',
            said: "The project's file can't be used.",
        });
    });

    it('refuses a file over the size cap without parsing it', async () => {
        const filePath = write('huge.json', 'x'.repeat(1024 * 1024 + 1));

        const res = await toolServer().call({ projectName: 'new-demo', filePath, confirm: true });

        expect(res.error).toMatch(/too large/);
        expect(executeProjectCreation).not.toHaveBeenCalled();
    });

    it('requires a project name and a file path', async () => {
        expect((await toolServer().call({ confirm: true })).error).toMatch(/projectName and filePath/);
    });

    it('requires confirm:true, and says what the file would create before it does', async () => {
        const filePath = write('demo.json', V1_HEADLESS);

        const res = await toolServer().call({ projectName: 'new-demo', filePath });

        expect(res.error).toMatch(/confirm:true/);
        expect(res.wouldCreate).toEqual({
            package: 'citisignal',
            stack: 'headless-paas',
            integrations: ['erp-sync', 'owner-custom-app', COMPONENT_IDS.HEADLESS_COMMERCE_MESH],
            addons: ['adobe-commerce-aco'],
        });
        expect(executeProjectCreation).not.toHaveBeenCalled();
    });
});

describe('create_project_from_file — a headless file reaches creation whole', () => {
    async function create() {
        const filePath = write('demo.project.demo-builder.json', V1_HEADLESS);
        return toolServer().call({ projectName: 'new-demo', filePath, confirm: true });
    }

    it('creates through the same assembler and executor create_project uses', async () => {
        const res = await create();

        expect(res).toMatchObject({ created: true, name: 'new-demo' });
        expect(buildProjectConfig).toHaveBeenCalledTimes(1);
        expect(executeProjectCreation).toHaveBeenCalledWith(
            expect.anything(),
            { projectName: 'assembled' },
            expect.any(AbortSignal),
        );
    });

    it('hands creation the integrations, the mesh, the custom sources and the API picks', async () => {
        await create();

        const state = capturedWizardState();
        expect(state.selectedAppBuilderComponents).toEqual([
            'erp-sync',
            'owner-custom-app',
            COMPONENT_IDS.HEADLESS_COMMERCE_MESH,
        ]);
        expect(state.appBuilderComponentSources).toEqual({
            'owner-custom-app': { owner: 'owner', repo: 'custom-app' },
        });
        expect(state.selectedConsoleApis).toEqual({ 'erp-sync': ['CCAPI'] });
    });

    it('hands creation the package, stack, addons and settings — and never a credential', async () => {
        await create();

        const state = capturedWizardState();
        expect(state).toMatchObject({
            projectName: 'new-demo',
            selectedPackage: 'citisignal',
            selectedStack: 'headless-paas',
            selectedAddons: ['adobe-commerce-aco'],
        });
        expect(state.componentConfigs).toEqual({
            headless: { ADOBE_COMMERCE_URL: 'https://shop.example' },
        });
    });

    it("uses the RECEIVER's Adobe workspace, never the one the file was exported from", async () => {
        await create();

        const state = capturedWizardState();
        expect(state.adobeWorkspace).toMatchObject({ id: 'ws-1' });
        expect(state.adobeOrg).toMatchObject({ id: 'org-1' });
        expect(JSON.stringify(state)).not.toContain('sender-ws');
    });

    it("refuses, naming what to select, when no workspace is chosen — never falls back to the file's (F280)", async () => {
        authManager.getCurrentWorkspace.mockResolvedValueOnce(undefined);

        const res = await create();

        expect(JSON.stringify(res)).toMatch(/select_project → select_workspace/);
        expect(JSON.stringify(res)).not.toContain('sender-ws');
        expect(executeProjectCreation).not.toHaveBeenCalled();
    });

    it('hands off to Adobe sign-in when the file names integrations and Adobe is signed out', async () => {
        authManager.isAuthenticated.mockResolvedValueOnce(false);

        expect(await create()).toMatchObject({ needsAuth: 'adobe' });
        expect(executeProjectCreation).not.toHaveBeenCalled();
    });

    it('says what came from the file, what did not, and which credentials are still needed', async () => {
        const res = await create();

        expect(res.fromFile).toEqual({
            sourceProject: 'sent-demo',
            migratedFromVersion: 1,
            applied: ['package', 'stack', 'settings', 'addons', 'integrations'],
            notApplied: [
                {
                    field: 'adobe',
                    why: 'The project is created in the Adobe workspace you have selected, not the one it was exported from.',
                },
            ],
        });
        // The addon's key and the mesh's key, read from components.json. The stack's
        // own components are not resolvable here: the shared stub knows only the
        // EDS stacks (see the EDS suite below for a backend's key).
        expect(res.stillNeeded.credentials).toEqual([
            { component: COMPONENT_IDS.HEADLESS_COMMERCE_MESH, key: 'ADOBE_CATALOG_API_KEY' },
            { component: 'adobe-commerce-aco', key: 'ACO_API_KEY' },
        ]);
    });
});

describe('create_project_from_file — an Edge Delivery file', () => {
    const RECEIVER = { repoName: 'my-repo', daLiveOrg: 'me', daLiveSite: 'mine' };

    async function create(extra: Record<string, unknown> = RECEIVER) {
        const filePath = write('storefront.project.demo-builder.json', V2_EDS);
        return toolServer().call({ projectName: 'new-storefront', filePath, confirm: true, ...extra });
    }

    it("asks for the receiver's own repository and site, and creates nothing without them", async () => {
        const res = await create({});

        expect(res.missing).toEqual(['repoName', 'daLiveOrg', 'daLiveSite']);
        expect(storefrontSetup).not.toHaveBeenCalled();
    });

    it("provisions the RECEIVER's repository and site, never the sender's", async () => {
        await create();

        const payload = storefrontSetup.mock.calls[0][1];
        expect(payload.edsConfig).toMatchObject({
            repoName: 'my-repo',
            githubOwner: 'steve',
            daLiveOrg: 'me',
            daLiveSite: 'mine',
        });
        expect(JSON.stringify(payload)).not.toContain('their-repo');
    });

    it('takes the Commerce endpoint from the file when the call names none', async () => {
        await create();

        // accsHost is the field creation reads; storefront setup reads no endpoint.
        expect(capturedWizardState().edsConfig.accsHost).toBe('https://accs.example/graphql');
    });

    it('hands storefront setup the block libraries and settings the file names', async () => {
        await create();

        expect(storefrontSetup.mock.calls[0][1]).toMatchObject({
            selectedBlockLibraries: ['isle5'],
            customBlockLibraries: V2_EDS.customBlockLibraries,
            componentConfigs: V2_EDS.configs,
        });
    });

    it('hands creation the block libraries, the datapack and the settings', async () => {
        await create();

        const state = capturedWizardState();
        expect(state.selectedBlockLibraries).toEqual(['isle5']);
        expect(state.customBlockLibraries).toEqual(V2_EDS.customBlockLibraries);
        // Whole: a library pack read back as a Data Installer one could not be installed.
        expect(state.datapack).toEqual({ name: 'acme-demo-1a2b3c', version: '20261029-183000', store: 'library' as const, origin: { name: 'citisignal', version: '1.2.0', store: 'installer' as const } });
        expect(state.componentConfigs).toEqual(V2_EDS.configs);
    });

    it('hands off to GitHub sign-in rather than assuming the file proves one', async () => {
        (getGitHubServices as jest.Mock).mockReturnValueOnce({
            tokenService: { validateToken: jest.fn(async () => ({ valid: false })) },
        });

        expect(await create()).toMatchObject({ needsAuth: 'github' });
        expect(storefrontSetup).not.toHaveBeenCalled();
    });

    // AI-85: files hold no prompts now. One exported before that does, and still imports.
    it('imports an older file that holds prompts, and says they were left out', async () => {
        const older = { ...V2_EDS, aiPrompts: [{ id: 'p', title: 'Theirs', prompt: 'p' }] };
        const filePath = write('older.project.demo-builder.json', older);

        const res = await toolServer().call({ projectName: 'new-storefront', filePath, confirm: true, ...RECEIVER });

        expect(res).toMatchObject({ created: true });
        expect(res.fromFile.notApplied.map((n: { field: string }) => n.field)).toEqual(['title', 'aiPrompts']);
    });

    it('names the backend credential the new project still needs, and what it left out', async () => {
        const res = await create();

        expect(res).toMatchObject({ created: true, name: 'new-storefront' });
        expect(res.stillNeeded.credentials).toStrictEqual([]);
        expect(res.fromFile.applied).toEqual([
            'package',
            'stack',
            'settings',
            'block libraries',
            'datapack',
        ]);
        expect(res.fromFile.notApplied.map((n: { field: string }) => n.field)).toEqual(['title']);
        expect(res.fromFile.migratedFromVersion).toBeUndefined();
    });
});

describe('create_project_from_file — the registered schema', () => {
    it('declares the sign-ins creation can need, and that it writes', () => {
        const def = toolServer().definitionOf();

        expect(def.needsAuth).toEqual(['github', 'dalive']);
        expect(def.annotations).toEqual({ readOnlyHint: false, destructiveHint: false });
    });
});

// Step 07: the answer says plainly what happens to a pack that can't be read, before and after
// confirm, from the same check the build acts on.
describe('create_project_from_file — the datapack, said plainly', () => {
    const FALLBACK_NOTE = "The acme-demo-1a2b3c pack this project uses can't be read: its owner has deleted it or not shared it. You can continue with CitiSignal, the pack it was made from; their changes won't be included.";

    beforeEach(() => {
        mockedCheck.mockResolvedValue({
            verdict: 'fallback',
            pack: { name: 'citisignal', version: '1.2.0', store: 'installer' },
            displayName: 'CitiSignal',
            note: FALLBACK_NOTE,
        });
    });

    it('says it before confirm, having asked about the pack the file names', async () => {
        const filePath = write('storefront.project.demo-builder.json', V2_EDS);

        const res = await toolServer().call({ projectName: 'new-storefront', filePath, repoName: 'r', daLiveOrg: 'o', daLiveSite: 's' });

        expect(mockedCheck).toHaveBeenCalledWith(expect.anything(), V2_EDS.datapack);
        expect(res.datapackNote).toBe(FALLBACK_NOTE);
        expect(executeProjectCreation).not.toHaveBeenCalled();
    });

    it("says nothing when the file names no datapack, and asks nothing", async () => {
        const filePath = write('demo.json', V1_HEADLESS);

        const res = await toolServer().call({ projectName: 'new-demo', filePath });

        expect(res).not.toHaveProperty('datapackNote');
        expect(mockedCheck).not.toHaveBeenCalled();
    });
});

// EDS-72: Import from File's agent door takes a demo bundle and creates the PROJECT from it,
// through the same storefront setup the wizard runs: no template repository, no card.
describe('create_project_from_file — a demo bundle', () => {
    const RECEIVER = { repoName: 'my-repo', daLiveOrg: 'me', daLiveSite: 'mine' };

    function bundle(parts: { setup?: ProjectFile; storefront?: boolean } = { setup: V2_EDS, storefront: true }): string {
        const zip = new AdmZip();
        if (parts.setup) zip.addFile('sent-demo-bundle/setup.demo-builder.json', Buffer.from(JSON.stringify(parts.setup)));
        if (parts.storefront) {
            for (const name of ['scripts/scripts.js', '404.html', 'head.html']) {
                zip.addFile(`sent-demo-bundle/storefront/${name}`, Buffer.from('x'));
            }
        }
        const file = path.join(dir, 'sent-demo-bundle.zip');
        zip.writeZip(file);
        return file;
    }

    it('hands storefront setup the bundle and creation the import, with the setup decided as a file decides it', async () => {
        const filePath = bundle();

        const res = await toolServer().call({ projectName: 'new-storefront', filePath, confirm: true, ...RECEIVER });

        expect(res).toMatchObject({ created: true });
        const payload = storefrontSetup.mock.calls[0][1];
        expect(payload.edsConfig.bundleSource).toStrictEqual({ bundlePath: filePath });
        expect(payload.selectedPackage).toBe('citisignal');
        expect(capturedWizardState().importedFrom).toStrictEqual({
            bundleName: 'Sent Storefront',
            bundlePath: filePath,
            sourceRepository: 'sender/their-repo',
        });
        expect(capturedWizardState().selectedBlockLibraries).toEqual(['isle5']);
    });

    it("records the commit setup pushed the bundle's files as, for Reset", async () => {
        storefrontSetup.mockImplementation(async (ctx: { sendMessage: (t: string, d?: unknown) => Promise<void> }) => {
            await ctx.sendMessage('storefront-setup-complete', {
                message: 'Done',
                githubRepo: 'https://github.com/me/my-repo',
                bundleImport: { commit: 'import-commit' },
            });
            return { success: true };
        });

        await toolServer().call({ projectName: 'new-storefront', filePath: bundle(), confirm: true, ...RECEIVER });

        expect(capturedWizardState().edsConfig.bundleImport).toStrictEqual({ commit: 'import-commit' });
    });

    it('refuses a bundle with no setup, or with no storefront, before creating anything', async () => {
        const noSetup = await toolServer().call({ projectName: 'x', filePath: bundle({ storefront: true }), confirm: true, ...RECEIVER });
        expect(noSetup.error).toMatch(/no project setup/);

        const noStorefront = await toolServer().call({ projectName: 'x', filePath: bundle({ setup: V2_EDS }), confirm: true, ...RECEIVER });
        expect(noStorefront.error).toMatch(/no storefront/);

        expect(storefrontSetup).not.toHaveBeenCalled();
        expect(executeProjectCreation).not.toHaveBeenCalled();
    });

    it('CONTROL: a project file names no bundle', async () => {
        const filePath = write('storefront.project.demo-builder.json', V2_EDS);

        await toolServer().call({ projectName: 'new-storefront', filePath, confirm: true, ...RECEIVER });

        expect(storefrontSetup.mock.calls[0][1].edsConfig).not.toHaveProperty('bundleSource');
        expect(capturedWizardState()).not.toHaveProperty('importedFrom');
    });
});
