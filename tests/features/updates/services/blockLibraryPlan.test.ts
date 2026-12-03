/**
 * hasBlocksLeftBehind (EDS-91): the question the update check asks about a library recorded as up
 * to date. A yes offers an update, so it must be no for a project with nothing to replace; and it
 * must cost no request once an update has brought every block to the recorded commit.
 *
 * planLibraryUpdate: what it calls a block when Demo Builder's own fixes could not all be read.
 */

const fileOps = {
    listRepoFiles: jest.fn(),
    getBlobContent: jest.fn(),
    listCommitsTouching: jest.fn(),
};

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
jest.mock('@/features/eds/services/patches/shippedPatchLedger', () => ({
    readShippedPatches: jest.fn(async () => ({ live: [], retired: [], complete: true })),
}));

import { readShippedPatches } from '@/features/eds/services/patches/shippedPatchLedger';
import { hasBlocksLeftBehind, planLibraryUpdate } from '@/features/updates/services/blockLibraryPlan';
import { resolveStorefrontConfig } from '@/features/eds/services/reset/edsResetParams';
import type { InstalledBlockLibrary } from '@/types/blockLibraries';
import { createMockLogger } from '../../../helpers/loggerFake';
import { createMockProject } from '../../../helpers/projectFake';
import { createMockSecretStorage } from '../../../helpers/secretStorageFake';

const HERO = 'blocks/hero/hero.js';

function library(overrides: Partial<InstalledBlockLibrary> = {}): InstalledBlockLibrary {
    return {
        name: 'Acme Blocks',
        source: { owner: 'acme', repo: 'blocks', branch: 'main' },
        commitSha: 'new',
        blockIds: ['hero'],
        installedAt: '2026-01-01T00:00:00.000Z',
        ...overrides,
    };
}

function projectWith(githubRepo?: string) {
    return createMockProject({
        componentInstances: {
            'eds-storefront': {
                id: 'eds-storefront',
                name: 'EDS Storefront',
                status: 'ready',
                path: '/p',
                metadata: { githubRepo },
            },
        },
    });
}

const ask = (lib: InstalledBlockLibrary, project = projectWith('me/demo')) =>
    hasBlocksLeftBehind(project, lib, 'new', {
        secrets: createMockSecretStorage().secrets,
        logger: createMockLogger(),
    });

/** The storefront's hero, by the library commit it is from; `mine` is nobody's. */
function storefrontHero(from: string): void {
    fileOps.listRepoFiles.mockImplementation(async (owner: string, _repo: string, ref: string) => [
        { path: HERO, sha: owner === 'me' ? `hero-${from}` : `hero-${ref}` },
    ]);
}

beforeEach(() => {
    jest.clearAllMocks();
    fileOps.listCommitsTouching.mockResolvedValue(['new', 'old'].map((sha) => ({ sha, headline: 'feat' })));
    fileOps.getBlobContent.mockResolvedValue('hero');
});

describe('planLibraryUpdate', () => {
    it.each([
        ['changed', true],
        ['unverified', false],
    ])('calls a block that matches nothing %s when every fix was read: %s', async (reason, complete) => {
        jest.mocked(readShippedPatches).mockResolvedValueOnce({ live: [], retired: [], complete });
        storefrontHero('mine');

        const plan = await planLibraryUpdate(projectWith('me/demo'), library(), 'new', {
            secrets: createMockSecretStorage().secrets,
            logger: createMockLogger(),
        });

        expect(plan?.left).toEqual([{ id: 'hero', reason }]);
    });
});

describe('hasBlocksLeftBehind', () => {
    it('is true for an untouched block older than the record', async () => {
        storefrontHero('old');
        expect(await ask(library())).toBe(true);
    });

    it.each([
        ['every block is at the recorded commit', 'new'],
        ['the only older block is one the SC changed', 'mine'],
    ])('is false when %s', async (_case, from) => {
        storefrontHero(from);
        expect(await ask(library())).toBe(false);
    });

    it.each<[string, InstalledBlockLibrary, string | undefined]>([
        [
            'an update already brought every block there',
            library({ blocksCommit: 'new' }),
            'me/demo',
        ],
        ['the library copied no block', library({ blockIds: [] }), 'me/demo'],
        ['the project has no storefront repository', library(), undefined],
    ])('is false and reads nothing when %s', async (_case, lib, githubRepo) => {
        storefrontHero('old');

        expect(await ask(lib, projectWith(githubRepo))).toBe(false);
        expect(fileOps.listRepoFiles).not.toHaveBeenCalled();
    });

    // EDS-113. Bodea's theme is in the repository of its block library.
    it.each([['old', true], ['new', false]])(
        'still compares the brand\'s files of a library whose blocks are all there: theme %s is %s',
        async (theme, expected) => {
            const source = { owner: 'skukla', repo: 'bodea-source', branch: 'main' };
            const project = { ...projectWith('me/demo'), selectedPackage: 'bodea', selectedStack: 'eds-accs' };
            const files = resolveStorefrontConfig(project).brandAssets?.files.map(({ to }) => to) ?? [];
            expect(files).toContain('styles/bodea-theme.css');
            fileOps.listRepoFiles.mockImplementation(async (owner: string, _repo: string, ref: string) =>
                files.map((path) => ({ path, sha: `${path}-${owner === 'me' ? theme : ref}` })),
            );

            expect(await ask(library({ source, blocksCommit: 'new' }), project)).toBe(expected);
        },
    );
});
