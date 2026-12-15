/**
 * resetRepoToTemplate — which block libraries get reinstalled, and how.
 *
 * Mutation testing (PL-22, batch MUT-07) found every decision in the library
 * walk unconstrained: package filtering, the source/name lookup, the custom-library
 * append, the singular/plural progress line, and the merged-vs-standalone
 * inspector commit.
 * Each test here asserts the list handed to `installBlockCollections` or the
 * call handed to `installInspectorTagging` — the argument, not the answer.
 */

import {
    INSPECTOR_ENTRY,
    SOURCE_A,
    SOURCE_B,
    SOURCE_CUSTOM,
    buildParams,
    installDefaults,
    mockGetLatestCommitSha,
    mocks,
    runReset,
} from './edsResetRepoHelper.testUtils';
import { RESET_STEP } from '@/core/utils/resetStages';
import type { AddonSource } from '@/types/demoPackages';
import { createMockProject } from '../../../../helpers/projectFake';

function catalog(sources: Record<string, AddonSource | undefined>, names: Record<string, string> = {}) {
    mocks.getBlockLibrarySource.mockImplementation((id) => sources[id]);
    mocks.getBlockLibraryName.mockImplementation((id) => names[id] ?? '');
}

function projectWith(overrides: Parameters<typeof createMockProject>[0]) {
    return createMockProject({ name: 'p', path: '/p', selectedPackage: 'pkg', ...overrides });
}

beforeEach(installDefaults);

describe('resetRepoToTemplate — block library reinstall', () => {
    it('installs every available library, named from the catalog, with inspector entries in the same commit', async () => {
        catalog({ 'lib-a': SOURCE_A, 'lib-b': SOURCE_B }, { 'lib-a': 'Library A' });
        mocks.generateInspectorTreeEntries.mockResolvedValue([INSPECTOR_ENTRY]);
        mocks.installBlockCollections.mockResolvedValue({
            success: true,
            blocksCount: 2,
            blockIds: ['hero', 'cards'],
        });
        const params = buildParams({
            project: projectWith({ selectedBlockLibraries: ['lib-a', 'lib-b'] }),
        });

        const { githubFileOps, report, context } = await runReset(params);

        expect(mocks.isBlockLibraryAvailableForPackage).toHaveBeenCalledWith('lib-a', 'pkg');
        expect(mocks.installBlockCollections).toHaveBeenCalledWith(
            githubFileOps,
            'me',
            'shop',
            [
                { source: SOURCE_A, name: 'Library A' },
                { source: SOURCE_B, name: 'lib-b' },
            ],
            context.logger,
            [INSPECTOR_ENTRY],
        );
        expect(mocks.installInspectorTagging).not.toHaveBeenCalled();
        expect(report).toHaveBeenCalledWith(
            RESET_STEP.resettingCode,
            'Re-installing blocks from 2 libraries',
        );
    });

    it('skips a library the package excludes before looking up its source', async () => {
        catalog({ 'lib-a': SOURCE_A, 'lib-x': SOURCE_B });
        mocks.isBlockLibraryAvailableForPackage.mockImplementation((id) => id !== 'lib-x');
        const params = buildParams({
            project: projectWith({ selectedBlockLibraries: ['lib-a', 'lib-x'] }),
        });

        await runReset(params);

        expect(mocks.getBlockLibrarySource).not.toHaveBeenCalledWith('lib-x');
        expect(mocks.installBlockCollections.mock.calls[0][3]).toEqual([
            { source: SOURCE_A, name: 'lib-a' },
        ]);
    });

    // EDS-85: still recorded, Check for Updates would never offer it, and its missing folders
    // would read as removed by hand.
    it('forgets the record of a library that could not be read, and keeps the others', async () => {
        catalog({ 'lib-a': SOURCE_A, 'lib-b': SOURCE_B }, { 'lib-a': 'Library A', 'lib-b': 'Library B' });
        mocks.installBlockCollections.mockResolvedValue({
            success: true,
            blocksCount: 1,
            blockIds: ['hero'],
            unreadLibraries: [{ name: 'Library B', source: SOURCE_B, cause: new Error('Not Found') }],
        });
        const record = { commitSha: 'c', blockIds: ['x'], installedAt: '2026-10-01T00:00:00.000Z' };
        const project = projectWith({
            selectedBlockLibraries: ['lib-a', 'lib-b'],
            installedBlockLibraries: [
                { ...record, name: 'Library A', source: SOURCE_A },
                { ...record, name: 'Library B', source: SOURCE_B },
                // Another repository with the same name: its blocks were put back.
                { ...record, name: 'Library B', source: { owner: 'other', repo: 'b', branch: 'main' } },
            ],
        });

        await runReset(buildParams({ project }));

        expect(project.installedBlockLibraries?.map((lib) => lib.source.owner)).toEqual([SOURCE_A.owner, 'other']);
    });

    // EDS-136: a reset re-installed every block and left the record a creation retry had emptied,
    // so the library could still not be removed. What the reset copied is the record now.
    it('records the blocks the reset copied in place of the old record, and keeps unrelated ones', async () => {
        catalog({ 'lib-a': SOURCE_A }, { 'lib-a': 'Library A' });
        mocks.installBlockCollections.mockResolvedValue({
            success: true,
            blocksCount: 2,
            blockIds: ['cards', 'hero'],
            libraryVersions: [{ name: 'Library A', source: SOURCE_A, commitSha: 'new', blockIds: ['cards', 'hero'] }],
        });
        const old = { commitSha: 'old', blockIds: [], installedAt: '2026-12-01T00:00:00.000Z' };
        const unticked = { ...old, name: 'Gone Library', source: SOURCE_B, blockIds: ['tabs'] };
        const project = projectWith({
            selectedBlockLibraries: ['lib-a'],
            installedBlockLibraries: [{ ...old, name: 'Library A', source: SOURCE_A }, unticked],
        });

        await runReset(buildParams({ project }));

        expect(project.installedBlockLibraries).toEqual([
            unticked,
            expect.objectContaining({ name: 'Library A', commitSha: 'new', blockIds: ['cards', 'hero'], blocksCommit: 'new' }),
        ]);
    });

    it("records a library the reset had nothing to copy for at its source's head, with no blocks", async () => {
        catalog({ 'lib-a': SOURCE_A }, { 'lib-a': 'Library A' });
        mocks.installBlockCollections.mockResolvedValue({ success: true, blocksCount: 0, blockIds: [], libraryVersions: [] });
        mockGetLatestCommitSha.mockResolvedValue('head');
        const project = projectWith({ selectedBlockLibraries: ['lib-a'] });

        await runReset(buildParams({ project }));

        expect(mockGetLatestCommitSha).toHaveBeenCalledWith(SOURCE_A.owner, SOURCE_A.repo, SOURCE_A.branch);
        expect(project.installedBlockLibraries).toEqual([
            expect.objectContaining({ name: 'Library A', commitSha: 'head', blockIds: [] }),
        ]);
    });

    it('leaves the record alone when the reinstall failed', async () => {
        catalog({ 'lib-a': SOURCE_A }, { 'lib-a': 'Library A' });
        mocks.installBlockCollections.mockResolvedValue({ success: false, blocksCount: 0, blockIds: [], error: 'x' });
        const records = [{ name: 'Library A', source: SOURCE_A, commitSha: 'old', blockIds: ['hero'], installedAt: 't' }];
        const project = projectWith({ selectedBlockLibraries: ['lib-a'], installedBlockLibraries: records });

        await runReset(buildParams({ project }));

        expect(project.installedBlockLibraries).toEqual(records);
    });

    it('leaves out a selected library with no source; one library reads singular', async () => {
        catalog({ 'lib-a': SOURCE_A, ghost: undefined }, { 'lib-a': 'Library A' });
        const params = buildParams({
            project: projectWith({ selectedBlockLibraries: ['lib-a', 'ghost'] }),
        });

        const { report } = await runReset(params);

        expect(mocks.installBlockCollections.mock.calls[0][3]).toEqual([
            { source: SOURCE_A, name: 'Library A' },
        ]);
        expect(report).toHaveBeenCalledWith(
            RESET_STEP.resettingCode,
            'Re-installing blocks from 1 library',
        );
    });

    it('checks package availability against an empty id when the project has no package', async () => {
        catalog({ 'lib-a': SOURCE_A });
        const params = buildParams({
            project: projectWith({ selectedPackage: undefined, selectedBlockLibraries: ['lib-a'] }),
        });

        await runReset(params);

        expect(mocks.isBlockLibraryAvailableForPackage).toHaveBeenCalledWith('lib-a', '');
    });

    it('appends custom block libraries after the catalog ones with their own name and source', async () => {
        catalog({ 'lib-a': SOURCE_A }, { 'lib-a': 'Library A' });
        const params = buildParams({
            project: projectWith({
                selectedBlockLibraries: ['lib-a'],
                customBlockLibraries: [{ name: 'My Blocks', source: SOURCE_CUSTOM }],
            }),
        });

        await runReset(params);

        expect(mocks.installBlockCollections.mock.calls[0][3]).toEqual([
            { source: SOURCE_A, name: 'Library A' },
            { source: SOURCE_CUSTOM, name: 'My Blocks' },
        ]);
    });

    it('installs inspector tagging standalone when there are entries but no libraries', async () => {
        mocks.generateInspectorTreeEntries.mockResolvedValue([INSPECTOR_ENTRY]);
        const params = buildParams({ project: projectWith({ selectedBlockLibraries: [] }) });

        const { githubFileOps, report, context } = await runReset(params);

        expect(mocks.installBlockCollections).not.toHaveBeenCalled();
        expect(mocks.installInspectorTagging).toHaveBeenCalledWith(
            githubFileOps,
            'me',
            'shop',
            'pkg',
            context.logger,
        );
        expect(report).toHaveBeenCalledWith(RESET_STEP.resettingCode, 'Installing the inspector');
    });

    it('installs nothing when the project selects no libraries and no inspector entries exist', async () => {
        const params = buildParams({
            project: projectWith({ selectedBlockLibraries: undefined }),
        });

        const { report } = await runReset(params);

        expect(mocks.isBlockLibraryAvailableForPackage).not.toHaveBeenCalled();
        expect(mocks.installBlockCollections).not.toHaveBeenCalled();
        expect(mocks.installInspectorTagging).not.toHaveBeenCalled();
        // The inspector shares the code step with the repository reset, so the step
        // number alone cannot show it was skipped: the message is the witness.
        const messages = report.mock.calls.map(([, message]) => message);
        expect(messages).not.toContain('Installing the inspector');
    });

    it('proceeds with no extra tree entries when inspector generation throws', async () => {
        catalog({ 'lib-a': SOURCE_A });
        mocks.generateInspectorTreeEntries.mockRejectedValue(new Error('sdk unavailable'));
        const params = buildParams({ project: projectWith({ selectedBlockLibraries: ['lib-a'] }) });

        await runReset(params);

        expect(mocks.installBlockCollections.mock.calls[0][5]).toStrictEqual([]);
        expect(mocks.installInspectorTagging).not.toHaveBeenCalled();
    });
});
