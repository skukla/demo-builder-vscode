/**
 * AddonUpdateChecker — what it hands the GitHub client and how each answer is read.
 *
 * The sibling suite drives the REAL githubApiClient through a fetch fake and pins
 * the results. This one mocks the client so the ARGUMENTS are the subject: which
 * branch is asked for per library, which libraries are refused before any request and which still get checked after
 * a sibling fails, what a failed or empty comparison turns into, and that a
 * throwing lookup costs only its own item.
 */

jest.mock('@/features/updates/services/githubApiClient', () => ({
    getLatestBranchCommit: jest.fn(),
    compareCommits: jest.fn(),
}));

jest.mock('@/features/updates/services/blockLibraryPlan', () => ({
    hasBlocksLeftBehind: jest.fn(),
    brandFilesOf: jest.fn(),
}));

import { makeCheckerSecrets, makeLibrary, makeProject } from './addonUpdateChecker.testUtils';
import { AddonUpdateChecker } from '@/features/updates/services/addonUpdateChecker';
import { brandFilesOf, hasBlocksLeftBehind } from '@/features/updates/services/blockLibraryPlan';
import { compareCommits, getLatestBranchCommit } from '@/features/updates/services/githubApiClient';
import type { InstalledBlockLibrary } from '@/types/blockLibraries';
import { createMockLogger } from '../../../helpers/loggerFake';

const mockGetLatestBranchCommit = getLatestBranchCommit as jest.Mock;
const mockCompareCommits = compareCommits as jest.Mock;
const mockHasBlocksLeftBehind = hasBlocksLeftBehind as jest.Mock;

const OLD = 'a'.repeat(40);
const NEW = 'b'.repeat(40);

let logger: ReturnType<typeof createMockLogger>;
let secrets: ReturnType<typeof makeCheckerSecrets>;
let checker: AddonUpdateChecker;

/** A library named `name`, sourced from acme/<name>, recorded at OLD. */
function library(
    name: string,
    overrides: Partial<InstalledBlockLibrary> = {}
): InstalledBlockLibrary {
    return makeLibrary({
        name,
        source: { owner: 'acme', repo: name, branch: 'main' },
        commitSha: OLD,
        ...overrides,
    });
}

beforeEach(() => {
    jest.clearAllMocks();
    logger = createMockLogger();
    secrets = makeCheckerSecrets();
    checker = new AddonUpdateChecker(secrets, logger);
    mockGetLatestBranchCommit.mockResolvedValue(NEW);
    mockCompareCommits.mockResolvedValue({ ahead_by: 3 });
});

describe('checkBlockLibraries', () => {
    it('an empty library list asks nothing', async () => {
        await expect(
            checker.checkBlockLibraries(makeProject({ installedBlockLibraries: [] }))
        ).resolves.toStrictEqual([]);

        expect(mockGetLatestBranchCommit).not.toHaveBeenCalled();
    });

    it("asks for each library's own branch and compares its recorded SHA against the answer", async () => {
        const blocks = library('blocks', {
            source: { owner: 'acme', repo: 'blocks', branch: 'develop' },
        });

        const results = await checker.checkBlockLibraries(
            makeProject({ installedBlockLibraries: [blocks] })
        );

        expect(mockGetLatestBranchCommit).toHaveBeenCalledWith(
            secrets,
            'acme',
            'blocks',
            'develop'
        );
        expect(mockCompareCommits).toHaveBeenCalledWith(secrets, 'acme', 'blocks', OLD, NEW);
        expect(results).toEqual([{ library: blocks, latestCommit: NEW, commitsBehind: 3 }]);
    });

    it.each([
        ['owner', { owner: '', repo: 'blocks', branch: 'main' }],
        ['repo', { owner: 'acme', repo: '', branch: 'main' }],
        ['branch', { owner: 'acme', repo: 'blocks', branch: '' }],
    ])(
        'a library missing its source %s is skipped, and the next one is still checked',
        async (_field, source) => {
            const broken = library('broken', { source });
            const fine = library('fine');

            const results = await checker.checkBlockLibraries(
                makeProject({ installedBlockLibraries: [broken, fine] })
            );

            expect(mockGetLatestBranchCommit).toHaveBeenCalledTimes(1);
            expect(mockGetLatestBranchCommit).toHaveBeenCalledWith(secrets, 'acme', 'fine', 'main');
            expect(results.map((r) => r.library.name)).toEqual(['fine']);
        }
    );

    it('a library whose branch cannot be read is skipped without a comparison', async () => {
        mockGetLatestBranchCommit.mockResolvedValue(null);

        const results = await checker.checkBlockLibraries(
            makeProject({ installedBlockLibraries: [library('blocks')] })
        );

        expect(results).toStrictEqual([]);
        expect(mockCompareCommits).not.toHaveBeenCalled();
    });

    it('a library already at the branch head is skipped without a comparison', async () => {
        mockGetLatestBranchCommit.mockResolvedValue(OLD);

        const results = await checker.checkBlockLibraries(
            makeProject({ installedBlockLibraries: [library('blocks')] })
        );

        expect(results).toStrictEqual([]);
        expect(mockCompareCommits).not.toHaveBeenCalled();
    });

    // EDS-91: updates used to move the record on and replace nothing.
    it('a library at the branch head is listed when its blocks are older than its record', async () => {
        mockGetLatestBranchCommit.mockResolvedValue(OLD);
        mockHasBlocksLeftBehind.mockResolvedValue(true);
        const blocks = library('blocks');
        const project = makeProject({ installedBlockLibraries: [blocks] });

        const results = await checker.checkBlockLibraries(project);

        expect(results).toEqual([{ library: blocks, latestCommit: OLD, commitsBehind: 0 }]);
        expect(mockHasBlocksLeftBehind).toHaveBeenCalledWith(project, blocks, OLD, { secrets, logger });
    });

    it.each([[true, 1], [false, 0]])(
        'when newer commits change no block file, older blocks in the storefront (%s) decide',
        async (older, listed) => {
            mockCompareCommits.mockResolvedValue({ ahead_by: 1, files: [{ filename: 'README.md' }] });
            mockHasBlocksLeftBehind.mockResolvedValue(older);

            const results = await checker.checkBlockLibraries(makeProject({ installedBlockLibraries: [library('blocks')] }));

            expect(results).toHaveLength(listed);
        },
    );

    it('newer commits that change only one of the brand\'s own files are an update (EDS-113)', async () => {
        const theme = 'styles/acme.css';
        mockCompareCommits.mockResolvedValue({ ahead_by: 1, files: [{ filename: theme }] });
        jest.mocked(brandFilesOf).mockReturnValueOnce({
            source: { owner: 'acme', repo: 'blocks', branch: 'main' },
            files: [{ from: theme, to: theme }],
        });

        const results = await checker.checkBlockLibraries(makeProject({ installedBlockLibraries: [library('blocks')] }));

        expect(results).toHaveLength(1);
        expect(mockHasBlocksLeftBehind).not.toHaveBeenCalled();
    });

    it('a library with newer blocks is listed without reading the storefront', async () => {
        await checker.checkBlockLibraries(makeProject({ installedBlockLibraries: [library('blocks')] }));

        expect(mockHasBlocksLeftBehind).not.toHaveBeenCalled();
    });

    it('a library behind whose comparison fails is still listed, zero commits behind', async () => {
        mockCompareCommits.mockResolvedValue(null);
        const blocks = library('blocks');

        const results = await checker.checkBlockLibraries(
            makeProject({ installedBlockLibraries: [blocks] })
        );

        expect(results).toEqual([{ library: blocks, latestCommit: NEW, commitsBehind: 0 }]);
    });

    it('a throwing lookup costs only its own library', async () => {
        mockGetLatestBranchCommit
            .mockRejectedValueOnce(new Error('socket hang up'))
            .mockResolvedValueOnce(NEW);
        const fine = library('fine');

        const results = await checker.checkBlockLibraries(
            makeProject({ installedBlockLibraries: [library('broken'), fine] })
        );

        expect(results).toEqual([{ library: fine, latestCommit: NEW, commitsBehind: 3 }]);
        expect(logger.warn).toHaveBeenCalledTimes(1);
    });
});
