/**
 * Block Collection Helpers — blocks already in the storefront that are the library's (EDS-136).
 *
 * A creation that stopped after the block copy and ran again found every block already
 * in the repository, copied nothing, and recorded the library with no blocks, so the
 * library could not be removed later. A block folder already in the storefront whose
 * files are byte-identical to the library's copy is the library's: same blob shas,
 * same paths. Not one the template ships, and not one an earlier library in the run
 * claims: those stay as they were.
 *
 * What these read is the record the run hands back (`libraryVersions`) and the tree
 * handed to `commitTreeToBranch`.
 */

import { installBlockCollections } from '@/features/eds/services/blockCollectionHelpers';
import type { BlockLibraryEntry } from '@/features/eds/services/blockCollectionHelpers';
import { gitBlobSha, removeBlockLibraryFiles } from '@/features/eds/services/blockLibraryRemoval';
import type { AddonSource } from '@/types/demoPackages';
import type { Logger } from '@/types/logger';
import {
    createBlockFileEntries,
    primeCommitPath,
    setupBlockCollectionMocks,
    type MockGithubFileOps,
} from './blockCollectionHelpers.testUtils';

const SOURCE_A: AddonSource = { owner: 'lib-owner', repo: 'lib-a', branch: 'main' };
const SOURCE_B: AddonSource = { owner: 'lib-owner', repo: 'lib-b', branch: 'main' };
const LIB_A: BlockLibraryEntry = { source: SOURCE_A, name: 'Library A' };
const LIB_B: BlockLibraryEntry = { source: SOURCE_B, name: 'Library B' };

/** One file of one block, at a given blob sha. */
const file = (blockId: string, sha: string, name = `${blockId}.js`) => ({
    path: `blocks/${blockId}/${name}`,
    mode: '100644',
    type: 'blob' as const,
    sha,
});

describe("installBlockCollections — blocks already there that are the library's (EDS-136)", () => {
    let mockGithubFileOps: MockGithubFileOps;
    let mockLogger: jest.Mocked<Logger>;

    beforeEach(() => {
        jest.clearAllMocks();
        ({ mockLogger, mockGithubFileOps } = setupBlockCollectionMocks());
        primeCommitPath(mockGithubFileOps);
        mockGithubFileOps.getBranchInfo.mockResolvedValue({
            treeSha: 't',
            commitSha: 'source-commit',
        });
    });

    function install(libraries: BlockLibraryEntry[], templateBlockIds: string[] = []) {
        return installBlockCollections(
            mockGithubFileOps,
            'dest-owner',
            'dest-repo',
            libraries,
            mockLogger,
            undefined,
            { templateBlockIds: new Set(templateBlockIds) }
        );
    }

    it('records every block of a retry that found them all already there, byte for byte', async () => {
        const blocks = createBlockFileEntries(['hero-cta', 'newsletter']);
        mockGithubFileOps.listRepoFiles
            .mockResolvedValueOnce(blocks) // the storefront: the first run's copy
            .mockResolvedValueOnce(blocks); // the library

        const result = await install([LIB_A]);

        expect(mockGithubFileOps.commitTreeToBranch).not.toHaveBeenCalled();
        expect(result.success).toBe(true);
        expect(result.libraryVersions).toEqual([
            {
                name: 'Library A',
                source: SOURCE_A,
                commitSha: 'source-commit',
                blockIds: ['hero-cta', 'newsletter'],
            },
        ]);
    });

    it('records the blocks it copied and the ones already there together', async () => {
        mockGithubFileOps.listRepoFiles
            .mockResolvedValueOnce(createBlockFileEntries(['hero-cta']))
            .mockResolvedValueOnce(createBlockFileEntries(['hero-cta', 'newsletter']));

        const result = await install([LIB_A]);

        const tree = mockGithubFileOps.commitTreeToBranch.mock.calls[0][3];
        expect(tree.map((e) => e.path)).toEqual(['blocks/newsletter/newsletter.js']);
        expect(result.blockIds).toEqual(['newsletter']);
        expect(result.libraryVersions?.[0].blockIds).toEqual(['hero-cta', 'newsletter']);
    });

    it("leaves out a block whose files differ from the library's: it may be the SC's own", async () => {
        mockGithubFileOps.listRepoFiles
            .mockResolvedValueOnce([
                file('hero-cta', 'edited-sha'),
                ...createBlockFileEntries(['newsletter']),
            ])
            .mockResolvedValueOnce(createBlockFileEntries(['hero-cta', 'newsletter']));

        const result = await install([LIB_A]);

        expect(result.libraryVersions?.[0].blockIds).toEqual(['newsletter']);
    });

    it('leaves out a block folder holding a file the library does not have', async () => {
        mockGithubFileOps.listRepoFiles
            .mockResolvedValueOnce([
                ...createBlockFileEntries(['hero-cta']),
                file('hero-cta', 'x', 'notes.md'),
            ])
            .mockResolvedValueOnce(createBlockFileEntries(['hero-cta']));

        const result = await install([LIB_A]);

        expect(result.libraryVersions).toStrictEqual([]);
    });

    it('leaves out a block the template ships, even when it is identical', async () => {
        const blocks = createBlockFileEntries(['cards', 'hero-cta']);
        mockGithubFileOps.listRepoFiles.mockResolvedValueOnce(blocks).mockResolvedValueOnce(blocks);

        const result = await install([LIB_A], ['cards']);

        expect(result.libraryVersions?.[0].blockIds).toEqual(['hero-cta']);
    });

    it('gives a block two libraries have to the first one only, as the copy does', async () => {
        // Both libraries ship `tabs`; the storefront's copy is the SECOND library's.
        mockGithubFileOps.listRepoFiles
            .mockResolvedValueOnce([file('tabs', 'sha-b')])
            .mockResolvedValueOnce([file('tabs', 'sha-a')])
            .mockResolvedValueOnce([file('tabs', 'sha-b')]);

        const result = await install([LIB_A, LIB_B]);

        expect(result.libraryVersions).toStrictEqual([]);
    });

    it("claims nothing already there when the caller cannot name the template's blocks", async () => {
        const blocks = createBlockFileEntries(['hero-cta']);
        mockGithubFileOps.listRepoFiles.mockResolvedValueOnce(blocks).mockResolvedValueOnce(blocks);

        const result = await installBlockCollections(
            mockGithubFileOps,
            'dest-owner',
            'dest-repo',
            [LIB_A],
            mockLogger
        );

        expect(result.libraryVersions).toStrictEqual([]);
    });

    // The backlog item's own test: a retry records the blocks, then unticking the library removes
    // them. The record's proof and the removal's are the same comparison, run for real here.
    it('records blocks on a retry that the removal then takes out', async () => {
        const HERO = 'export default function hero() {}\n';
        const heroFile = {
            path: 'blocks/hero/hero.js',
            mode: '100644',
            type: 'blob' as const,
            sha: gitBlobSha(Buffer.from(HERO)),
        };
        mockGithubFileOps.listRepoFiles.mockResolvedValue([heroFile]); // the storefront and the library alike

        const result = await install([LIB_A]);
        const [version] = result.libraryVersions ?? [];
        const removal = await removeBlockLibraryFiles(
            {
                destOwner: 'dest-owner',
                destRepo: 'dest-repo',
                library: { ...version, addedEntries: undefined },
                sharedBlocks: new Map(),
            },
            {
                listRepoFiles: mockGithubFileOps.listRepoFiles,
                getFileContent: mockGithubFileOps.getFileContent,
                commitTreeToBranch: mockGithubFileOps.commitTreeToBranch,
                repoArchive: {
                    downloadRepoContents: jest
                        .fn()
                        .mockResolvedValue(
                            new Map([[heroFile.path, { data: Buffer.from(HERO), mode: '100644' }]])
                        ),
                },
            },
            mockLogger
        );

        expect(version.blockIds).toEqual(['hero']);
        expect(removal.removedBlockIds).toEqual(['hero']);
    });
});
