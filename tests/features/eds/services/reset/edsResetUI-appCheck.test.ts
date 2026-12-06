/**
 * The main reset flow, pinned on the ARGUMENTS its collaborators receive.
 *
 * Mutation testing (PL-22, batch MUT-07) found the progress narration and the
 * parameter object handed to `executeEdsReset` unconstrained: every collaborator
 * is mocked, and a mock answers the same whatever it is handed. These suites read
 * what each was handed instead.
 *
 * Driven as the batch and Edit run it: reporting into the caller's window
 * (`withinEdit`), with no question of its own. Three groups:
 *
 * 1. **Before anything runs** — parameter failure, and a refusal from any
 *    pre-flight check stopping the run.
 * 2. **The AEM Code Sync check when AEM cannot say** — advisory, it continues.
 * 3. **The run** — the progress messages in order, the reset parameters
 *    (defaults, byom overlay, mesh auto-detect), and the status arc.
 *
 * What each pre-flight check answers (the DA.live guard's error, the org gate's
 * arguments, the rest of the AEM Code Sync check) moved to
 * `edsResetPreflight-appCheck.test.ts` on 2026-12-06, beside the module that
 * answers them.
 */

import {
    appCheckMeshDeps as meshDeps,
    appCheckReport as report,
    createAppCheckContext as createContext,
    createAppCheckProject as createProject,
    isAppInstalled,
    mockEnsureAdobeIOAuth,
    mockEnsureDaLiveAuth,
    mockEnsureProjectOrgContext,
    runAppCheck as run,
    vscode,
} from './edsResetUI.testUtils';
import { plain } from '@/core/utils/plainText';
import { RESET_STEP } from '@/core/utils/resetStages';

jest.setTimeout(5000);

jest.mock('@/features/eds/services/reset/edsResetService', () => ({
    executeEdsReset: jest.fn().mockResolvedValue({ success: true }),
}));
jest.mock('@/features/eds/services/reset/edsResetParams', () => ({
    ...jest.requireActual('@/features/eds/services/reset/edsResetParams'),
    extractResetParams: jest.fn().mockReturnValue({
        success: true,
        params: {
            repoOwner: 'test-owner',
            repoName: 'test-repo',
            daLiveOrg: 'test-org',
            daLiveSite: 'test-site',
            templateOwner: 'tmpl-owner',
            templateRepo: 'tmpl-repo',
            byomOverlayUrl: 'https://overlay.example',
        },
    }),
}));
// The App resolver retries an inconclusive answer after a real 2s delay.
jest.mock('@/core/utils/sleep');

import { extractResetParams } from '@/features/eds/services/reset/edsResetParams';
import { executeEdsReset } from '@/features/eds/services/reset/edsResetService';

const mockedReset = executeEdsReset as jest.MockedFunction<typeof executeEdsReset>;
const mockedParams = extractResetParams as jest.MockedFunction<typeof extractResetParams>;

beforeEach(() => {
    jest.clearAllMocks();
    (vscode.window.showWarningMessage as jest.Mock).mockResolvedValue(undefined);
    mockEnsureDaLiveAuth.mockResolvedValue({ authenticated: true });
    mockEnsureAdobeIOAuth.mockResolvedValue({ authenticated: true });
    mockEnsureProjectOrgContext.mockResolvedValue({ reachable: true });
    isAppInstalled.mockResolvedValue({ isInstalled: true });
});

describe('resetEdsProjectWithUI — before anything runs', () => {
    it('returns the extraction error and asks nothing when the params cannot be read', async () => {
        mockedParams.mockReturnValueOnce({ success: false, error: plain('no repo recorded') });

        const result = await run(createProject());

        expect(result).toEqual({ success: false, error: 'no repo recorded' });
        expect(vscode.window.showWarningMessage).not.toHaveBeenCalled();
        expect(mockedReset).not.toHaveBeenCalled();
    });

    // The window's asker puts each pre-flight question to its check; what each check answers is
    // pinned in the edsResetPreflight suites. Here: a refusal from any of them stops this door.
    it.each([
        ['the DA.live sign-in', () => mockEnsureDaLiveAuth.mockResolvedValue({ authenticated: false }),
            { errorType: 'DALIVE_AUTH_REQUIRED' }],
        ['the Adobe sign-in', () => mockEnsureAdobeIOAuth.mockResolvedValue({ authenticated: false }),
            { errorType: 'ADOBE_AUTH_REQUIRED' }],
        ['the Adobe organization', () => mockEnsureProjectOrgContext.mockResolvedValue({ reachable: false }),
            { errorType: 'ORG_MISMATCH' }],
        ['the missing App, dismissed', () => isAppInstalled.mockResolvedValue({ isInstalled: false }),
            { cancelled: true }],
    ])('stops before the reset when %s refuses', async (_label, refuse, answer) => {
        refuse();

        const result = await run(createProject());

        expect(result).toMatchObject({ success: false, ...answer });
        expect(mockedReset).not.toHaveBeenCalled();
    });
});

// The rest of the App check is pinned in `edsResetPreflight-appCheck.test.ts`.
describe('resetEdsProjectWithUI — the AEM Code Sync check, when AEM cannot say', () => {
    it('continues WITHOUT the install prompt when the check is undetermined, naming the status', async () => {
        isAppInstalled.mockResolvedValue({ isInstalled: false, transient: true, httpStatus: 503 });
        const context = createContext();

        await run(createProject(), context);

        expect(vscode.window.showWarningMessage).not.toHaveBeenCalled();
        expect(mockedReset).toHaveBeenCalled();
        expect(context.logger.warn).toHaveBeenCalledWith(
            expect.stringContaining('Could not verify AEM Code Sync on test-owner/test-repo (HTTP 503)'),
        );
    });

    it('says "no response" when the undetermined check carried no HTTP status', async () => {
        isAppInstalled.mockResolvedValue({ isInstalled: false, transient: true, noCredential: true });
        const context = createContext();

        await run(createProject(), context);

        expect(context.logger.warn).toHaveBeenCalledWith(
            expect.stringContaining('(HTTP no response)'),
        );
    });
});

describe('resetEdsProjectWithUI — the run', () => {
    it('narrates the four pre-flight checks in order, then each pipeline step', async () => {
        await run(createProject());

        // Four checks under ONE stage, each naming what it is asking about, and
        // then the pipeline's own steps with the count they know up front.
        expect(report.mock.calls).toEqual([
            ['Checking requirements', 'Your DA.live sign-in'],
            ['Checking requirements', 'Your Adobe sign-in'],
            ['Checking requirements', 'The Adobe organization'],
            ['Checking requirements', 'The GitHub app on your repo'],
        ]);

        const onProgress = mockedReset.mock.calls[0][4]!;
        onProgress({ step: RESET_STEP.publishingCodeAndSettings, totalSteps: 11, message: 'Publishing the code' });
        // The step's own name is the stage, with its position; its passing message is the
        // line under it (since 2026-10-16).
        expect(report).toHaveBeenLastCalledWith('Publishing code and settings', 'Publishing the code', { index: 2, total: 11 });
    });

    // The block library and the CDN check are the reset's own decision, for every door (PL-104 fix 1).
    it('hands executeEdsReset the extracted params, the stamped overlay URL and the reset choices', async () => {
        const context = createContext();

        await run(createProject(), context);

        expect(mockedReset).toHaveBeenCalledWith(
            expect.objectContaining({
                repoOwner: 'test-owner',
                repoName: 'test-repo',
                daLiveOrg: 'test-org',
                daLiveSite: 'test-site',
                templateOwner: 'tmpl-owner',
                byomOverlayUrl: 'https://overlay.example?org=test-org&site=test-site&key=test-secret',
                includeBlockLibrary: true,
                verifyCdn: true,
                redeployMesh: false,
            }),
            context,
            expect.anything(),
            meshDeps,
            expect.any(Function),
        );
    });

    it.each([
        ['a project with a mesh redeploys it', true, true],
        ['a project with no mesh does not', false, false],
    ])('redeployMesh: %s', async (_label, hasMesh, expected) => {
        await run(createProject(hasMesh), createContext());

        expect(mockedReset.mock.calls[0][0].redeployMesh).toBe(expected);
    });

    it('saves the project as resetting, then restores its status when done', async () => {
        const statuses: string[] = [];
        const project = createProject();

        await run(project, createContext(statuses));

        expect(statuses).toEqual(['resetting', 'running']);
        expect(project.status).toBe('running');
    });

    it('restores the status even when the reset throws', async () => {
        mockedReset.mockRejectedValueOnce(new Error('pipeline died'));
        const project = createProject();

        await expect(run(project)).rejects.toThrow('pipeline died');

        expect(project.status).toBe('running');
    });
});
