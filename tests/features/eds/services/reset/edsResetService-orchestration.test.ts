/**
 * EDS Reset Service — what its steps HAND their collaborators.
 *
 * The name migration, the repo reset, the code sync, the permission grant, the
 * config step and the content pipeline, each asserted by the arguments it
 * receives and the progress the caller sees. The result of a reset and the
 * final steps live in `edsResetFinalize.test.ts`.
 */

const mockCodeServed = jest.fn();
jest.mock('@/features/eds/services/storefront/codeServed', () => ({
    ...jest.requireActual('@/features/eds/services/storefront/codeServed'),
    confirmStorefrontCodeServed: (...args: unknown[]) => mockCodeServed(...args),
}));

import {
    CATALOG_MENU_SITE,
    helixInstance,
    mockExecuteEdsPipeline,
    mockHelixService,
    mockMigrate,
    mockPreviewCode,
    mockPublishConfig,
    mockPutBackCatalogMenu,
    mockResetRepoToTemplate,
    mockTakeOutCatalogMenu,
    mockTakeOutProductPages,
    mockTokenProvider,
    pipelineProgressCallback,
    resetOrchestrationMocks,
    runReset,
    REPO_RESULT,
    SERVICES,
} from './edsResetService.orchestrationHarness';
import { mockEnsureDaLiveAuth } from './edsResetService.sharedMocks';

import { RESET_STEP } from '@/core/utils/resetStages';
import { projectBlockLibraries } from '@/features/components/services/blockLibraryLoader';
import type { CodePatchResult } from '@/features/eds/services/patches/codePatchRegistry';

import { lostGrantsMessage } from '@/features/eds/services/configService/lostGrantsMessage';
import { DaLiveContentOperations } from '@/features/eds/services/daLive/daLiveContentOperations';
import { DaLiveSourceOperations } from '@/features/eds/services/daLive/daLiveSourceOperations';
import {
    configureDaLivePermissions,
    getDaLiveAuthService,
    getGitHubServices,
} from '@/features/eds/handlers/edsHelpers';
import { DaLiveAuthError, GitHubAppNotInstalledError } from '@/features/eds/services/types';
import { plain } from '@/core/utils/plainText';
import { createMockPipelineResult } from '../../../../helpers/pipelineResultFake';
import { createMockProject } from '../../../../helpers/projectFake';
import type { LeftoverPagesResult } from '@/features/eds/services/storefront/leftoverPages';

jest.setTimeout(5000);

beforeEach(() => {
    resetOrchestrationMocks();
    mockCodeServed.mockResolvedValue({ files: [] });
});

// =============================================================================
// Step 0: name migration
// =============================================================================

describe('executeEdsReset - storefront name migration', () => {
    it('hands the migration the params, the project, the content ops and the injected config service', async () => {
        const { params, project, context } = await runReset();

        expect(mockMigrate).toHaveBeenCalledWith(
            params,
            project,
            expect.any(DaLiveContentOperations),
            SERVICES.configService,
            context.logger
        );
    });

    it('stops before touching the repo when the migration reports an error', async () => {
        mockMigrate.mockResolvedValue({
            skipped: false,
            migrated: false,
            error: 'Migration failed',
        });

        const { result } = await runReset();

        expect(result).toStrictEqual({ success: false, error: 'Migration failed' });
        expect(mockResetRepoToTemplate).not.toHaveBeenCalled();
    });

    it('names the admins a failed migration lost in the failure itself', async () => {
        mockMigrate.mockResolvedValue({
            skipped: false,
            migrated: false,
            error: plain('Migration failed.'),
            lostGrants: ['a***@example.com'],
        });

        const { result } = await runReset();

        expect(result.error).toBe(
            `Migration failed. ${lostGrantsMessage(['a***@example.com'], plain('The old site configuration was removed'))}`,
        );
    });

    it('reports lost admin grants as a step-0 warning and carries on', async () => {
        mockMigrate.mockResolvedValue({
            skipped: false,
            migrated: true,
            lostGrants: ['a***@example.com'],
        });

        const { result, progress } = await runReset();

        expect(progress[0]).toStrictEqual({
            step: 0,
            totalSteps: 11,
            message: `⚠️ ${lostGrantsMessage(['a***@example.com'], plain('Storefront name migration completed'))}`,
        });
        expect(result.success).toBe(true);
    });

    it('does not report a step-0 warning when no grants were lost', async () => {
        const { progress } = await runReset();

        expect(progress.some((p) => p.step === 0)).toBe(false);
    });
});

// =============================================================================
// Steps 1-2: repo reset, then code sync, permissions and the config step
// =============================================================================

describe('executeEdsReset - repo, code sync and permissions', () => {
    it('resets the repo with the params, the context, the GitHub file ops and the own content', async () => {
        const { params, context } = await runReset();

        const { fileOperations } = getGitHubServices(context.context.secrets);
        // The own DA.live content: a reset that keeps it reads its label sheets (EDS-40).
        expect(mockResetRepoToTemplate).toHaveBeenCalledWith(
            params,
            context,
            fileOperations,
            expect.any(Function),
            expect.objectContaining({ listDirectory: expect.any(Function) }),
        );
    });

    it('previews the whole repo through a Helix service built on the DA.live token provider', async () => {
        const { context, progress } = await runReset();

        const { tokenService } = getGitHubServices(context.context.secrets);
        expect(mockHelixService).toHaveBeenCalledWith(
            context.logger,
            tokenService,
            mockTokenProvider
        );
        expect(mockPreviewCode).toHaveBeenCalledWith('test-owner', 'test-repo', '/*');
        expect(progress).toContainEqual({
            step: RESET_STEP.publishingCodeAndSettings,
            totalSteps: 11,
            message: 'Publishing the code',
        });
        expect(progress).toContainEqual({
            step: RESET_STEP.publishingCodeAndSettings,
            totalSteps: 11,
            message: 'Code published',
        });
    });

    it('publishes the code again AFTER the site config step when the first publish failed', async () => {
        // Owner decision 2026-10-22: a site whose config is missing refuses the
        // first publish ("config for site not found"); step 7 writes it.
        const order: string[] = [];
        mockPreviewCode
            .mockImplementationOnce(async () => {
                order.push('publish');
                throw new Error('config for site not found');
            })
            .mockImplementation(async () => {
                order.push('publish');
            });
        mockPublishConfig.mockImplementationOnce(async () => {
            order.push('register');
            return { configWritten: true };
        });

        const { result } = await runReset();

        expect(order).toEqual(['publish', 'register', 'publish']);
        expect(result.success).toBe(true);
        expect(result).not.toHaveProperty('codeNotPublished');
    });

    it('publishes once when the first publish landed', async () => {
        await runReset();

        expect(mockPreviewCode).toHaveBeenCalledTimes(1);
    });

    it('carries on past a failed code sync, and says so on the result when it never lands', async () => {
        mockPreviewCode.mockRejectedValue(new Error('helix down'));

        const { result, progress } = await runReset();

        expect(result.success).toBe(true);
        expect(result.codeNotPublished).toMatch(/could not be published/);
        expect(result.codeNotPublished).not.toMatch(/helix down/);
        expect(mockPreviewCode).toHaveBeenCalledTimes(2);
        expect(progress).toContainEqual({
            step: RESET_STEP.publishingCodeAndSettings,
            totalSteps: 11,
            message: 'Waiting for the publish',
        });
        expect(progress).not.toContainEqual(expect.objectContaining({ message: 'Code published' }));
        expect(configureDaLivePermissions).toHaveBeenCalledTimes(1);
    });

    it('grants the signed-in user on the DA.live org/site', async () => {
        const { context, progress } = await runReset();

        expect(progress).toContainEqual({
            step: RESET_STEP.publishingCodeAndSettings,
            totalSteps: 11,
            message: 'Setting site permissions',
        });
        expect(configureDaLivePermissions).toHaveBeenCalledWith(
            mockTokenProvider,
            'test-org',
            'test-repo',
            'test@example.com',
            context.logger
        );
    });

    it('skips the permission grant when no user email is available', async () => {
        (getDaLiveAuthService as jest.Mock).mockReturnValueOnce({
            getAccessToken: jest.fn().mockResolvedValue('token'),
            getUserEmail: jest.fn().mockResolvedValue(undefined),
        });

        const { result } = await runReset();

        expect(configureDaLivePermissions).not.toHaveBeenCalled();
        expect(result.success).toBe(true);
    });

    it('forwards the config step its params, token services, logger and the service seam', async () => {
        const { params, context } = await runReset();

        const { tokenService } = getGitHubServices(context.context.secrets);
        expect(mockPublishConfig).toHaveBeenCalledWith(
            params,
            tokenService,
            mockTokenProvider,
            context.logger,
            expect.any(Function),
            SERVICES
        );
    });
});

// =============================================================================
// Steps 3-11: the content pipeline
// =============================================================================

describe('executeEdsReset - content pipeline', () => {
    it('runs the pipeline with the full option set, seeded from the repo reset', async () => {
        const codeResult: CodePatchResult = {
            patchId: 'p1',
            target: 'scripts/a.js',
            applied: false,
            reason: 'gone',
        };
        mockResetRepoToTemplate.mockResolvedValue({
            ...REPO_RESULT,
            canonicalCodePatchResults: [codeResult],
        });
        const contentPatchSource = { owner: 'po', repo: 'pr', path: 'content' };
        const codePatchSource = { owner: 'po', repo: 'pr', path: 'code' };
        const brandAssets = { source: { owner: 'b', repo: 'r', branch: 'main' }, files: [] };

        const { project } = await runReset({
            contentSource: { org: 'content-org', site: 'content-site' },
            accountContentSource: { org: 'acct-org', site: 'acct-site' },
            contentPatches: ['cp'],
            contentPatchSource,
            codePatches: ['kp'],
            codePatchSource,
            brandAssets,
            byomOverlayUrl: 'https://byom.example.com',
        });

        expect(mockExecuteEdsPipeline.mock.calls[0][0]).toStrictEqual({
            repoOwner: 'test-owner',
            repoName: 'test-repo',
            daLiveOrg: 'test-org',
            daLiveSite: 'test-repo',
            clearExistingContent: true,
            skipContent: false,
            contentSource: { org: 'content-org', site: 'content-site' },
            // The authored-pages sheet refresh before the bulk publish (EDS-61).
            beforeContentPublish: expect.any(Function),
            accountContentSource: { org: 'acct-org', site: 'acct-site' },
            contentPatches: ['cp'],
            contentPatchSource,
            includeBlockLibrary: false,
            codePatches: ['kp'],
            codePatchSource,
            brandAssets,
            patchReport: {
                results: [
                    {
                        kind: 'code',
                        patchId: 'p1',
                        target: 'scripts/a.js',
                        applied: false,
                        reason: 'gone',
                    },
                ],
            },
            // The project's libraries (none ticked: the always-included ones), whose
            // sites the block library reads, and no added demo.
            blockLibraries: projectBlockLibraries(undefined, 'citisignal'),
            demoContentSource: undefined,
            purgeCache: true,
            skipPublish: false,
            byomOverlayUrl: 'https://byom.example.com',
            project,
        });
    });

    it('skips content when there is no content source, and starts from an empty patch report', async () => {
        mockResetRepoToTemplate.mockResolvedValue({
            ...REPO_RESULT,
            canonicalCodePatchResults: undefined,
        });

        await runReset({ includeBlockLibrary: true });

        expect(mockExecuteEdsPipeline.mock.calls[0][0]).toEqual(
            expect.objectContaining({
                skipContent: true,
                contentSource: undefined,
                includeBlockLibrary: true,
                patchReport: { results: [] },
            })
        );
    });

    it('hands the pipeline the content ops, the file ops, the Helix service and the logger', async () => {
        const { context } = await runReset();

        const { fileOperations } = getGitHubServices(context.context.secrets);
        expect(mockExecuteEdsPipeline.mock.calls[0][1]).toStrictEqual({
            daLiveContentOps: expect.any(DaLiveContentOperations),
            githubFileOps: fileOperations,
            helixService: helixInstance,
            logger: context.logger,
        });
    });

    it('fails the reset with the pipeline error when the pipeline reports failure', async () => {
        mockExecuteEdsPipeline.mockResolvedValue({
            success: false,
            error: plain("The content couldn't be copied to DA.live."),
            agentDetail: 'copy 500',
        });

        const { result } = await runReset();

        expect(result).toStrictEqual({
            success: false,
            error: 'The reset stopped at "Publishing code and settings". The content couldn\'t be copied to DA.live.',
            agentDetail: 'copy 500',
        });
    });

    it('fails the reset with a generic message when the pipeline fails without one', async () => {
        mockExecuteEdsPipeline.mockResolvedValue({ success: false });

        const { result } = await runReset();

        expect(result).toStrictEqual({
            success: false,
            error: 'The reset stopped at "Publishing code and settings". Content pipeline failed.',
        });
    });

    it('reports the session expiry and the resume on the content-copy step around a DA.live re-auth', async () => {
        mockExecuteEdsPipeline
            .mockRejectedValueOnce(new DaLiveAuthError(plain('expired')))
            .mockResolvedValueOnce(
                createMockPipelineResult({ contentFilesCopied: 3, libraryPaths: [] })
            );

        const { progress } = await runReset();

        const copying = progress
            .filter((p) => p.step === RESET_STEP.copyingContent)
            .map((p) => p.message);
        expect(copying).toStrictEqual(['Sign in to DA.live again', 'Resuming the content copy']);
    });

    it('says where the reset stopped when the DA.live sign-in is cancelled', async () => {
        mockExecuteEdsPipeline.mockRejectedValue(new DaLiveAuthError(plain('expired')));
        mockEnsureDaLiveAuth.mockResolvedValue({ authenticated: false, cancelled: true });

        const { result } = await runReset();

        expect(result).toStrictEqual({
            success: false,
            error: 'The reset stopped at "Copying the content". The DA.live sign-in was cancelled.',
        });
    });
});

describe('executeEdsReset - what it counts and hands on', () => {
    it('counts the mesh redeploy as a twelfth step on every progress line', async () => {
        const { progress } = await runReset({ redeployMesh: true });

        expect(progress.length).toBeGreaterThan(0);
        expect(new Set(progress.map((p) => p.totalSteps))).toStrictEqual(new Set([12]));
    });
});

describe('executeEdsReset - a step that throws', () => {
    it('names the missing GitHub App, with the repo and the link that installs it', async () => {
        mockResetRepoToTemplate.mockRejectedValue(
            new GitHubAppNotInstalledError('acme', 'shop', 'https://github.com/apps/aem-code-sync')
        );

        const { result } = await runReset();

        expect(result).toStrictEqual({
            success: false,
            error: 'GitHub App not installed. Code sync requires the AEM Code Sync app.',
            errorType: 'GITHUB_APP_NOT_INSTALLED',
            errorDetails: {
                owner: 'acme',
                repo: 'shop',
                installUrl: 'https://github.com/apps/aem-code-sync',
            },
        });
    });

    it('says any other failure in our words, with the raw ones for an agent and no error type', async () => {
        mockResetRepoToTemplate.mockRejectedValue(new Error('GitHub is down'));

        const { result } = await runReset();

        expect(result).toStrictEqual({
            success: false,
            error: "The reset couldn't start.",
            agentDetail: 'GitHub is down',
        });
    });
});

describe('executeEdsReset - the product pages the overlay published (EDS-26)', () => {
    it('removes them BEFORE the content pipeline, whose last step pre-warms the current catalog', async () => {
        const { params, context } = await runReset();

        expect(mockTakeOutProductPages.mock.invocationCallOrder[0]).toBeLessThan(
            mockExecuteEdsPipeline.mock.invocationCallOrder[0]
        );
        expect(mockTakeOutProductPages).toHaveBeenCalledTimes(1);
        expect(mockTakeOutProductPages).toHaveBeenCalledWith(
            params,
            context,
            expect.objectContaining({
                daLiveContentOps: expect.any(DaLiveSourceOperations),
                tokenProvider: mockTokenProvider,
            }),
            expect.any(Function)
        );
    });

    it('carries the sentence on the result, beside the category pages one', async () => {
        mockTakeOutProductPages.mockResolvedValue({
            sentence: 'Removed 40 product pages from o/r, live and preview.',
            problem: false,
        });
        mockPutBackCatalogMenu.mockResolvedValue({ sentence: 'Published 3 category pages.', problem: false });

        const { result } = await runReset();

        expect(result).toMatchObject({
            success: true,
            productPages: 'Removed 40 product pages from o/r, live and preview.',
            catalogMenu: 'Published 3 category pages.',
        });
    });

    it('adds nothing to the result when there were no product pages to remove', async () => {
        const { result } = await runReset();
        expect(result).not.toHaveProperty('productPages');
    });
});

describe('executeEdsReset - the pages left over from before (EDS-33)', () => {
    it('carries what the pipeline did with them on the result', async () => {
        const leftoverPages: LeftoverPagesResult = {
            status: 'not-listed',
            removed: 0,
            summary: plain('Pages from before the reset may still be live.'),
        };
        mockExecuteEdsPipeline.mockResolvedValue(
            createMockPipelineResult({
                contentFilesCopied: 3,
                libraryPaths: [],
                leftoverPages,
            })
        );

        const { result } = await runReset();

        expect(result).toMatchObject({ success: true, leftoverPages });
    });

    it('adds nothing to the result when there were none', async () => {
        mockExecuteEdsPipeline.mockResolvedValue(
            createMockPipelineResult({
                contentFilesCopied: 3,
                libraryPaths: [],
                leftoverPages: {
                    status: 'none',
                    removed: 0,
                    summary: plain('No pages from before the reset were left.'),
                },
            })
        );

        const { result } = await runReset();

        expect(result).not.toHaveProperty('leftoverPages');
    });
});

describe('executeEdsReset - what the content pipeline could not do (EDS-55)', () => {
    it('carries the pipeline’s sentences on the result', async () => {
        const summary = plain('2 pages the source has are missing from this storefront: /cart, /checkout');
        mockExecuteEdsPipeline.mockResolvedValue(
            createMockPipelineResult({
                contentFilesCopied: 3,
                libraryPaths: [],
                warnings: [summary],
            })
        );

        const { result } = await runReset();

        expect(result).toMatchObject({ success: true, pipelineWarnings: [summary] });
    });

    it('adds nothing to the result when the pipeline had nothing to say', async () => {
        mockExecuteEdsPipeline.mockResolvedValue(
            createMockPipelineResult({
                contentFilesCopied: 3,
                libraryPaths: [],
            })
        );

        const { result } = await runReset();

        expect(result).not.toHaveProperty('pipelineWarnings');
    });
});

describe('executeEdsReset - category pages and the catalog menu (EDS-24)', () => {
    it('takes them out BEFORE the content pipeline and puts them back AFTER it, on the same site', async () => {
        const { params, context } = await runReset();

        const takeOut = mockTakeOutCatalogMenu.mock.invocationCallOrder[0];
        const pipeline = mockExecuteEdsPipeline.mock.invocationCallOrder[0];
        const putBack = mockPutBackCatalogMenu.mock.invocationCallOrder[0];
        expect(takeOut).toBeLessThan(pipeline);
        expect(pipeline).toBeLessThan(putBack);

        expect(mockTakeOutCatalogMenu).toHaveBeenCalledWith(
            params,
            context,
            expect.objectContaining({
                daLiveContentOps: expect.any(DaLiveContentOperations),
                tokenProvider: mockTokenProvider,
            }),
            expect.any(Function)
        );
        expect(mockPutBackCatalogMenu).toHaveBeenCalledWith(
            params,
            CATALOG_MENU_SITE,
            context.logger,
            expect.any(Function)
        );
    });

    it("carries the step's sentence on the result, so the agent and the SC see the clash report", async () => {
        mockPutBackCatalogMenu.mockResolvedValue({
            sentence: "Left 1 page alone because Demo Builder didn't write it.",
            problem: false,
        });

        const { result } = await runReset();

        expect(result).toMatchObject({
            success: true,
            catalogMenu: "Left 1 page alone because Demo Builder didn't write it.",
        });
        expect(result).not.toHaveProperty('pageWarnings');
    });

    // "13 category pages couldn't be published" reached only the Debug Logs (2026-10-23).
    it('carries a step that left pages undone as a warning too', async () => {
        const undone = "13 category pages couldn't be published; republish the storefront to try again.";
        mockPutBackCatalogMenu.mockResolvedValue({ sentence: undone, problem: true });

        const { result } = await runReset();

        expect(result).toMatchObject({ success: true, catalogMenu: undone, pageWarnings: [undone] });
    });

    it('adds nothing to the result when the storefront has no catalog menu', async () => {
        const { result } = await runReset();
        expect(result).not.toHaveProperty('catalogMenu');
    });

    it('does not put anything back when the content pipeline fails', async () => {
        mockExecuteEdsPipeline.mockResolvedValue({ success: false, error: 'copy failed' });

        await runReset();

        expect(mockTakeOutCatalogMenu).toHaveBeenCalled();
        expect(mockPutBackCatalogMenu).not.toHaveBeenCalled();
    });
});

describe('executeEdsReset - pipeline progress mapping', () => {
    // 'something-new' stands for any operation the map does not name: it falls back
    // to the content-copy step (`edsResetContentStep.ts`).
    it.each<[string, keyof typeof RESET_STEP]>([
        ['content-clear', 'clearingOldContent'],
        ['content-copy', 'copyingContent'],
        ['block-library', 'settingUpAuthoring'],
        ['eds-settings', 'settingUpAuthoring'],
        ['cache-purge', 'publishingPages'],
        ['sheet-publish', 'publishingPages'],
        ['library-publish', 'publishingPages'],
        ['leftover-pages', 'removingOldPages'],
        ['page-check', 'checkingCopiedPages'],
        ['catalog-prewarm', 'warmingProductPages'],
        ['something-new', 'copyingContent'],
    ])('maps %s to the %s step with the message unchanged', async (operation, stage) => {
        const { progress } = await runReset();
        progress.length = 0;

        pipelineProgressCallback()({ operation, message: 'Working', current: 2, total: 9 });

        expect(progress).toStrictEqual([
            { step: RESET_STEP[stage], totalSteps: 11, message: 'Working' },
        ]);
    });

    // The publish's progress numbers are HALF-way numbers during its preview, so the
    // reset no longer turns them into a page count: the pipeline's own message
    // already carries the real one (2026-10-16).
    it('passes content-publish progress through as the pipeline worded it', async () => {
        const { progress } = await runReset();
        progress.length = 0;

        pipelineProgressCallback()({
            operation: 'content-publish',
            message: 'Previewing the pages: 3 of 64 pages',
            current: 1,
            total: 64,
        });

        expect(progress).toStrictEqual([
            {
                step: RESET_STEP.publishingPages,
                totalSteps: 11,
                message: 'Previewing the pages: 3 of 64 pages',
            },
        ]);
    });
});

// =============================================================================
// PL-101: the steps a reset leaves to finish
// =============================================================================

describe('executeEdsReset - the project\'s Finish Setup steps', () => {
    it('saves Republish the Code with the files the live site still did not serve', async () => {
        mockCodeServed.mockResolvedValue({ files: ['scripts/commerce.js'], sentence: '1 code file did not reach the live site.' });

        const { project, result } = await runReset();

        expect(result.success).toBe(true);
        expect(project.finishSetup).toStrictEqual({ 'republish-code': { files: ['scripts/commerce.js'] } });
    });

    // The second publish failed too, and the served-code check found nothing to name (it could
    // not run): the step still exists, checking the two files every storefront page loads.
    it("saves Republish the Code with the template's own files when the code could not be published at all", async () => {
        mockPreviewCode.mockRejectedValue(new Error('helix down'));

        const { project } = await runReset();

        expect(project.finishSetup).toStrictEqual({
            'republish-code': { files: ['scripts/aem.js', 'styles/styles.css'] },
        });
    });

    it.each([
        ['was not written', { configWritten: false }, {}],
        ['was refused (403)', { configWritten: false, refused: true }, { refused: true }],
    ])('saves Repair the Site Configuration when the site configuration %s', async (_why, result, record) => {
        mockPublishConfig.mockResolvedValue(result);

        const { project } = await runReset();

        expect(project.finishSetup).toStrictEqual({ 'site-config': record });
    });

    it('saves the settings part of the Republish step when config.json was not published', async () => {
        mockPublishConfig.mockResolvedValue({ configWritten: true, settingsNotPublished: true });
        mockCodeServed.mockResolvedValue({ files: ['scripts/commerce.js'], sentence: '1 code file did not reach the live site.' });

        const { project } = await runReset();

        const record = { files: ['scripts/commerce.js'], settings: true };
        expect(project.finishSetup).toStrictEqual({ 'republish-code': record });
    });

    it('replaces an earlier record when the site serves everything (no stale step)', async () => {
        const { project } = await runReset({
            project: createMockProject({
                selectedPackage: 'citisignal',
                selectedStack: 'eds-paas',
                finishSetup: {
                    'republish-code': { files: ['scripts/old.js'], settings: true, state: 'done' },
                    'site-config': { refused: true },
                },
            }),
        });

        expect(project).not.toHaveProperty('finishSetup');
    });
});
