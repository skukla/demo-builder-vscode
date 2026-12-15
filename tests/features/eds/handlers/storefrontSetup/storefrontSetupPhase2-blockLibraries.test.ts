/**
 * executePhaseHelixConfig — which block libraries get installed, and what is
 * recorded about them.
 *
 * Two filters decide the list: a built-in library can be restricted to certain
 * demo packages (`onlyForPackages`), and a CUSTOM library is user-entered, so
 * its owner/repo is validated against GitHub's identifier rules before it is
 * used to build an API call. Everything downstream — the inspector entries, the
 * progress wording, the install records handed back for creation — is keyed off
 * that list, so these assert the list as it arrives at `installBlockCollections`.
 */

import {
    EDS_CONFIG,
    blockCollectionHelpers,
    blockLibraryLoader,
    executePhaseHelixConfig,
    inspectorHelpers,
    LIBRARY_HEAD_SHA,
    makeFileOps,
    makePhaseContext,
    makeRepoInfo,
    progressPushes,
    resetPhase2Mocks,
    servicesWith,
} from './storefrontSetupPhase2.testUtils';
import { createMockProject } from '../../../../helpers/projectFake';
import type { Project } from '@/types/base';
import type { CustomBlockLibrary } from '@/types/blockLibraries';

beforeEach(() => {
    resetPhase2Mocks();
});

const ISLE5_SOURCE = { owner: 'adobe', repo: 'isle5-blocks', branch: 'main' };

async function runPhase(
    options: Parameters<typeof executePhaseHelixConfig>[5],
    project: Project | null = null,
    fileOps = makeFileOps(),
) {
    const { context, sendMessage, saveProject } = makePhaseContext(project);
    const repoInfo = makeRepoInfo();
    await executePhaseHelixConfig(
        context,
        EDS_CONFIG,
        servicesWith(fileOps),
        repoInfo,
        new AbortController().signal,
        options,
    );
    return { repoInfo, fileOps, context, sendMessage, saveProject };
}

/** The library list as it reached the installer. */
const librariesInstalled = (): unknown =>
    blockCollectionHelpers.installBlockCollections.mock.calls[0]?.[3];

describe('executePhaseHelixConfig — built-in block libraries', () => {
    it('installs a selected library under its configured name', async () => {
        blockLibraryLoader.getBlockLibrarySource.mockReturnValue(ISLE5_SOURCE);
        blockLibraryLoader.getBlockLibraryName.mockReturnValue('Isle5 Blocks');

        const { fileOps } = await runPhase({ selectedBlockLibraries: ['isle5'], packageId: 'citisignal' });

        expect(blockLibraryLoader.isBlockLibraryAvailableForPackage).toHaveBeenCalledWith(
            'isle5',
            'citisignal',
        );
        expect(librariesInstalled()).toEqual([{ source: ISLE5_SOURCE, name: 'Isle5 Blocks' }]);
        expect(blockCollectionHelpers.installBlockCollections).toHaveBeenCalledWith(
            fileOps,
            'me',
            'shop',
            [{ source: ISLE5_SOURCE, name: 'Isle5 Blocks' }],
            expect.anything(),
            [],
            undefined, // no template named: nothing already there is claimed
        );
    });

    it('falls back to the library id when the catalog has no display name', async () => {
        blockLibraryLoader.getBlockLibrarySource.mockReturnValue(ISLE5_SOURCE);
        blockLibraryLoader.getBlockLibraryName.mockReturnValue('');

        await runPhase({ selectedBlockLibraries: ['isle5'] });

        expect(librariesInstalled()).toEqual([{ source: ISLE5_SOURCE, name: 'isle5' }]);
    });

    it('asks the catalog with an empty package id when the wizard picked no package', async () => {
        blockLibraryLoader.getBlockLibrarySource.mockReturnValue(ISLE5_SOURCE);

        await runPhase({ selectedBlockLibraries: ['isle5'] });

        expect(blockLibraryLoader.isBlockLibraryAvailableForPackage).toHaveBeenCalledWith(
            'isle5',
            '',
        );
    });

    it('drops a library that is not available for this demo package', async () => {
        blockLibraryLoader.isBlockLibraryAvailableForPackage.mockReturnValue(false);
        blockLibraryLoader.getBlockLibrarySource.mockReturnValue(ISLE5_SOURCE);

        await runPhase({ selectedBlockLibraries: ['isle5'], packageId: 'bodea' });

        expect(blockCollectionHelpers.installBlockCollections).not.toHaveBeenCalled();
        expect(blockLibraryLoader.getBlockLibrarySource).not.toHaveBeenCalled();
    });

    it('drops a library the catalog has no source for', async () => {
        blockLibraryLoader.getBlockLibrarySource.mockReturnValue(undefined);

        await runPhase({ selectedBlockLibraries: ['isle5'] });

        expect(blockCollectionHelpers.installBlockCollections).not.toHaveBeenCalled();
    });

    it('installs nothing when no libraries were selected', async () => {
        await runPhase({ selectedBlockLibraries: [] });

        expect(blockCollectionHelpers.installBlockCollections).not.toHaveBeenCalled();
        expect(blockLibraryLoader.isBlockLibraryAvailableForPackage).not.toHaveBeenCalled();
    });

    // EDS-119: an agent's create_project ticks nothing. The shared mock passes the selection
    // through, so this one test puts the real rule back to pin it at the call site.
    it("installs the package's native library when nothing was ticked: the agent's create", async () => {
        type Loader = typeof import('@/features/components/services/blockLibraryLoader');
        const loaderPath = '@/features/components/services/blockLibraryLoader';
        // Undone after the test by the config's restoreMocks.
        jest.spyOn(jest.requireMock<Loader>(loaderPath), 'projectBlockLibraries')
            .mockImplementation(jest.requireActual<Loader>(loaderPath).projectBlockLibraries);
        blockLibraryLoader.getBlockLibrarySource.mockImplementation((id: string) => ({ owner: 'o', repo: id, branch: 'main' }));
        blockLibraryLoader.getBlockLibraryName.mockImplementation((id: string) => id);

        await runPhase({ selectedBlockLibraries: [], packageId: 'bodea' });

        expect(librariesInstalled()).toEqual(expect.arrayContaining([
            { source: { owner: 'o', repo: 'bodea-blocks', branch: 'main' }, name: 'bodea-blocks' },
        ]));
    });

    it('installs nothing when the phase was handed no options at all', async () => {
        await runPhase(undefined);

        // Not merely "installed nothing": the selection defaults to an EMPTY
        // list, so the catalog is never consulted for a phantom library id.
        expect(blockLibraryLoader.isBlockLibraryAvailableForPackage).not.toHaveBeenCalled();
        expect(blockCollectionHelpers.installBlockCollections).not.toHaveBeenCalled();
    });
});

describe('executePhaseHelixConfig — custom block libraries', () => {
    const custom = (source: CustomBlockLibrary['source']): CustomBlockLibrary => ({
        name: 'Demo Team Blocks',
        source,
    });

    it('accepts single-character owner and repo names, which GitHub allows', async () => {
        const source = { owner: 'a', repo: 'b', branch: 'main' };

        await runPhase({ customBlockLibraries: [custom(source)] });

        expect(librariesInstalled()).toEqual([{ source, name: 'Demo Team Blocks' }]);
    });

    it('refuses a settings entry whose source has no owner field at all', async () => {
        // Custom libraries come from a user-edited VS Code setting, so the
        // compiler's guarantee does not reach this value: a hand-written entry
        // can omit `owner` entirely. The falsy guard is what catches that —
        // the identifier regex does NOT, because it stringifies undefined into
        // the perfectly valid-looking "undefined".
        const malformed = {
            name: 'Demo Team Blocks',
            source: { repo: 'blocks', branch: 'main' },
        } as unknown as CustomBlockLibrary;

        await runPhase({ customBlockLibraries: [malformed] });

        expect(blockCollectionHelpers.installBlockCollections).not.toHaveBeenCalled();
    });

    it('refuses a settings entry whose source has no repo field at all', async () => {
        const malformed = {
            name: 'Demo Team Blocks',
            source: { owner: 'demo-team', branch: 'main' },
        } as unknown as CustomBlockLibrary;

        await runPhase({ customBlockLibraries: [malformed] });

        expect(blockCollectionHelpers.installBlockCollections).not.toHaveBeenCalled();
    });

    it('accepts a well-formed owner/repo pair', async () => {
        const source = { owner: 'demo-team', repo: 'blocks.v2', branch: 'main' };

        await runPhase({ customBlockLibraries: [custom(source)] });

        expect(librariesInstalled()).toEqual([{ source, name: 'Demo Team Blocks' }]);
    });

    it.each([
        ['a missing owner', { owner: '', repo: 'blocks', branch: 'main' }],
        ['a missing repo', { owner: 'demo-team', repo: '', branch: 'main' }],
        ['an owner starting with a dot', { owner: '.demo', repo: 'blocks', branch: 'main' }],
        ['a repo ending in a hyphen', { owner: 'demo', repo: 'blocks-', branch: 'main' }],
        ['a repo with a slash in it', { owner: 'demo', repo: 'demo/blocks', branch: 'main' }],
    ])('refuses %s', async (_label, source) => {
        await runPhase({ customBlockLibraries: [custom(source)] });

        expect(blockCollectionHelpers.installBlockCollections).not.toHaveBeenCalled();
    });

    it('installs the valid ones alongside the built-ins and skips the rest', async () => {
        blockLibraryLoader.getBlockLibrarySource.mockReturnValue(ISLE5_SOURCE);
        blockLibraryLoader.getBlockLibraryName.mockReturnValue('Isle5 Blocks');
        const good = { owner: 'demo-team', repo: 'blocks', branch: 'main' };

        const { sendMessage } = await runPhase({
            selectedBlockLibraries: ['isle5'],
            customBlockLibraries: [
                custom(good),
                { name: 'Broken', source: { owner: '', repo: 'x', branch: 'main' } },
            ],
        });

        expect(librariesInstalled()).toEqual([
            { source: ISLE5_SOURCE, name: 'Isle5 Blocks' },
            { source: good, name: 'Demo Team Blocks' },
        ]);
        // Configure's name for the same job, the libraries it adds after it.
        expect(progressPushes(sendMessage)).toContainEqual({
            phase: 'storefront-code',
            message: 'Adding block libraries: Isle5 Blocks, Demo Team Blocks',
            progress: 28,
        });
    });

    it('names a single library the same way', async () => {
        const { sendMessage } = await runPhase({
            customBlockLibraries: [custom({ owner: 'demo-team', repo: 'blocks', branch: 'main' })],
        });

        expect(progressPushes(sendMessage)).toContainEqual({
            phase: 'storefront-code',
            message: 'Adding block libraries: Demo Team Blocks',
            progress: 28,
        });
    });
});

describe('executePhaseHelixConfig — inspector tagging', () => {
    it('hands the generated entries to the block install so both land in one commit', async () => {
        const entries = [{ path: 'scripts/inspector.js', content: '//', mode: '100644', type: 'blob' }];
        inspectorHelpers.generateInspectorTreeEntries.mockResolvedValue(entries);
        blockLibraryLoader.getBlockLibrarySource.mockReturnValue(ISLE5_SOURCE);

        const { fileOps } = await runPhase({
            selectedBlockLibraries: ['isle5'],
            packageId: 'citisignal',
        });

        expect(inspectorHelpers.generateInspectorTreeEntries).toHaveBeenCalledWith(
            fileOps,
            'me',
            'shop',
            'citisignal',
            expect.anything(),
        );
        expect(blockCollectionHelpers.installBlockCollections).toHaveBeenCalledWith(
            fileOps,
            'me',
            'shop',
            expect.anything(),
            expect.anything(),
            entries,
            undefined,
        );
    });

    it('installs tagging on its own when there are entries but no libraries', async () => {
        inspectorHelpers.generateInspectorTreeEntries.mockResolvedValue([
            { path: 'scripts/inspector.js', content: '//', mode: '100644', type: 'blob' },
        ]);

        const { fileOps, sendMessage } = await runPhase({ packageId: 'citisignal' });

        expect(inspectorHelpers.installInspectorTagging).toHaveBeenCalledWith(
            fileOps,
            'me',
            'shop',
            'citisignal',
            expect.anything(),
        );
        expect(progressPushes(sendMessage)).toContainEqual({
            phase: 'storefront-code',
            progress: 28,
        });
    });

    it('does not report tagging installed when the standalone install failed', async () => {
        inspectorHelpers.generateInspectorTreeEntries.mockResolvedValue([
            { path: 'scripts/inspector.js', content: '//', mode: '100644', type: 'blob' },
        ]);
        inspectorHelpers.installInspectorTagging.mockResolvedValue({
            success: false,
            error: 'no scripts.js',
        });

        const { sendMessage } = await runPhase({});

        expect(progressPushes(sendMessage)).not.toContainEqual(
            expect.objectContaining({ progress: 28 }),
        );
    });

    it('skips tagging entirely when generating the entries threw', async () => {
        inspectorHelpers.generateInspectorTreeEntries.mockRejectedValue(new Error('rate limited'));

        await runPhase({});

        expect(inspectorHelpers.installInspectorTagging).not.toHaveBeenCalled();
    });

    it('still installs blocks with an empty entry list when generating them threw', async () => {
        inspectorHelpers.generateInspectorTreeEntries.mockRejectedValue(new Error('rate limited'));
        blockLibraryLoader.getBlockLibrarySource.mockReturnValue(ISLE5_SOURCE);

        await runPhase({ selectedBlockLibraries: ['isle5'] });

        expect(blockCollectionHelpers.installBlockCollections).toHaveBeenCalledWith(
            expect.anything(),
            'me',
            'shop',
            expect.anything(),
            expect.anything(),
            [],
            undefined,
        );
    });
});

describe('executePhaseHelixConfig — what it records', () => {
    beforeEach(() => {
        blockLibraryLoader.getBlockLibrarySource.mockReturnValue(ISLE5_SOURCE);
        blockLibraryLoader.getBlockLibraryName.mockReturnValue('Isle5 Blocks');
    });

    it('records nothing when the install failed', async () => {
        blockCollectionHelpers.installBlockCollections.mockResolvedValue({
            success: false,
            blocksCount: 0,
            blockIds: [],
            error: 'source repo not found',
        });

        const { saveProject, repoInfo } = await runPhase({ selectedBlockLibraries: ['isle5'] });

        expect(saveProject).not.toHaveBeenCalled();
        expect(repoInfo.installedBlockLibraries).toBeUndefined();
    });

    /**
     * The records travel back on the run, to be saved by project creation onto the
     * project being created or edited. They were written onto `getCurrentProject()`
     * until 2026-10-09 — whatever project was open before the wizard — which left
     * the new project with none and REPLACED the open project's list with the new
     * one's (Tailspin carried a library it never selected).
     */
    it('hands what was installed back on the run, and never writes the open project', async () => {
        jest.useFakeTimers().setSystemTime(new Date('2026-09-05T04:00:00.000Z'));
        blockCollectionHelpers.installBlockCollections.mockResolvedValue({
            success: true,
            blocksCount: 2,
            blockIds: ['hero', 'cards'],
            libraryVersions: [
                {
                    name: 'Isle5 Blocks',
                    source: ISLE5_SOURCE,
                    commitSha: 'abc123',
                    blockIds: ['hero', 'cards'],
                },
            ],
        });
        const openProject = createMockProject({ name: 'tailspin' });

        const { saveProject, repoInfo } = await runPhase(
            { selectedBlockLibraries: ['isle5'] },
            openProject,
        );

        expect(saveProject).not.toHaveBeenCalledWith(openProject);
        expect(saveProject).not.toHaveBeenCalled();
        expect(openProject.installedBlockLibraries).toBeUndefined();
        expect(repoInfo.installedBlockLibraries).toEqual([
            {
                name: 'Isle5 Blocks',
                source: ISLE5_SOURCE,
                commitSha: 'abc123',
                blockIds: ['hero', 'cards'],
                installedAt: '2026-09-05T04:00:00.000Z',
                blocksCommit: 'abc123',
            },
        ]);
        jest.useRealTimers();
    });

    it('hands the records back when no project is open (the first project on a machine)', async () => {
        blockCollectionHelpers.installBlockCollections.mockResolvedValue({
            success: true,
            blocksCount: 2,
            blockIds: ['hero'],
            libraryVersions: [
                { name: 'Isle5 Blocks', source: ISLE5_SOURCE, commitSha: 'abc123', blockIds: ['hero'] },
            ],
        });

        const { saveProject, repoInfo } = await runPhase(
            { selectedBlockLibraries: ['isle5'] },
            null,
        );

        expect(saveProject).not.toHaveBeenCalled();
        expect(repoInfo.installedBlockLibraries?.map((lib) => lib.name)).toEqual(['Isle5 Blocks']);
    });

    it('records a library whose blocks were all present, crediting it with no blocks (EDS-51)', async () => {
        // An adopted existing repository already has every block. Leaving the library
        // out of the record made the update check offer "install" on every run; it is
        // recorded at its source's latest commit, as the update path's own install
        // does, with no blocks credited, so removal deletes nothing it did not add.
        blockCollectionHelpers.installBlockCollections.mockResolvedValue({
            success: true,
            blocksCount: 0,
            blockIds: [],
            libraryVersions: [],
        });
        const project = createMockProject();

        const { saveProject, repoInfo } = await runPhase({ selectedBlockLibraries: ['isle5'] }, project);

        // Handed back for creation to record, never saved onto the open project here.
        expect(saveProject).not.toHaveBeenCalled();
        expect(project.installedBlockLibraries).toBeUndefined();
        expect(repoInfo.installedBlockLibraries).toEqual([
            expect.objectContaining({ name: 'Isle5 Blocks', commitSha: LIBRARY_HEAD_SHA, blockIds: [] }),
        ]);
    });

    /**
     * EDS-136: a creation that stopped after the block copy and ran again found every block
     * already there. The installer may count one as a library's only when the template does not
     * ship it, so setup names the template's blocks, read at its default branch.
     */
    describe('a retry over an earlier attempt', () => {
        const TEMPLATE = { templateOwner: 'tpl-owner', templateRepo: 'tpl-repo' };
        const entry = (path: string) => ({ path, mode: '100644', type: 'blob' as const, sha: 's' });

        async function runWithTemplate(fileOps = makeFileOps()) {
            const { context } = makePhaseContext();
            const repoInfo = makeRepoInfo();
            await executePhaseHelixConfig(
                context, { ...EDS_CONFIG, ...TEMPLATE }, servicesWith(fileOps), repoInfo,
                new AbortController().signal, { selectedBlockLibraries: ['isle5'] },
            );
            return { repoInfo, logger: context.logger as jest.Mocked<typeof context.logger> };
        }

        it("hands the installer the template's blocks, so none of them is claimed by a library", async () => {
            const fileOps = makeFileOps({
                listRepoFiles: jest.fn().mockResolvedValue([entry('blocks/cards/cards.js'), entry('head.html')]),
            });

            await runWithTemplate(fileOps);

            expect(fileOps.listRepoFiles).toHaveBeenCalledWith('tpl-owner', 'tpl-repo', 'HEAD');
            expect(blockCollectionHelpers.installBlockCollections.mock.calls[0][6]).toEqual({
                templateBlockIds: new Set(['cards']),
            });
        });

        it('claims nothing already there when the template cannot be read', async () => {
            await runWithTemplate();

            expect(blockCollectionHelpers.installBlockCollections.mock.calls[0][6]).toBeUndefined();
        });

        it('claims nothing already there when reading the template fails, and still runs', async () => {
            const fileOps = makeFileOps({
                listRepoFiles: jest.fn().mockRejectedValue(new Error('rate limited')),
            });

            await runWithTemplate(fileOps);

            expect(blockCollectionHelpers.installBlockCollections).toHaveBeenCalledTimes(1);
            expect(blockCollectionHelpers.installBlockCollections.mock.calls[0][6]).toBeUndefined();
        });

        it('records the blocks the installer proved the library\'s, not an empty list', async () => {
            blockCollectionHelpers.installBlockCollections.mockResolvedValue({
                success: true, blocksCount: 0, blockIds: [],
                libraryVersions: [{ name: 'Isle5 Blocks', source: ISLE5_SOURCE, commitSha: 'abc', blockIds: ['hero'] }],
            });

            const { repoInfo } = await runWithTemplate();

            expect(repoInfo.installedBlockLibraries).toEqual([
                expect.objectContaining({ name: 'Isle5 Blocks', commitSha: 'abc', blockIds: ['hero'] }),
            ]);
        });
    });

    it('records nothing for a library whose source commit cannot be read, and says so', async () => {
        blockCollectionHelpers.installBlockCollections.mockResolvedValue({
            success: true,
            blocksCount: 0,
            blockIds: [],
            libraryVersions: [],
        });

        const { repoInfo } = await runPhase(
            { selectedBlockLibraries: ['isle5'] },
            createMockProject(),
            makeFileOps({ getLatestCommitSha: jest.fn().mockResolvedValue(null) }),
        );

        expect(repoInfo.installedBlockLibraries).toBeUndefined();
    });
});
