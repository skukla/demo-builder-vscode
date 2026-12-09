/**
 * The storefront's AEM Configuration Service record, removed by a delete (EDS-73).
 *
 * Creation registers the site at `/config/{owner}/sites/{repo}.json`, keyed by the GitHub
 * repository, and nothing took it back out. The delete now removes it once the repository
 * is gone, and only then: a kept repository keeps its record. A removal is believed only
 * when a re-read finds the record gone, and anything short of that is a result row saying
 * so, never a silent "deleted".
 */

import {
    mockCheckLiveStatus,
    mockDefaultDeleteSiteRegistration,
    mockDeleteRepository,
    mockGetToken,
    mockListRepoFiles,
    mockRm,
} from './projectDeletionService.testUtils';
import {
    SERVICES,
    context,
    deleteAnswered,
    edsProject,
    mockCheckDaLiveSignIn,
    mockDeleteSiteRegistration,
    mockReadSiteRegistered,
    mockStageReport,
} from './projectDeletionService.fixtures';
import type { CleanupResultItem } from '@/features/eds/services/resourceCleanupHelpers';

const recordRows = (results: CleanupResultItem[]) =>
    results.filter((r) => r.name.startsWith('site configuration'));

beforeEach(() => {
    jest.clearAllMocks();
    mockRm.mockResolvedValue(undefined);
    mockGetToken.mockResolvedValue('gh-token');
    mockDeleteRepository.mockResolvedValue(undefined);
    mockCheckDaLiveSignIn.mockResolvedValue('valid');
    mockDeleteSiteRegistration.mockResolvedValue({ success: true, statusCode: 204 });
    mockReadSiteRegistered.mockResolvedValue(false);
});

describe("the storefront's Configuration Service record", () => {
    it('is deleted by the GitHub owner and repository, after the repository goes', async () => {
        await deleteAnswered(context(), edsProject(), SERVICES, ['github']);

        expect(mockDeleteSiteRegistration).toHaveBeenCalledWith('skukla', 'demo-storefront');
        const [repoGone] = mockDeleteRepository.mock.invocationCallOrder;
        const [recordGone] = mockDeleteSiteRegistration.mock.invocationCallOrder;
        expect(recordGone).toBeGreaterThan(repoGone);
    });

    it('is reported removed once a re-read finds it gone', async () => {
        const result = await deleteAnswered(context(), edsProject(), SERVICES, ['github']);

        expect(mockReadSiteRegistered).toHaveBeenCalledWith('skukla', 'demo-storefront');
        expect(recordRows(result.cleanupResults)).toStrictEqual([
            { type: 'helix', name: 'site configuration, skukla/demo-storefront', success: true },
        ]);
    });

    it('is a numbered step of the delete, after the site code', async () => {
        await deleteAnswered(context(), edsProject(), SERVICES, ['github']);

        const stages = mockStageReport.mock.calls.map(([stage]) => stage);
        expect(stages).toContain('Deleting the site configuration');
        expect(stages.indexOf('Deleting the site configuration')).toBeGreaterThan(
            stages.indexOf("Deleting the site's code")
        );
    });

    it('stays when the repository is kept, the SC having left it unticked', async () => {
        const result = await deleteAnswered(context(), edsProject(), SERVICES, ['daLive']);

        expect(mockDeleteSiteRegistration).not.toHaveBeenCalled();
        expect(recordRows(result.cleanupResults)).toStrictEqual([]);
    });

    it('stays when the repository delete fails, the repository being still there', async () => {
        mockDeleteRepository.mockRejectedValue(new Error('403 from GitHub'));

        await deleteAnswered(context(), edsProject(), SERVICES, ['github']);

        expect(mockDeleteSiteRegistration).not.toHaveBeenCalled();
    });

    it('says it is still there when the service refuses the delete', async () => {
        mockDeleteSiteRegistration.mockResolvedValue({
            success: false,
            statusCode: 403,
            error: 'Not authorized',
        });

        const result = await deleteAnswered(context(), edsProject(), SERVICES, ['github']);

        expect(recordRows(result.cleanupResults)).toStrictEqual([
            {
                type: 'helix',
                name: 'site configuration, skukla/demo-storefront',
                success: false,
                error: "The site's AEM configuration couldn't be deleted.",
                agentDetail: 'Not authorized',
            },
        ]);
    });

    it('never says removed when the re-read still finds it', async () => {
        mockReadSiteRegistered.mockResolvedValue(true);

        const result = await deleteAnswered(context(), edsProject(), SERVICES, ['github']);

        expect(recordRows(result.cleanupResults)).toStrictEqual([
            {
                type: 'helix',
                name: 'site configuration, skukla/demo-storefront',
                success: false,
                error: "The site's AEM configuration is still there after the delete.",
            },
        ]);
    });

    it('never says removed when the re-read cannot tell', async () => {
        mockReadSiteRegistered.mockResolvedValue(undefined);

        const result = await deleteAnswered(context(), edsProject(), SERVICES, ['github']);

        expect(recordRows(result.cleanupResults)).toStrictEqual([
            {
                type: 'helix',
                name: 'site configuration, skukla/demo-storefront',
                success: false,
                error: "The site's AEM configuration couldn't be checked after the delete. It may still be there.",
            },
        ]);
    });

    it('does not stop the local delete when it is left behind', async () => {
        mockDeleteSiteRegistration.mockResolvedValue({
            success: false,
            statusCode: 500,
            error: 'boom',
        });

        const result = await deleteAnswered(context(), edsProject(), SERVICES, ['github']);

        expect(result.stopped).toBeUndefined();
        expect(mockRm).toHaveBeenCalled();
    });

    // EDS-117: a setup stopped before its code landed leaves a repository with no
    // scripts/aem.js, and the project's own record must still go, read or not.
    it('is deleted for a repository with no storefront code, even when it cannot be read first', async () => {
        mockListRepoFiles.mockResolvedValueOnce([{ path: 'README.md' }]);
        mockReadSiteRegistered.mockResolvedValueOnce(undefined).mockResolvedValueOnce(false);

        const result = await deleteAnswered(context(), edsProject(), SERVICES, ['github']);

        expect(mockDeleteSiteRegistration).toHaveBeenCalledWith('skukla', 'demo-storefront');
        expect(recordRows(result.cleanupResults)).toStrictEqual([
            { type: 'helix', name: 'site configuration, skukla/demo-storefront', success: true },
        ]);
    });

    it('is deleted when the repository was already gone, and the code row says it could not be listed', async () => {
        mockListRepoFiles.mockRejectedValueOnce(new Error('Not Found'));
        mockDeleteRepository.mockRejectedValue(
            Object.assign(new Error('Not Found'), { status: 404 })
        );
        mockReadSiteRegistered.mockResolvedValueOnce(true).mockResolvedValueOnce(false);
        mockCheckLiveStatus.mockResolvedValueOnce(200);

        const result = await deleteAnswered(context(), edsProject(), SERVICES, ['github']);

        expect(recordRows(result.cleanupResults)).toStrictEqual([
            { type: 'helix', name: 'site configuration, skukla/demo-storefront', success: true },
        ]);
        expect(result.cleanupResults.find((r) => r.name.startsWith('site code'))).toMatchObject({
            success: false,
            error: expect.stringMatching(/already gone.*could not be listed/),
        });
    });

    it('goes through the real Configuration Service when no seam is handed in', async () => {
        const { makeConfigService: _handedIn, ...otherSeams } = SERVICES;

        await deleteAnswered(context(), edsProject(), otherSeams, ['github']);

        expect(mockDefaultDeleteSiteRegistration).toHaveBeenCalledWith('skukla', 'demo-storefront');
    });
});
