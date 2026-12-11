/**
 * Dashboard Handlers - Republish Content Tests
 *
 * Tests for handleRepublishContent on the dashboard detail view. Mirrors the
 * kebab implementation but resolves the project via getCurrentProject(). Reuses
 * republishStorefrontContent + the same EDS metadata reads + DA.live auth.
 */

import './dashboardValidatorMocks';

jest.mock('@/core/validation/validators/ProjectNameValidator', () => ({
    validateProjectNameSecurity: jest.fn(),
}));

import { HandlerContext } from '@/types/handlers';
import { Project } from '@/types/base';

jest.setTimeout(5000);

// =============================================================================
// Mock Setup
// =============================================================================


jest.mock('@/core/state/frontendEnvDrift');
jest.mock('@/core/di/serviceLocator', () => ({
    ServiceLocator: { getAuthenticationService: jest.fn() },
}));
// edsHelpers - DA.live auth + github services (dynamically imported)
const mockEnsureDaLiveAuth = jest.fn();
// The repository reads the Finish Setup code step's check makes after a Republish (PL-101).
const mockGithubFiles = {
    getLatestCommitSha: jest.fn().mockResolvedValue('head'),
    getFileContent: jest.fn().mockResolvedValue({ content: 'new', sha: 's', path: 'scripts/commerce.js' }),
};
jest.mock('@/features/eds/handlers/edsHelpers', () => ({
    ensureDaLiveAuth: (...args: unknown[]) => mockEnsureDaLiveAuth(...args),
    getDaLiveAuthService: jest.fn().mockReturnValue({}),
    getGitHubServices: jest.fn(() => ({ tokenService: {}, fileOperations: mockGithubFiles })),
}));

// storefrontContentRepublishService - the shared pipeline (dynamically imported)
const mockRepublishStorefrontContent = jest.fn();
jest.mock('@/features/eds/services/storefront/storefrontContentRepublishService', () => ({
    republishStorefrontContent: (...args: unknown[]) => mockRepublishStorefrontContent(...args),
}));

// =============================================================================
// Imports under test
// =============================================================================

import * as vscode from 'vscode';
import { handleRepublishContent } from '@/features/dashboard/handlers/dashboardHandlers';
import { createMockStateManager } from '../../../helpers/stateManagerFake';
import { createMockLogger } from '../../../helpers/loggerFake';
import { createMockHandlerContext } from '../../../helpers/handlerContextTestHelpers';
import { createMockSecretStorage } from '../../../helpers/secretStorageFake';
import { createMockExtensionContext } from '../../../helpers/extensionContextFake';
import { createMockProject } from '../../../helpers/projectFake';
import { PlainError, plain } from '@/core/utils/plainText';

// =============================================================================
// Utilities
// =============================================================================

function createMockEdsProject(overrides?: Partial<Project>): Project {
    return createMockProject({
        name: 'test-eds-project',
        path: '/path/to/project',
        status: 'ready',
        created: new Date('2025-01-26T10:00:00.000Z'),
        lastModified: new Date('2025-01-26T12:00:00.000Z'),
        componentInstances: {
            'eds-storefront': {
                id: 'eds-storefront',
                name: 'EDS Storefront',
                type: 'frontend',
                status: 'ready',
                metadata: {
                    githubRepo: 'test-org/test-repo',
                    daLiveOrg: 'test-org',
                    daLiveSite: 'test-site',
                },
            },
        },
        ...overrides,
    });
}

function createMockContext(project: Project | undefined): HandlerContext {
    return createMockHandlerContext({
        panel: { webview: { postMessage: jest.fn() } } as unknown as HandlerContext['panel'],
        stateManager: createMockStateManager({
            getCurrentProject: jest.fn().mockResolvedValue(project),
            saveProject: jest.fn().mockResolvedValue(undefined),
        }),
        logger: createMockLogger() as unknown as HandlerContext['logger'],
        sendMessage: jest.fn(),
        context: createMockExtensionContext({ secrets: createMockSecretStorage().secrets }),
    });
}

// =============================================================================
// Tests
// =============================================================================

describe('handleRepublishContent', () => {
    beforeEach(() => {
        jest.clearAllMocks();

        // Run the withProgress callback immediately
        (vscode.window.withProgress as jest.Mock).mockImplementation(async (_opts, cb) => {
            return cb({ report: jest.fn() });
        });

        mockEnsureDaLiveAuth.mockResolvedValue({ authenticated: true });
        mockRepublishStorefrontContent.mockResolvedValue({ success: true, cdnVerified: true });
    });

    it('should return error when no current project', async () => {
        const context = createMockContext(undefined);

        const result = await handleRepublishContent(context);

        expect(result.success).toBe(false);
        expect(mockRepublishStorefrontContent).not.toHaveBeenCalled();
    });

    it('should return error when EDS repository metadata is missing', async () => {
        const project = createMockEdsProject({
            componentInstances: {
                'eds-storefront': {
                    id: 'eds-storefront',
                    name: 'EDS Storefront',
                    type: 'frontend',
                    status: 'ready',
                    metadata: {},
                },
            } as unknown as Project['componentInstances'],
        });
        const context = createMockContext(project);

        const result = await handleRepublishContent(context);

        expect(result.success).toBe(false);
        expect(mockRepublishStorefrontContent).not.toHaveBeenCalled();
    });

    it('should not republish when DA.live auth fails', async () => {
        const project = createMockEdsProject();
        const context = createMockContext(project);
        mockEnsureDaLiveAuth.mockResolvedValue({ authenticated: false, error: 'auth required' });

        const result = await handleRepublishContent(context);

        expect(result.success).toBe(false);
        expect(mockRepublishStorefrontContent).not.toHaveBeenCalled();
    });

    it('should run republishStorefrontContent with metadata-derived repo/org/site', async () => {
        const project = createMockEdsProject();
        const context = createMockContext(project);

        const result = await handleRepublishContent(context);

        expect(result.success).toBe(true);
        expect(mockRepublishStorefrontContent).toHaveBeenCalledWith(
            expect.objectContaining({
                repoOwner: 'test-org',
                repoName: 'test-repo',
                daLiveOrg: 'test-org',
                daLiveSite: 'test-site',
            })
        );
    });

    it('should surface republish failure', async () => {
        const project = createMockEdsProject();
        const context = createMockContext(project);
        mockRepublishStorefrontContent.mockResolvedValue({
            success: false,
            error: 'pipeline failed',
        });

        const result = await handleRepublishContent(context);

        expect(result.success).toBe(false);
        expect(result.error).toBe('pipeline failed');
    });

    it('a republish that throws is said in plain words in the notification, the reason in the log (PL-124)', async () => {
        const context = createMockContext(createMockEdsProject());
        mockRepublishStorefrontContent.mockRejectedValue(new Error('admin.hlx.page answered 502'));

        const result = await handleRepublishContent(context);

        const shown = (vscode.window.showErrorMessage as jest.Mock).mock.calls.map(([line]) => String(line));
        expect(shown).toContain('Failed to republish content.');
        expect(shown.some((line) => line.includes('502'))).toBe(false);
        const logged = (context.logger.error as jest.Mock).mock.calls.flat().map((part) => String(part instanceof Error ? part.message : part));
        expect(logged.some((line) => line.includes('admin.hlx.page answered 502'))).toBe(true);
        // The answer a progress window shows says the same sentence as the notification.
        expect(result).toMatchObject({ success: false, error: 'Failed to republish content.' });
    });

    it('a sentence of ours thrown as a PlainError reaches the answer after our stem (PL-124)', async () => {
        const context = createMockContext(createMockEdsProject());
        mockRepublishStorefrontContent.mockRejectedValue(
            new PlainError(plain('Sign in to DA.live again.'), 'DA.live answered 401'),
        );

        const result = await handleRepublishContent(context, { progress: 'modal' });

        expect(result).toMatchObject({ success: false, error: 'Failed to republish content: Sign in to DA.live again.' });
    });

    /**
     * The amber dot must clear when the republish succeeds.
     *
     * `republishStorefrontContent` sets `edsStorefrontStatusSummary = 'published'`
     * on the project, but this handler returned `{ success: true }` and pushed
     * nothing — so the open dashboard kept rendering the storefront status it was
     * given at init, and the Republish tile stayed amber until the dashboard was
     * reopened.
     *
     * Its neighbour `handleRenameProject` gets this right for the same reason
     * (the title comes from the status payload, so it re-runs status). The
     * storefront status travels in that same payload —
     * `buildStatusPayload` carries `edsStorefrontStatus`.
     */
    it('pushes a status update so the tile stops showing amber', async () => {
        const context = createMockContext(createMockEdsProject());

        await handleRepublishContent(context);

        const posted = (context.panel!.webview.postMessage as jest.Mock).mock.calls.map(
            ([m]) => m?.type
        );
        expect(posted).toContain('statusUpdate');
    });

    // EDS-44: after a store change the pipeline replaces the product and category pages.
    // It needs the local projects (the shared-repository refusal) and reports its own
    // stages, and the run ends with its one sentence.
    it('hands the pipeline the state manager and a stage reporter for the store-change steps', async () => {
        const context = createMockContext(createMockEdsProject());

        await handleRepublishContent(context);

        const [params] = mockRepublishStorefrontContent.mock.calls[0];
        expect(params.stateManager).toBe(context.stateManager);
        expect(typeof params.onStage).toBe('function');
    });

    // Walk F212 (owner, 2026-11-17): what a store change did, one line each, not a paragraph.
    it('ends with what the store change did, one line each, when the pages were replaced', async () => {
        const lines = ['Now on CitiSignal: 11 category pages and 39 product pages published.', '30 old product pages removed.'];
        mockRepublishStorefrontContent.mockResolvedValue({ success: true, cdnVerified: true, storePages: lines.join(' '), storePageLines: lines });
        const context = createMockContext(createMockEdsProject());

        const result = await handleRepublishContent(context);

        expect(result).toMatchObject({ success: true, details: lines });
        expect(result).not.toHaveProperty('note');
    });

    // PL-101 slice 6: a run whose settings did not reach the live site does not end as a clean success.
    it('ends with the settings line when the settings did not reach the live site', async () => {
        const lines = ['Now on CitiSignal: 11 category pages published.'];
        const settings = 'The settings did not reach the live site.';
        mockRepublishStorefrontContent.mockResolvedValue({ success: true, cdnVerified: true, storePageLines: lines, settings });

        const result = await handleRepublishContent(createMockContext(createMockEdsProject()));

        expect(result).toMatchObject({ success: true, details: [...lines, settings] });
    });

    it('adds no lines when the store did not change', async () => {
        const result = await handleRepublishContent(createMockContext(createMockEdsProject()));

        expect(result).not.toHaveProperty('details');
    });

    // PL-101: a Republish is the Republish the Code step's fix. The republish itself checks the step
    // as it ends (PL-104 fix 10, storefrontContentRepublishService.test.ts), so every door gets it;
    // the button hands it the repository reads that check uses.
    it('hands the republish the repository reads its Republish the Code check uses', async () => {
        await handleRepublishContent(createMockContext(createMockEdsProject()));

        expect(mockRepublishStorefrontContent.mock.calls[0][0].githubFiles).toBe(mockGithubFiles);
    });

    it('does NOT push when the republish failed — nothing changed', async () => {
        mockRepublishStorefrontContent.mockResolvedValue({
            success: false,
            error: 'boom',
        });
        const context = createMockContext(createMockEdsProject());

        await handleRepublishContent(context);

        const posted = (context.panel!.webview.postMessage as jest.Mock).mock.calls.map(
            ([m]) => m?.type
        );
        expect(posted).not.toContain('statusUpdate');
    });
});
