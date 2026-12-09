/**
 * What a block library UPDATE does to the blocks a storefront already has.
 *
 * It leaves out a block folder the SC deleted, says so, adds nothing to the
 * storefront's Universal Editor files (EDS-71 step 6), and keeps the record of
 * what an older install added there (EDS-36). It gives an untouched block its new
 * version, in a commit before any new block's, and leaves one the SC changed
 * (EDS-91; which is which is `blockLibraryReplace.test.ts`'s).
 *
 * `installBlockCollections` is REAL here, as in blockLibraryInstall.test.ts:
 * the GitHub file-operations class is the fake, so what is asserted is the
 * content handed to the commit and the record saved on the project — not what
 * a mocked installer was told to say.
 */

const fileOps = {
    listRepoFiles: jest.fn(),
    getBranchInfo: jest.fn(),
    getBlobContent: jest.fn(),
    getFileContent: jest.fn(),
    commitTreeToBranch: jest.fn(),
    listCommitsTouching: jest.fn(),
    getBlobBase64: jest.fn(),
    treeCommits: { createBlob: jest.fn() },
};

// The newest release is read from GitHub; every library here is at its branch.
jest.mock('@/core/releases/componentRelease', () => ({
    ...jest.requireActual('@/core/releases/componentRelease'),
    refOfSource: jest.fn(async ({ branch }: { branch: string }) => ({ ref: branch })),
}));
// The patch ledgers are read from GitHub; none matters to these blocks.
jest.mock('@/features/eds/services/patches/shippedPatchLedger', () => ({
    readShippedPatches: jest.fn(async () => ({ live: [], retired: [], complete: true })),
}));
jest.mock('@/features/eds/services/github/githubFileOperations', () => ({
    GitHubFileOperations: class {
        constructor() {
            Object.assign(this, fileOps);
        }
    },
}));
jest.mock('@/features/eds/handlers/edsServiceCache', () => ({
    getGitHubServices: jest.fn(() => ({ tokenService: { getToken: jest.fn() } })),
}));

import { BRAND_ASSETS_MARKER_END, BRAND_ASSETS_MARKER_START } from '@/features/eds/services/brandAssetPublisher';
import type { GitHubTreeInput } from '@/features/eds/services/types';
import {
    applyBlockLibraryUpdateResolved,
    type UpdateContext,
} from '@/features/updates/services/updateCore';
import type { Project } from '@/types/base';
import type { InstalledBlockLibrary } from '@/types/blockLibraries';
import {
    createComponentDef,
    createDestComponentDef,
} from '../../../helpers/componentDefinitionFixtures';
import { createMockCommandExecutor } from '../../../helpers/commandExecutorFake';
import { createMockLogger } from '../../../helpers/loggerFake';
import { createMockProject } from '../../../helpers/projectFake';
import { createMockSecretStorage } from '../../../helpers/secretStorageFake';
import { createMockStateManager } from '../../../helpers/stateManagerFake';

const SOURCE = { owner: 'acme', repo: 'blocks', branch: 'main' };

/** The storefront's component-definition.json, indented with four spaces. */
const STOREFRONT_DEF = JSON.stringify(JSON.parse(createDestComponentDef()), null, 4);

const LIBRARY_DEF = createComponentDef([
    { title: 'Promo', id: 'promo' },
    { title: 'Quote', id: 'quote' },
]);

function record(): InstalledBlockLibrary {
    return {
        name: 'Acme Blocks',
        source: SOURCE,
        commitSha: 'old',
        blockIds: ['promo'],
        installedAt: '2026-01-01T00:00:00.000Z',
        // Creation added the promo entry; the SC has since deleted it and its folder.
        addedEntries: { definition: ['promo'], sectionFilter: [], filters: [], models: [] },
    };
}

function edsProject(lib: InstalledBlockLibrary): Project {
    return createMockProject({
        name: 'demo',
        path: '/p/demo',
        installedBlockLibraries: [lib],
        componentInstances: {
            'eds-storefront': {
                id: 'eds-storefront',
                name: 'EDS Storefront',
                status: 'ready',
                path: '/p/demo/components/eds-storefront',
                metadata: { githubRepo: 'me/demo-storefront' },
            },
        },
    });
}

function makeCtx() {
    return {
        secrets: createMockSecretStorage().secrets,
        extensionPath: '/ext',
        stateManager: createMockStateManager(),
        commandManager: createMockCommandExecutor(),
        logger: createMockLogger(),
    } satisfies UpdateContext;
}

beforeEach(() => {
    jest.clearAllMocks();
    fileOps.listRepoFiles.mockImplementation(async (owner: string) =>
        owner === 'me'
            ? [{ path: 'scripts/aem.js', sha: 'aem' }] // the SC deleted blocks/promo/ along with its entry
            : ['blocks/promo/promo.js', 'blocks/quote/quote.js'].map((path) => ({ path, sha: path })),
    );
    fileOps.getBranchInfo.mockResolvedValue({ commitSha: 'new', treeSha: 't' });
    fileOps.getBlobContent.mockResolvedValue('export default function() {}');
    fileOps.getFileContent.mockImplementation(async (owner: string, _repo: string, path: string) => {
        if (path !== 'component-definition.json') return null;
        const content = owner === 'me' ? STOREFRONT_DEF : LIBRARY_DEF;
        return { content, sha: 's', path, encoding: 'base64' };
    });
    // As the real one does: the caller looks at the head before anything is built on it.
    fileOps.commitTreeToBranch.mockImplementation(async (...args: unknown[]) => {
        await (args[5] as ((commit: string) => Promise<void>) | undefined)?.('head');
        return 'commit';
    });
    fileOps.listCommitsTouching.mockResolvedValue([]);
});

describe('applyBlockLibraryUpdateResolved — hand deletions (EDS-36)', () => {
    it('commits the new block folder and leaves the storefront\'s component-definition.json alone', async () => {
        // EDS-71 step 6: the DA.live block list no longer reads the file, and
        // Adobe deleted it from its templates, so an update adds nothing to it.
        const lib = record();
        const project = edsProject(lib);

        await applyBlockLibraryUpdateResolved({ project, library: lib, latestCommit: 'new' }, 'enabled', makeCtx());

        const tree = fileOps.commitTreeToBranch.mock.calls[0][3] as GitHubTreeInput[];
        expect(fileOps.commitTreeToBranch.mock.calls[0].slice(0, 3)).toEqual(['me', 'demo-storefront', 'main']);
        expect(tree.map((e) => e.path)).toEqual(['blocks/quote/quote.js']);
    });

    it('returns what it left out, so both surfaces can say so', async () => {
        const lib = record();

        const outcome = await applyBlockLibraryUpdateResolved(
            { project: edsProject(lib), library: lib, latestCommit: 'new' }, 'enabled', makeCtx(),
        );

        // The folder went with the entry, so the folder is what is named; its
        // entries are not considered at all.
        expect(outcome).toEqual({
            removedByHand: [{ library: 'Acme Blocks', file: 'block folder blocks/promo', id: 'promo' }],
            replaced: [],
            left: [],
            files: [],
            leftFiles: [],
        });
    });

    it('does not copy back the block folder the SC deleted', async () => {
        const lib = record();

        await applyBlockLibraryUpdateResolved(
            { project: edsProject(lib), library: lib, latestCommit: 'new' }, 'enabled', makeCtx(),
        );

        const tree = fileOps.commitTreeToBranch.mock.calls[0][3] as GitHubTreeInput[];
        expect(tree.map((e) => e.path).filter((path) => path.startsWith('blocks/'))).toEqual([
            'blocks/quote/quote.js',
        ]);
    });

    it('records the block it copied beside the ones copied before, so a later deletion stays deleted', async () => {
        const lib = record();
        const project = edsProject(lib);

        await applyBlockLibraryUpdateResolved({ project, library: lib, latestCommit: 'new' }, 'enabled', makeCtx());

        expect(project.installedBlockLibraries?.[0].blockIds).toEqual(['promo', 'quote']);
    });

    it('keeps the entries an older install recorded, unchanged, and saves the project', async () => {
        // A later uninstall still takes those entries out of a storefront that
        // has the file; nothing new is added to the record.
        const lib = record();
        const project = edsProject(lib);
        const ctx = makeCtx();

        await applyBlockLibraryUpdateResolved({ project, library: lib, latestCommit: 'new' }, 'enabled', ctx);

        expect(project.installedBlockLibraries?.[0].addedEntries).toEqual({
            definition: ['promo'], sectionFilter: [], filters: [], models: [],
        });
        expect(ctx.stateManager.saveProject).toHaveBeenCalledWith(project);
    });

    it('leaves nothing out and records nothing when sync is disabled', async () => {
        const lib = record();

        const outcome = await applyBlockLibraryUpdateResolved(
            { project: edsProject(lib), library: lib, latestCommit: 'new' }, 'disabled', makeCtx(),
        );

        expect(outcome).toStrictEqual({ removedByHand: [], replaced: [], left: [], files: [], leftFiles: [] });
        expect(fileOps.commitTreeToBranch).not.toHaveBeenCalled();
    });
});

describe('applyBlockLibraryUpdateResolved: the blocks the storefront has (EDS-91)', () => {
    const PROMO = 'blocks/promo/promo.js';
    const REPLACED = { path: PROMO, mode: '100644', type: 'blob', content: 'export default function() {}' };
    let storefrontPromo: string;
    let newBlocks: string[];

    beforeEach(() => {
        storefrontPromo = 'promo-old';
        newBlocks = [];
        fileOps.listRepoFiles.mockImplementation(async (owner: string, _repo: string, ref: string) => {
            if (owner === 'me') return [{ path: 'scripts/aem.js', sha: 'aem' }, { path: PROMO, sha: storefrontPromo }];
            if (ref === 'old') return [{ path: PROMO, sha: 'promo-old' }];
            return [{ path: PROMO, sha: 'promo-new' }, ...newBlocks.map((path) => ({ path, sha: path }))];
        });
    });

    const update = (lib: InstalledBlockLibrary, project = edsProject(lib), ctx = makeCtx()) =>
        applyBlockLibraryUpdateResolved({ project, library: lib, latestCommit: 'new' }, 'enabled', ctx);

    it('gives an untouched block its new version, in one commit of its own', async () => {
        const lib = record();

        const outcome = await update(lib);

        expect(outcome).toEqual({ removedByHand: [], replaced: ['promo'], left: [], files: [], leftFiles: [] });
        expect(fileOps.commitTreeToBranch.mock.calls).toEqual([
            ['me', 'demo-storefront', 'main', [REPLACED], 'chore: update Acme Blocks (1 block)', expect.any(Function)],
        ]);
        expect(fileOps.listRepoFiles).toHaveBeenCalledWith('me', 'demo-storefront', 'head');
        expect(lib).toMatchObject({ commitSha: 'new', blocksCommit: 'new' });
    });

    it('commits the new versions first, then the new blocks, each commit named for what it holds', async () => {
        newBlocks = ['blocks/quote/quote.js'];

        await update(record());

        const commits = fileOps.commitTreeToBranch.mock.calls.map((call) => [
            call[4],
            (call[3] as GitHubTreeInput[]).map((e) => e.path),
        ]);
        expect(commits).toEqual([
            ['chore: update Acme Blocks (1 block)', [PROMO]],
            ['chore: add Acme Blocks (1 blocks)', ['blocks/quote/quote.js']],
        ]);
    });

    it('copies an image as bytes, in a replaced block and in a new one', async () => {
        const images = ['blocks/promo/promo.png', 'blocks/quote/quote.png'];
        newBlocks = images;
        fileOps.getBlobBase64.mockImplementation(async (_owner: string, _repo: string, sha: string) => `bytes of ${sha}`);
        fileOps.treeCommits.createBlob.mockImplementation(async (_owner: string, _repo: string, bytes: string) => `blob: ${bytes}`);

        await update(record());

        const entries = fileOps.commitTreeToBranch.mock.calls.flatMap((call) => call[3] as GitHubTreeInput[]);
        expect(entries.filter(({ path }) => images.includes(path))).toEqual(
            images.map((path) => ({ path, mode: '100644', type: 'blob', sha: `blob: bytes of ${path}` })),
        );
        expect(fileOps.getBlobBase64).toHaveBeenCalledWith('acme', 'blocks', images[0]);
        expect(fileOps.treeCommits.createBlob).toHaveBeenCalledWith('me', 'demo-storefront', `bytes of ${images[0]}`);
    });

    it('says what it replaced, and keeps the old record, when the new blocks could not be added', async () => {
        newBlocks = ['blocks/quote/quote.js'];
        fileOps.commitTreeToBranch.mockResolvedValueOnce('commit').mockRejectedValueOnce(new Error('GitHub is down'));
        const lib = record();

        await expect(update(lib)).rejects.toMatchObject({
            plain: "Brought 1 block up to date, but could not add the library's new blocks. Try again to add them.",
            message: 'GitHub is down',
        });
        expect(lib).toMatchObject({ commitSha: 'old', blockIds: ['promo'] });
        expect(lib).not.toHaveProperty('blocksCommit');
    });

    it('writes nothing over a block the SC changed, names it, and still records the version', async () => {
        storefrontPromo = 'mine';
        const lib = record();

        const outcome = await update(lib);

        expect(outcome.left).toEqual([{ id: 'promo', reason: 'changed' }]);
        expect(fileOps.commitTreeToBranch).not.toHaveBeenCalled();
        expect(lib).toMatchObject({ commitSha: 'new', blocksCommit: 'new' });
    });

    it('does not record the blocks as brought up when one could not be compared, so the next check looks again', async () => {
        storefrontPromo = 'mine';
        fileOps.listCommitsTouching.mockRejectedValue(new Error('rate limit'));
        const lib = record();

        const outcome = await update(lib);

        expect(outcome.left).toEqual([{ id: 'promo', reason: 'unverified' }]);
        expect(lib.commitSha).toBe('new');
        expect(lib).not.toHaveProperty('blocksCommit');
    });

    it('stops, and records nothing, when the SC pushed an edit to the block in the meantime', async () => {
        const lib = record();
        const ctx = makeCtx();
        const answer = fileOps.listRepoFiles.getMockImplementation() as (...args: string[]) => Promise<unknown>;
        fileOps.listRepoFiles.mockImplementation(async (...args: string[]) => {
            if (args[2] === 'head') storefrontPromo = 'mine, just now';
            return answer(...args);
        });

        await expect(update(lib, edsProject(lib), ctx)).rejects.toThrow(
            'The storefront changed during the update, so nothing was changed. Try again.',
        );
        // Stopped inside the one commit it tried, before any block was added.
        expect(fileOps.commitTreeToBranch).toHaveBeenCalledTimes(1);
        expect(ctx.stateManager.saveProject).not.toHaveBeenCalled();
        expect(lib.commitSha).toBe('old');
    });

    it("says a library's repository is gone in the words an install of it uses", async () => {
        fileOps.listRepoFiles.mockImplementation(async (owner: string) => (owner === 'me' ? [{ path: PROMO, sha: 'x' }] : []));

        await expect(update(record())).rejects.toThrow(/^Its GitHub repository, acme\/blocks, can't be found/);
    });
});

describe('applyBlockLibraryUpdateResolved: the brand\'s own files (EDS-113)', () => {
    const THEME = 'styles/bodea-theme.css';
    // The brand's lines as the package ships them, the script with its nonce (EDS-122).
    const HEAD = '<link rel="stylesheet" href="/styles/bodea-theme.css">\n<script nonce="aem" type="module" src="/scripts/bodea-customer-group.js"></script>';

    /** A Bodea storefront, whose brand files and block library are in skukla/bodea-source. */
    const bodea = (lib: InstalledBlockLibrary): Project => ({
        ...edsProject(lib), selectedPackage: 'bodea', selectedStack: 'eds-accs',
    });
    const library = (): InstalledBlockLibrary => ({
        ...record(), name: 'Bodea Blocks', source: { owner: 'skukla', repo: 'bodea-source', branch: 'main' }, blockIds: [],
    });

    beforeEach(() => {
        // Every brand file is current but the theme.
        const others = ['scripts/bodea-customer-group.js', 'scripts/submit-json.js', 'data/guided-selling/bodea-rack-finder.json'];
        fileOps.listRepoFiles.mockImplementation(async (owner: string, _repo: string, ref: string) => [
            ...others.map((path) => ({ path, sha: path })),
            { path: THEME, sha: owner === 'me' || ref === 'old' ? 'theme-old' : 'theme-new' },
            ...(owner === 'me' ? [{ path: 'head.html', sha: 'head' }] : [{ path: 'blocks/promo/promo.js', sha: 'promo' }]),
        ]);
        fileOps.getBlobContent.mockImplementation(async (_owner: string, _repo: string, sha: string) => (sha === 'head' ? HEAD : `text of ${sha}`));
    });

    it('come with the library\'s update, in its commit, and are returned by name', async () => {
        const lib = library();
        const outcome = await applyBlockLibraryUpdateResolved(
            { project: bodea(lib), library: lib, latestCommit: 'new' }, 'enabled', makeCtx(),
        );

        expect(outcome).toMatchObject({ replaced: [], files: [THEME], leftFiles: [] });
        expect(fileOps.commitTreeToBranch.mock.calls[0].slice(3, 5)).toEqual([
            [{ path: THEME, mode: '100644', type: 'blob', content: 'text of theme-new' }],
            'chore: update Bodea Blocks (1 file)',
        ]);
    });

    // EDS-122: how an existing Bodea storefront gets the nonce its brand script was written without.
    it('give head.html\'s old brand script its nonce, in the same commit', async () => {
        const block = (lines: string) => `${BRAND_ASSETS_MARKER_START}\n${lines}\n${BRAND_ASSETS_MARKER_END}\n`;
        const old = block(HEAD.replace(' nonce="aem"', ''));
        fileOps.getBlobContent.mockImplementation(async (_o: string, _r: string, sha: string) => (sha === 'head' ? old : `text of ${sha}`));
        const lib = library();

        const outcome = await applyBlockLibraryUpdateResolved({ project: bodea(lib), library: lib, latestCommit: 'new' }, 'enabled', makeCtx());

        expect(outcome).toMatchObject({ files: [THEME, 'head.html'], leftFiles: [] });
        // The replacements' commit; the new blocks' own commit follows it.
        expect(fileOps.commitTreeToBranch.mock.calls[0][3]).toEqual([
            { path: THEME, mode: '100644', type: 'blob', content: 'text of theme-new' },
            { path: 'head.html', mode: '100644', type: 'blob', content: block(HEAD) },
        ]);
    });

    it('are not touched in an imported project, whose code is the sender\'s', async () => {
        const lib = library();
        const project: Project = { ...bodea(lib), importedFrom: { bundleName: 'demo.zip', commit: 'abc' } };

        const outcome = await applyBlockLibraryUpdateResolved({ project, library: lib, latestCommit: 'new' }, 'enabled', makeCtx());

        expect(outcome.files).toStrictEqual([]);
    });

    it('are not touched by another library\'s update', async () => {
        const lib = { ...library(), source: SOURCE };

        const outcome = await applyBlockLibraryUpdateResolved({ project: bodea(lib), library: lib, latestCommit: 'new' }, 'enabled', makeCtx());

        expect(outcome.files).toStrictEqual([]);
    });
});

describe('applyBlockLibraryUpdateResolved: the release a library moved to', () => {
    const toRelease = (project: Project, lib: InstalledBlockLibrary) => ({
        project,
        library: lib,
        latestCommit: 'new',
        version: '0.2.0',
    });

    it('records it on the library when the update runs', async () => {
        const lib = record();
        const project = edsProject(lib);
        const ctx = makeCtx();

        await applyBlockLibraryUpdateResolved(toRelease(project, lib), 'enabled', ctx);

        expect(project.installedBlockLibraries?.[0]).toMatchObject({ version: '0.2.0', commitSha: 'new' });
        expect(ctx.stateManager.saveProject).toHaveBeenCalledWith(project);
    });

    it('does not record it when sync is disabled: the library\'s files did not move', async () => {
        const lib = record();
        const project = edsProject(lib);

        await applyBlockLibraryUpdateResolved(toRelease(project, lib), 'disabled', makeCtx());

        expect(project.installedBlockLibraries?.[0]).not.toHaveProperty('version');
        expect(project.installedBlockLibraries?.[0].syncDisabledMarker).toBeDefined();
    });

    it('records none for a library that follows its branch', async () => {
        const lib = record();
        const project = edsProject(lib);

        await applyBlockLibraryUpdateResolved({ project, library: lib, latestCommit: 'new' }, 'enabled', makeCtx());

        expect(project.installedBlockLibraries?.[0]).not.toHaveProperty('version');
    });
});
