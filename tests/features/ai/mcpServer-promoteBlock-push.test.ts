/**
 * MCP Server Tests — promote_block_to_library when the storefront push does not go through (EDS-134).
 *
 * A push failure used to be answered as `publish: failed`, with nothing logged and the reason lost.
 * Now a refused push is rebased onto GitHub and pushed once more, and any other failure is answered
 * with `push: failed` and its plain reason, logged, and the page left unpublished.
 *
 * Split from `mcpServer-promoteBlock.test.ts` (750-line limit); fixtures in its `.testUtils`.
 */

// The shared fs/child_process wall first, before anything that loads the subject.
import { toolHandlers, PROJECTS_DIR, PROJECT_NAME, STOREFRONT_PATH } from './mcpServer.testUtils';
import { plain } from '@/core/utils/plainText';
import { HelixApiError } from '@/features/eds/services/helix/helixApiClient';
import { PushRejectedError } from '@/features/eds/services/storefront/storefrontSyncService';
import {
    BLOCK_HTML,
    BLOCK_ID,
    BLOCK_TITLE,
    TOKENS,
    mockHappyPathFilesystem,
    promote,
} from './mcpServer-promoteBlock.testUtils';

const mockAppendBlockToLibrary = jest.fn();
const mockUpsertBlockDocPage = jest.fn();
jest.mock('@/features/eds/services/daLive/daLiveContentOperations', () => ({
    DaLiveContentOperations: jest.fn().mockImplementation(() => ({
        blockLibOps: {
            appendBlockToLibrary: mockAppendBlockToLibrary,
            upsertBlockDocPage: mockUpsertBlockDocPage,
        },
    })),
}));
jest.mock('@/features/eds/services/daLive/daLiveTokenProviders', () => ({
    createDaLiveServiceTokenProvider: jest.fn(),
    createDaLiveTokenProvider: jest.fn(),
}));

// The REAL PushRejectedError: the agent's sync door retries by its `reason`.
const mockSyncAndPublish = jest.fn();
const mockRebaseOntoRemote = jest.fn();
jest.mock('@/features/eds/services/storefront/storefrontSyncService', () => ({
    ...jest.requireActual('@/features/eds/services/storefront/storefrontSyncService'),
    syncAndPublish: (...args: unknown[]) => mockSyncAndPublish(...args),
    rebaseOntoRemote: (...args: unknown[]) => mockRebaseOntoRemote(...args),
}));

const mockPreviewAndPublishPage = jest.fn();
jest.mock('@/features/eds/services/helix/helixApiClient', () => ({
    ...jest.requireActual('@/features/eds/services/helix/helixApiClient'),
    previewAndPublishPage: (...args: unknown[]) => mockPreviewAndPublishPage(...args),
}));

describe('promote_block_to_library — a push that does not go through', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        mockAppendBlockToLibrary.mockResolvedValue({
            status: 'created',
            siteConfigRegistered: true,
        });
        mockUpsertBlockDocPage.mockResolvedValue('written');
        mockPreviewAndPublishPage.mockResolvedValue(undefined);
        mockHappyPathFilesystem();
    });

    it('partial success — the push fails → push failed with the reason, publish not run, doc + sheet real', async () => {
        mockSyncAndPublish.mockRejectedValue(new Error('git push failed: network unreachable'));
        const warn = jest.fn();

        const raw = await toolHandlers.promoteBlockToLibrary(
            PROJECTS_DIR,
            PROJECT_NAME,
            BLOCK_ID,
            BLOCK_TITLE,
            BLOCK_HTML,
            TOKENS,
            undefined,
            { warn }
        );
        const result = JSON.parse(raw);

        expect(result.docPage).toBe('written');
        expect(result.sheet).toBe('created');
        // The push failed, but did NOT throw; the page was not published after it.
        expect(result.push).toBe('failed');
        expect(result.pushError).toBe('git push failed: network unreachable');
        expect(result.publish).toBe('not-run');
        expect(mockPreviewAndPublishPage).not.toHaveBeenCalled();
        expect(result.details).toMatch(/did not reach GitHub/);
        expect(warn).toHaveBeenCalledWith(
            expect.stringContaining('git push failed: network unreachable')
        );
    });

    it('a refused push is rebased onto GitHub and pushed once more', async () => {
        mockRebaseOntoRemote.mockResolvedValue('clean');
        mockSyncAndPublish
            .mockRejectedValueOnce(
                new PushRejectedError(
                    plain('git push rejected: remote has new commits.'),
                    'non-fast-forward'
                )
            )
            .mockResolvedValueOnce({
                committed: false,
                pushed: true,
                helixPublished: true,
                summary: 'ok',
            });

        const result = JSON.parse(
            await promote(PROJECTS_DIR, PROJECT_NAME, BLOCK_ID, BLOCK_TITLE, BLOCK_HTML)
        );

        expect(mockRebaseOntoRemote).toHaveBeenCalledWith(STOREFRONT_PATH, 'github-token');
        expect(result).toMatchObject({ push: 'pushed', publish: 'success' });
    });

    it('a code publish that fails after the push says the push landed, and still publishes the page', async () => {
        mockSyncAndPublish.mockRejectedValue(
            new HelixApiError(plain('Adobe did not publish the code.'), 'Helix admin 503', 503)
        );

        const result = JSON.parse(
            await promote(PROJECTS_DIR, PROJECT_NAME, BLOCK_ID, BLOCK_TITLE, BLOCK_HTML)
        );

        expect(result).toMatchObject({ push: 'pushed', publish: 'partial' });
        expect(mockPreviewAndPublishPage).toHaveBeenCalled();
    });
});
