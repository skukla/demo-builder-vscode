/**
 * What the SC sees while a delete removes things online (`edsExternalCleanup.ts`): each
 * step on the progress surface, with the lines the storefront teardown and the code
 * removal add under it, and the question asked before a GitHub sign-in. Also the
 * repository that turns out not to be a storefront, which has no site code to report.
 *
 * Driven through the answered delete (`deleteAnswered`), over the module wall in
 * `projectDeletionService.testUtils`, like the rest of this family. The full numbered
 * run with both boxes ticked is pinned in `projectDeletionService.test.ts`; these are
 * the runs with one box ticked, whose step lists differ.
 */

import {
    mockCheckLiveStatus,
    mockDaLiveAccessToken,
    mockDefaultDeleteCode,
    mockDeleteDaLiveSite,
    mockDeleteRepository,
    mockDeleteSiteConfig,
    mockEnsureDaLiveAuth,
    mockGetToken,
    mockListRepoFiles,
    mockRemoveSitePermissions,
    mockRm,
    mockShowWarningMessage,
    mockSleep,
} from './projectDeletionService.testUtils';
import {
    SERVICES,
    context,
    deleteAnswered,
    edsProject,
    mockCheckDaLiveSignIn,
    mockDeleteCode,
    mockListAllPages,
    mockListPublishedPaths,
    mockStageReport,
    mockUnpublishPages,
} from './projectDeletionService.fixtures';
import { runWithCallTag } from '@/core/logging/callTagContext';
import { OPERATION_STAGES } from '@/core/utils/operationStages';
import type { CleanupResultItem } from '@/features/eds/services/resourceCleanupHelpers';

const at = (index: number, total: number) => ({ index, total });
const of = (results: CleanupResultItem[], type: string) => results.filter((r) => r.type === type);

beforeEach(() => {
    jest.clearAllMocks();
    mockRm.mockResolvedValue(undefined);
    mockSleep.mockResolvedValue(undefined);
    mockEnsureDaLiveAuth.mockResolvedValue({ authenticated: true });
    mockDeleteDaLiveSite.mockResolvedValue({ success: true });
    mockRemoveSitePermissions.mockResolvedValue({ success: true });
    mockDeleteSiteConfig.mockResolvedValue({ success: true });
    mockGetToken.mockResolvedValue('gh-token');
    mockDeleteRepository.mockResolvedValue(undefined);
    mockListAllPages.mockResolvedValue(['/index']);
    mockUnpublishPages.mockResolvedValue({
        success: true,
        count: 1,
        total: 1,
        liveFailed: 0,
        previewFailed: 0,
    });
    mockListPublishedPaths.mockResolvedValue([]);
    mockCheckLiveStatus.mockImplementation(async () => 404);
    mockListRepoFiles.mockResolvedValue([{ path: 'scripts/aem.js' }, { path: 'head.html' }]);
    mockDeleteCode.mockResolvedValue(undefined);
    mockCheckDaLiveSignIn.mockResolvedValue('valid');
    mockDaLiveAccessToken.mockResolvedValue('token');
});

describe('the steps the progress surface shows', () => {
    it("with only the DA.live site ticked: the sign-in check, then the teardown's own steps", async () => {
        const result = await deleteAnswered(context(), edsProject(), SERVICES, ['daLive']);

        expect(mockStageReport.mock.calls).toStrictEqual([
            [OPERATION_STAGES.checkingRequirements.label, at(1, 6), 'Your DA.live sign-in'],
            [OPERATION_STAGES.takingPagesOffSite.label, at(2, 6), undefined],
            [OPERATION_STAGES.removingProductPages.label, at(3, 6), undefined],
            [
                OPERATION_STAGES.removingProductPages.label,
                at(3, 6),
                'The page made for each product',
            ],
            [OPERATION_STAGES.clearingDaLiveContent.label, at(4, 6), undefined],
            [OPERATION_STAGES.clearingSiteSettings.label, at(5, 6), undefined],
            [OPERATION_STAGES.removingProjectFiles.label, at(6, 6), undefined],
        ]);
        // The repository was left unticked: nothing is tried on it.
        expect(mockDeleteRepository).not.toHaveBeenCalled();
        expect(of(result.cleanupResults, 'github')).toStrictEqual([]);
    });

    it('with only the repository ticked: the repository, then its code counted file by file', async () => {
        await deleteAnswered(context(), edsProject(), SERVICES, ['github']);

        expect(mockStageReport.mock.calls).toStrictEqual([
            [OPERATION_STAGES.deletingRepository.label, at(1, 3), undefined],
            [OPERATION_STAGES.removingSiteCode.label, at(2, 3), undefined],
            [OPERATION_STAGES.removingSiteCode.label, at(2, 3), '0 of 2 files'],
            [OPERATION_STAGES.removingSiteCode.label, at(2, 3), '1 of 2 files'],
            [OPERATION_STAGES.removingSiteCode.label, at(2, 3), '2 of 2 files'],
            [OPERATION_STAGES.removingProjectFiles.label, at(3, 3), undefined],
        ]);
    });
});

describe('the question before a GitHub sign-in', () => {
    it('asks under its heading, with the sentence and the Sign In button', async () => {
        mockGetToken.mockResolvedValue(null);
        mockShowWarningMessage.mockResolvedValue(undefined);

        // Under an agent call the question is VS Code's modal, which shows the heading too.
        await runWithCallTag(1, () =>
            deleteAnswered(context(), edsProject(), SERVICES, ['github'])
        );

        expect(mockShowWarningMessage).toHaveBeenCalledWith(
            'Sign In to GitHub',
            expect.objectContaining({
                modal: true,
                detail: expect.stringContaining('Sign in to GitHub to delete the repository.'),
            }),
            { title: 'Sign In' }
        );
        expect(mockDeleteRepository).not.toHaveBeenCalled();
    });
});

describe('a repository that is not a storefront', () => {
    beforeEach(() => {
        // No scripts/aem.js: AEM holds no code for it.
        mockListRepoFiles.mockResolvedValue([{ path: 'README.md' }]);
    });

    it('is deleted with one row and no site-code row', async () => {
        const result = await deleteAnswered(context(), edsProject(), SERVICES, ['github']);

        expect(mockDeleteRepository).toHaveBeenCalledWith('skukla', 'demo-storefront');
        expect(result.cleanupResults).toStrictEqual([
            { type: 'github', name: 'skukla/demo-storefront', success: true },
        ]);
    });

    it('is deleted the same way when no service seam is handed in, as in production', async () => {
        const result = await deleteAnswered(context(), edsProject(), undefined, ['github']);

        expect(mockDeleteRepository).toHaveBeenCalledWith('skukla', 'demo-storefront');
        expect(mockDefaultDeleteCode).not.toHaveBeenCalled();
        expect(result.cleanupResults).toStrictEqual([
            { type: 'github', name: 'skukla/demo-storefront', success: true },
        ]);
    });
});
