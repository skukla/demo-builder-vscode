/**
 * Reset steps 8-11 (`edsResetContentStep`): the broken-links record the content
 * copy leaves on the project, the pipeline's arguments, its failure, and the
 * progress it reports.
 *
 * The re-auth retry is pinned in `edsResetContentStep-daLiveReauth.test.ts`. The
 * pipeline's arguments and progress lived in `edsResetService-orchestration.test.ts`
 * until 2026-12-06. What neither constrained, found by
 * the first mutation run of this module on its own (EDS-8, 2026-10-08): the
 * record is replaced only when content was copied afresh, so a kept-content reset
 * and a reset with no content source both leave the last record standing.
 */

import {
    helixInstance,
    mockEnsureDaLiveAuth,
    mockExecuteEdsPipeline,
    mockResetRepoToTemplate,
    pipelineProgressCallback,
    resetOrchestrationMocks,
    runReset,
    REPO_RESULT,
} from './edsResetService.orchestrationHarness';
import { plain } from '@/core/utils/plainText';
import { RESET_STEP } from '@/core/utils/resetStages';
import { withAlwaysIncludedBlockLibraries } from '@/features/components/services/blockLibraryLoader';
import { getGitHubServices } from '@/features/eds/handlers/edsHelpers';
import { DaLiveContentOperations } from '@/features/eds/services/daLive/daLiveContentOperations';
import type { CodePatchResult } from '@/features/eds/services/patches/codePatchRegistry';
import { DaLiveAuthError } from '@/features/eds/services/types';
import { brokenLinksSentence } from '@/features/eds/services/storefront/brokenLinksRecord';
import { writeBlocksNeedingExamples } from '@/features/eds/services/blockLibrary/examplesNeededRecord';

const mockPublishAuthoredListStep = jest.fn().mockResolvedValue(undefined);
jest.mock('@/features/eds/services/catalogMenu/catalogMenuStep', () => ({
    ...jest.requireActual('@/features/eds/services/catalogMenu/catalogMenuStep'),
    publishAuthoredListStep: (...a: unknown[]) => mockPublishAuthoredListStep(...a),
}));

import type { PatchReport } from '@/features/eds/services/patches/patchReportHelper';
import type { Project } from '@/types/base';
import { createMockProject, edsStorefrontInstance } from '../../../../helpers/projectFake';
import { createMockPipelineResult } from '../../../../helpers/pipelineResultFake';

jest.setTimeout(5000);

const OLD_LINKS = [{ link: '/old', pages: ['/index'] }];
const NEW_LINKS = [{ link: '/new', pages: ['/about'] }];
const CONTENT_SOURCE = { org: 'robin', site: 'isle5-content' };

function storefrontProject(): Project {
    return createMockProject({
        selectedPackage: 'citisignal',
        selectedStack: 'eds-paas',
        componentInstances: {
            'eds-storefront': { ...edsStorefrontInstance(), metadata: { brokenLinks: OLD_LINKS } },
        },
    });
}

function brokenLinks(project: Project): unknown {
    return project.componentInstances?.['eds-storefront']?.metadata?.brokenLinks;
}

beforeEach(() => {
    resetOrchestrationMocks();
    // The pipeline reports the links its copy found broken on the report it was handed.
    mockExecuteEdsPipeline.mockImplementation(async (options: { patchReport: PatchReport }) => {
        options.patchReport.brokenLinks = NEW_LINKS.map((l) => ({ ...l, pages: [...l.pages] }));
        return createMockPipelineResult({ contentFilesCopied: 3, libraryPaths: [] });
    });
});

describe('runContentPipeline - the broken-links record', () => {
    it('replaces the record with what the fresh copy found, and names them in the result', async () => {
        const project = storefrontProject();

        const { result } = await runReset({ project, contentSource: CONTENT_SOURCE });

        expect(brokenLinks(project)).toStrictEqual(NEW_LINKS);
        expect(result.brokenLinks).toBe(brokenLinksSentence(NEW_LINKS));
    });

    it('keeps the last record when the SC kept the current content, and says nothing of it', async () => {
        const project = storefrontProject();

        const { result } = await runReset({ project, contentSource: CONTENT_SOURCE, keepContent: true });

        expect(brokenLinks(project)).toStrictEqual(OLD_LINKS);
        expect(result).not.toHaveProperty('brokenLinks');
    });

    it('keeps the last record when the storefront has no content source to copy', async () => {
        const project = storefrontProject();

        await runReset({ project });

        expect(brokenLinks(project)).toStrictEqual(OLD_LINKS);
    });
});

// EDS-71 step 4c: the Draft Examples tile counts the blocks the rebuilt list left on a placeholder.
describe('runContentPipeline - the blocks still needing an example', () => {
    const neededOf = (project: Project): unknown =>
        project.componentInstances?.['eds-storefront']?.metadata?.blocksNeedingExamples;

    it('records what the rebuilt list left on a placeholder', async () => {
        mockExecuteEdsPipeline.mockResolvedValue(
            createMockPipelineResult({ blocksNeedingExamples: ['carousel', 'tabs'] }),
        );
        const project = storefrontProject();

        await runReset({ project, contentSource: CONTENT_SOURCE });

        expect(neededOf(project)).toStrictEqual(['carousel', 'tabs']);
    });

    it('keeps the last record when the list was not rebuilt', async () => {
        mockExecuteEdsPipeline.mockResolvedValue(createMockPipelineResult({}));
        const project = storefrontProject();
        writeBlocksNeedingExamples(project, ['tabs']);

        await runReset({ project, contentSource: CONTENT_SOURCE });

        expect(neededOf(project)).toStrictEqual(['tabs']);
    });
});

/**
 * EDS-61: reset takes the authored-pages sheet out before it re-publishes the content. When
 * that take-out failed, the old sheet is still live during the bulk publish, so the pipeline's
 * hook refreshes it first — only where the record says it is live (the failed take-out kept
 * that flag). The take-out's own sentence already reports the failure.
 */
describe('runContentPipeline - the authored-pages sheet before the bulk publish', () => {
    it('hands the pipeline a hook that refreshes a sheet still live, on this storefront', async () => {
        const project = storefrontProject();

        await runReset({ project, contentSource: CONTENT_SOURCE });
        await mockExecuteEdsPipeline.mock.calls[0][0].beforeContentPublish?.();

        expect(mockPublishAuthoredListStep).toHaveBeenCalledTimes(1);
        const [passed, site, options] = mockPublishAuthoredListStep.mock.calls[0];
        expect(passed).toBe(project);
        expect(typeof site.categoryPages.publishAuthoredSheet).toBe('function');
        expect(options).toEqual({ onlyWhenPublished: true });
    });

    // The overlay is on exactly when the reset carries one, not read again from the settings.
    it.each([
        ['on when the reset carries an overlay URL', 'https://byom.example.com', true],
        ['off when it carries none', undefined, false],
    ])('tells the hook the overlay is %s', async (_label, byomOverlayUrl, overlay) => {
        await runReset({ project: storefrontProject(), contentSource: CONTENT_SOURCE, byomOverlayUrl });
        await mockExecuteEdsPipeline.mock.calls[0][0].beforeContentPublish?.();

        expect(mockPublishAuthoredListStep.mock.calls[0][1].overlay).toBe(overlay);
    });
});

// MOVED from `edsResetService-orchestration.test.ts` on 2026-12-06, assertions unchanged:
// they pin what this module hands the pipeline and reports, and a suite is scored
// against the module it is named for. The harness's plain pipeline answer, not the
// broken-links one above: the option set is read back whole.
describe('executeEdsReset - content pipeline', () => {
    beforeEach(resetOrchestrationMocks);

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
            blockLibraries: withAlwaysIncludedBlockLibraries(undefined, 'citisignal'),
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
