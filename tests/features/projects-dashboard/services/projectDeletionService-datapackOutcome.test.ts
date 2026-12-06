/**
 * What the delete hands back after Uninstall Datapack (`runProjectDelete`): the agent's
 * answer about what it added, passed to the removal and back with its stop; a datapack
 * that was never installed; and the removal's note kept when the storefront step then
 * stops the delete.
 *
 * The removal is mocked in the module wall (`mockRemoveDataBeforeDelete`); its own suite is
 * `datapackDataRemoval.test.ts`. The ticked-box cases (left alone, data first, a stop that
 * keeps the project, the saved note) are in `projectDeletionService.test.ts`.
 */

import {
    mockDaLiveAccessToken,
    mockDeleteRepository,
    mockGetToken,
    mockRemoveDataBeforeDelete,
    mockRm,
    runProjectDelete,
} from './projectDeletionService.testUtils';
import {
    SERVICES,
    context,
    deleteAnswered,
    edsProject,
    plainProject,
} from './projectDeletionService.fixtures';
import type { CleanupResultItem } from '@/features/eds/services/resourceCleanupHelpers';

beforeEach(() => {
    jest.clearAllMocks();
    mockRm.mockResolvedValue(undefined);
    mockGetToken.mockResolvedValue('gh-token');
    mockDeleteRepository.mockResolvedValue(undefined);
    mockDaLiveAccessToken.mockResolvedValue('token');
    mockRemoveDataBeforeDelete.mockResolvedValue({});
});

/** The datapack box ticked, the online boxes not, with the agent's answer about what it added. */
async function deleteDataWithAdded(project = plainProject()) {
    const ctx = context();
    const cleanupResults: CleanupResultItem[] = [];
    const ran = await runProjectDelete(
        ctx,
        project,
        {
            cleanupOptions: {
                deleteGitHubRepo: false,
                deleteDaLiveSite: false,
                removeDatapackData: true,
            },
            askName: { given: undefined },
            added: 'refuse',
            cleanupResults,
            services: SERVICES,
        },
        jest.fn()
    );
    return { ctx, project, ran };
}

describe("the agent's answer about what it added", () => {
    it('reaches the removal beside the name answer', async () => {
        const { ctx, project } = await deleteDataWithAdded();

        expect(mockRemoveDataBeforeDelete).toHaveBeenCalledWith(
            ctx,
            project,
            expect.any(Function),
            {
                askName: { given: undefined },
                added: 'refuse',
            }
        );
    });

    it('comes back with the stop, naming what kept part of the datapack, and the project stays', async () => {
        const why = "Its datapack's data was not removed, so the project was kept.";
        mockRemoveDataBeforeDelete.mockResolvedValue({
            stopped: why,
            added: ['The Spring Sale category'],
        });

        const { ran } = await deleteDataWithAdded();

        expect(ran).toStrictEqual({ stopped: why, added: ['The Spring Sale category'] });
        expect(mockRm).not.toHaveBeenCalled();
    });
});

describe('a datapack that was never installed', () => {
    it('says so, and the project is deleted', async () => {
        mockRemoveDataBeforeDelete.mockResolvedValue({ nothingInstalled: true });

        const { ran } = await deleteDataWithAdded();

        expect(ran).toStrictEqual({ nothingInstalled: true });
        expect(mockRm).toHaveBeenCalled();
    });
});

describe('a storefront step that stops the delete after the data came out', () => {
    it('keeps the removal note beside the stop, and keeps the project', async () => {
        mockRemoveDataBeforeDelete.mockResolvedValue({ note: 'Saved to My Luma.' });
        // No DA.live session: the repository is kept so its site code can still be removed.
        mockDaLiveAccessToken.mockResolvedValue(null);

        const result = await deleteAnswered(context(), edsProject(), SERVICES, [
            'github',
            'datapackData',
        ]);

        const kept =
            'The repository was kept so its site code can still be removed. Sign in to DA.live and delete again.';
        expect(result).toStrictEqual({
            note: 'Saved to My Luma.',
            stopped: kept,
            cleanupResults: [
                { type: 'github', name: 'skukla/demo-storefront', success: false, error: kept },
            ],
        });
        expect(mockDeleteRepository).not.toHaveBeenCalled();
        expect(mockRm).not.toHaveBeenCalled();
    });
});
