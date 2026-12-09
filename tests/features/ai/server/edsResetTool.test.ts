/**
 * reset_project on an Edge Delivery project — confirm gate, auth handoffs
 * (github/dalive/adobe), param-extraction failure, the captured per-step
 * timeline, and the re-runnable failure contract. The EDS service layer + auth
 * are mocked. The headless half of the same tool is in
 * resetProjectTool-headless.test.ts.
 */

jest.mock('@/features/lifecycle/services/projectResetService', () => ({
    executeProjectReset: jest.fn(async () => ({ success: true, meshRedeployed: false })),
}));

jest.mock('@/features/eds/services/reset/edsResetService', () => ({
    executeEdsReset: jest.fn(),
}));
jest.mock('@/features/eds/services/reset/edsResetParams', () => ({
    ...jest.requireActual('@/features/eds/services/reset/edsResetParams'),
    extractResetParams: jest.fn(),
}));
jest.mock('@/features/eds/handlers/edsHelpers', () => ({
    getGitHubServices: jest.fn(),
    getDaLiveAuthService: jest.fn(),
    tryCreateDaLiveTokenProvider: jest.fn(() => undefined),
    resolveByomOverlayConfig: jest.fn(
        (fromConfigUrl: string | undefined, org: string, site: string) =>
            fromConfigUrl ? `${fromConfigUrl}?org=${org}&site=${site}&key=test-secret` : undefined
    ),
}));
jest.mock('@/features/eds/services/daLive/daLiveTokenProviders', () => ({
    createDaLiveServiceTokenProvider: jest.fn(() => ({})),
}));
// The added demo's source check (owner, 2026-11-14): faked, reachable unless a case says otherwise.
jest.mock('@/features/eds/services/reset/demoSourceCheck', () => ({
    ...jest.requireActual('@/features/eds/services/reset/demoSourceCheck'),
    checkDemoSource: jest.fn(),
}));
// The AEM Code Sync app check answers installed; its refusal is in edsResetTool-preflight.test.ts.
jest.mock('@/features/eds/services/appInstallationResolver', () => ({
    ...jest.requireActual('@/features/eds/services/appInstallationResolver'),
    resolveAppInstallation: jest.fn(async () => ({ kind: 'installed' })),
}));
jest.mock('@/types/typeGuards', () => ({
    isEdsProject: jest.fn(),
    getMeshComponentInstance: jest.fn(),
}));

const mockInspectToken = jest.fn();
jest.mock('@/core/di/serviceLocator', () => ({
    ServiceLocator: {
        getAuthenticationService: jest.fn(() => ({
            getTokenManager: () => ({ inspectToken: mockInspectToken }),
        })),
        getCommandExecutor: jest.fn(() => ({ execute: jest.fn() })),
    },
}));
jest.mock('@/features/ai/server/adobeTargetStore', () => ({
    getAdobeTarget: jest.fn(() => ({ orgId: 'org-stored' })),
    runWithAdobeTarget: jest.fn(async (fn: () => Promise<unknown>) => fn()),
}));

import { plain, PlainError } from '@/core/utils/plainText';
import { outcomeOf } from '@/features/ai/server/agentOutcome';
import { registerResetProjectTool } from '@/features/ai/server/resetProjectTool';
import { withPhaseSinks } from '@/core/utils/agentPhaseChannel';
import { OPERATION_STAGES } from '@/core/utils/operationStages';
import { RESET_STAGES } from '@/core/utils/resetStages';
import { executeProjectReset } from '@/features/lifecycle/services/projectResetService';
import { runWithAdobeTarget } from '@/features/ai/server/adobeTargetStore';
import { extractResetParams } from '@/features/eds/services/reset/edsResetParams';
import { executeEdsReset } from '@/features/eds/services/reset/edsResetService';
import { getDaLiveAuthService, getGitHubServices } from '@/features/eds/handlers/edsHelpers';
import { isEdsProject, getMeshComponentInstance } from '@/types/typeGuards';
import { CONTENT_KEPT_LINE, checkDemoSource } from '@/features/eds/services/reset/demoSourceCheck';
import { makeAddedDemo } from '../../../helpers/demoPackageFixtures';
import { createMockLogger } from '../../../helpers/loggerFake';
import { createMockHandlerContext } from '../../../helpers/handlerContextTestHelpers';
import { createMockExtensionContext } from '../../../helpers/extensionContextFake';
import { createMockStateManager } from '../../../helpers/stateManagerFake';

const executeEdsResetMock = executeEdsReset as jest.Mock;
const extractResetParamsMock = extractResetParams as jest.Mock;
const getGitHubServicesMock = getGitHubServices as jest.Mock;
const getDaLiveAuthServiceMock = getDaLiveAuthService as jest.Mock;
const isEdsProjectMock = isEdsProject as unknown as jest.Mock;
const getMeshComponentInstanceMock = getMeshComponentInstance as unknown as jest.Mock;
const checkDemoSourceMock = checkDemoSource as jest.MockedFunction<typeof checkDemoSource>;

interface CapturedDef {
    needsAuth?: unknown;
    annotations?: Record<string, boolean>;
    inputSchema?: Record<string, unknown>;
}

function fakeServer() {
    const tools = new Map<string, (args: any) => Promise<{ content: Array<{ text: string }> }>>();
    const defs = new Map<string, CapturedDef>();
    return {
        registerTool(
            name: string,
            def: unknown,
            handler: (args: any) => Promise<{ content: Array<{ text: string }> }>
        ) {
            tools.set(name, handler);
            defs.set(name, def as CapturedDef);
        },
        def(): CapturedDef {
            return defs.get('reset_project')!;
        },
        async call(args?: unknown): Promise<any> {
            return JSON.parse((await tools.get('reset_project')!(args)).content[0].text);
        },
        /** The same call, as the window reports it (`agentOutcome`). */
        async outcome(args?: unknown) {
            return outcomeOf(await tools.get('reset_project')!(args));
        },
    };
}

const getCurrentProject = jest.fn();
const ctxFactory = () =>
    createMockHandlerContext({
        stateManager: createMockStateManager({ getCurrentProject }),
        context: createMockExtensionContext(),
        logger: createMockLogger(),
    });

const PROJECT = { name: 'eds-proj', path: '/p/eds-proj' };
/** The same project carrying an Adobe org, as a project with a mesh always does. */
const WITH_ORG = { ...PROJECT, adobe: { organization: 'org-1' } };
const PARAMS = {
    repoOwner: 'me',
    repoName: 'shop',
    daLiveOrg: 'acme',
    daLiveSite: 'shop',
    templateOwner: 't',
    templateRepo: 'tpl',
};

describe('reset_project on an Edge Delivery project', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        getCurrentProject.mockResolvedValue(PROJECT);
        isEdsProjectMock.mockReturnValue(true);
        extractResetParamsMock.mockReturnValue({ success: true, params: PARAMS });
        getGitHubServicesMock.mockReturnValue({
            tokenService: { validateToken: jest.fn(async () => ({ valid: true })) },
        });
        getDaLiveAuthServiceMock.mockReturnValue({ isAuthenticated: jest.fn(async () => true) });
        getMeshComponentInstanceMock.mockReturnValue(undefined);
        checkDemoSourceMock.mockResolvedValue({ reachable: true, checked: true, message: plain(''), contentReachable: true });
        mockInspectToken.mockResolvedValue({ valid: true });
        executeEdsResetMock.mockImplementation(
            async (
                _p: unknown,
                _c: unknown,
                _tp: unknown,
                // ADR-015: the mesh-redeploy deps now sit between the token
                // provider and the progress callback.
                _deps: unknown,
                onProgress?: (x: { step: number; totalSteps: number; message: string }) => void
            ) => {
                onProgress?.({ step: 1, totalSteps: 2, message: 'Resetting repo' });
                onProgress?.({ step: 2, totalSteps: 2, message: 'Publishing' });
                return { success: true, filesReset: 12, contentCopied: 5, meshRedeployed: false };
            }
        );
    });

    it('requires confirm:true (destructive) and never runs the reset', async () => {
        const s = fakeServer();
        registerResetProjectTool(s, ctxFactory);
        const res = await s.call({});
        expect(res).toMatchObject({ destructive: true });
        expect(executeEdsResetMock).not.toHaveBeenCalled();
    });

    it('names the project it would reset in the confirm-gate refusal', async () => {
        // The wrong-window item: the agent must get a chance to notice the
        // target is wrong BEFORE confirming — an anonymous refusal gives none.
        const s = fakeServer();
        registerResetProjectTool(s, ctxFactory);
        const res = await s.call({});
        expect(res.error).toContain('eds-proj');
        expect(res).toMatchObject({ project: 'eds-proj' });
        expect(executeEdsResetMock).not.toHaveBeenCalled();
    });

    it('refuses with "no current project" when unconfirmed and nothing is open', async () => {
        // Project resolution now precedes the gate — there is nothing to
        // confirm resetting when no project is open.
        getCurrentProject.mockResolvedValue(null);
        const s = fakeServer();
        registerResetProjectTool(s, ctxFactory);
        const res = await s.call({});
        expect(res).toMatchObject({ error: expect.stringMatching(/No current project/) });
        expect(executeEdsResetMock).not.toHaveBeenCalled();
    });

    it('names the project in the success payload', async () => {
        const s = fakeServer();
        registerResetProjectTool(s, ctxFactory);
        const res = await s.call({ confirm: true });
        expect(res).toMatchObject({ reset: true, project: 'eds-proj' });
    });

    // A success that carries an error (the site configuration not written, the mesh not
    // redeployed) and a page step that left pages undone used to reach the agent nowhere
    // (2026-10-23).
    it('tells the agent what the reset finished around, and no key when it finished everything', async () => {
        const s = fakeServer();
        registerResetProjectTool(s, ctxFactory);
        expect('caveats' in (await s.call({ confirm: true }))).toBe(false);

        const configNotWritten = 'The site configuration could not be written.';
        const undone = "13 category pages couldn't be published.";
        executeEdsResetMock.mockResolvedValueOnce({
            success: true,
            filesReset: 12,
            contentCopied: 5,
            meshRedeployed: false,
            errorType: 'CONFIG_WRITE_FAILED',
            error: configNotWritten,
            pageWarnings: [undone],
        });
        const res = await s.call({ confirm: true });
        expect(res).toMatchObject({ reset: true, caveats: [configNotWritten, undone] });
    });

    // EDS-95: as repair_site_configuration answers them, whether the reset worked or not.
    it.each([
        ['worked', { success: true }, { reset: true, caveats: ['Re-add them.'] }],
        ['failed', { success: false, error: 'It stopped.' }, { reset: false, error: 'It stopped.' }],
    ])('names the site admins a reset that %s lost', async (_, result, answer) => {
        const s = fakeServer();
        registerResetProjectTool(s, ctxFactory);
        executeEdsResetMock.mockResolvedValueOnce({ ...result, lostGrants: ['a***@example.com'], lostAdmins: 'Re-add them.' });

        expect(await s.call({ confirm: true })).toMatchObject({ ...answer, lostGrants: ['a***@example.com'] });
    });

    it('adds what the content pipeline could not do to the caveats (EDS-40, EDS-55)', async () => {
        const missingPages =
            '2 pages the source has are missing from this storefront: /cart, /checkout';
        const s = fakeServer();
        registerResetProjectTool(s, ctxFactory);

        executeEdsResetMock.mockResolvedValueOnce({
            success: true,
            filesReset: 12,
            contentCopied: 5,
            pipelineWarnings: [missingPages],
        });
        expect(await s.call({ confirm: true })).toMatchObject({
            reset: true,
            caveats: [missingPages],
        });
    });

    it('tells the agent first when the reset could not publish the code (2026-10-22)', async () => {
        const notPublished = 'The storefront code could not be published.';
        const s = fakeServer();
        registerResetProjectTool(s, ctxFactory);

        executeEdsResetMock.mockResolvedValueOnce({
            success: true,
            filesReset: 12,
            contentCopied: 5,
            codeNotPublished: notPublished,
            pipelineWarnings: ['2 pages are missing.'],
        });
        expect(await s.call({ confirm: true })).toMatchObject({
            reset: true,
            caveats: [notPublished, '2 pages are missing.'],
        });
    });

    it('says in words when pages from before the reset may still be live (EDS-33), and no key otherwise', async () => {
        const s = fakeServer();
        registerResetProjectTool(s, ctxFactory);
        expect('leftoverPages' in (await s.call({ confirm: true }))).toBe(false);

        const leftoverPages = {
            status: 'not-listed' as const,
            removed: 0,
            summary:
                'Pages from before the reset may still be live on main--r--o.aem.live: Helix could not list what is published (HTTP 401). Reset again to remove them.',
        };
        executeEdsResetMock.mockResolvedValueOnce({
            success: true,
            filesReset: 12,
            contentCopied: 5,
            meshRedeployed: false,
            leftoverPages,
        });
        const res = await s.call({ confirm: true });
        expect(res).toMatchObject({ reset: true, leftoverPages });
    });

    it('says what happened to the category pages and the product pages, and no key for either otherwise', async () => {
        const s = fakeServer();
        registerResetProjectTool(s, ctxFactory);
        const plain = await s.call({ confirm: true });
        expect('categoryPages' in plain).toBe(false);
        expect('productPages' in plain).toBe(false);

        executeEdsResetMock.mockResolvedValueOnce({
            success: true,
            filesReset: 12,
            contentCopied: 5,
            meshRedeployed: false,
            catalogMenu: 'Wrote 4 category pages; left 1 page someone else made (sale).',
            productPages: 'Removed 18 product pages from the old catalog.',
        });
        const res = await s.call({ confirm: true });
        expect(res.categoryPages).toBe(
            'Wrote 4 category pages; left 1 page someone else made (sale).'
        );
        expect(res.productPages).toBe('Removed 18 product pages from the old catalog.');
    });

    it('names the copied content\'s broken links, and leaves the key out when there are none (EDS-64)', async () => {
        const s = fakeServer();
        registerResetProjectTool(s, ctxFactory);
        expect('brokenLinks' in (await s.call({ confirm: true }))).toBe(false);

        const LINKS = '1 link in the copied content goes to a missing page: /fr (on /store-switcher).';
        executeEdsResetMock.mockResolvedValueOnce({
            success: true,
            filesReset: 12,
            contentCopied: 5,
            meshRedeployed: false,
            brokenLinks: LINKS,
        });

        expect((await s.call({ confirm: true })).brokenLinks).toBe(LINKS);
    });

    it('reports each step live as it runs, numbered the way the button shows it', async () => {
        const s = fakeServer();
        registerResetProjectTool(s, ctxFactory);
        const lines: string[] = [];

        await withPhaseSinks([(line) => lines.push(line)], () => s.call({ confirm: true }));

        // The step from the stage table, as the button's modal shows it (progress
        // vocabulary slice 8): the service's own message is the line under it, which
        // a one-line agent surface does not have.
        // The pre-flight first, under its one stage, as the window shows it (PL-104 fix 1).
        expect(lines).toStrictEqual([
            OPERATION_STAGES.checkingRequirements.label,
            `${RESET_STAGES.resettingCode.label} (1 of 2)`,
            `${RESET_STAGES.publishingCodeAndSettings.label} (2 of 2)`,
        ]);
    });

    it('sends a headless project to the component reset, never the storefront one', async () => {
        // One tool, two kinds of project: the kind decides the path. The storefront
        // reset must not run against a project that has no storefront repository.
        isEdsProjectMock.mockReturnValue(false);
        const s = fakeServer();
        registerResetProjectTool(s, ctxFactory);

        expect(await s.call({ confirm: true })).toMatchObject({ reset: true, kind: 'headless' });

        expect(executeEdsResetMock).not.toHaveBeenCalled();
        expect(executeProjectReset).toHaveBeenCalledTimes(1);
    });

    it('never runs the component reset for an Edge Delivery project', async () => {
        const s = fakeServer();
        registerResetProjectTool(s, ctxFactory);

        expect(await s.call({ confirm: true })).toMatchObject({ reset: true, kind: 'storefront' });

        expect(executeProjectReset).not.toHaveBeenCalled();
    });

    it('surfaces a param-extraction failure with its code', async () => {
        extractResetParamsMock.mockReturnValueOnce({
            success: false,
            error: 'Template configuration missing',
            code: 'CONFIG_INVALID',
        });
        const s = fakeServer();
        registerResetProjectTool(s, ctxFactory);
        expect(await s.call({ confirm: true })).toMatchObject({
            reset: false,
            error: /Template/,
            errorType: 'CONFIG_INVALID',
        });
        expect(executeEdsResetMock).not.toHaveBeenCalled();
    });

    it('hands off to GitHub auth when not signed in', async () => {
        getGitHubServicesMock.mockReturnValueOnce({
            tokenService: { validateToken: jest.fn(async () => ({ valid: false })) },
        });
        const s = fakeServer();
        registerResetProjectTool(s, ctxFactory);
        expect(await s.call({ confirm: true })).toMatchObject({ needsAuth: 'github' });
        expect(executeEdsResetMock).not.toHaveBeenCalled();
    });

    it('hands off to DA.live auth when GitHub ok but DA.live not', async () => {
        getDaLiveAuthServiceMock.mockReturnValueOnce({
            isAuthenticated: jest.fn(async () => false),
        });
        const s = fakeServer();
        registerResetProjectTool(s, ctxFactory);
        expect(await s.call({ confirm: true })).toMatchObject({ needsAuth: 'dalive' });
        expect(executeEdsResetMock).not.toHaveBeenCalled();
    });

    // The window's rule (PL-104 fix 1): any project carrying an Adobe org, as a mesh project does.
    it('hands off to Adobe auth when the project carries an Adobe org and Adobe is not signed in', async () => {
        getCurrentProject.mockResolvedValue(WITH_ORG);
        mockInspectToken.mockResolvedValueOnce({ valid: false });
        const s = fakeServer();
        registerResetProjectTool(s, ctxFactory);
        expect(await s.call({ confirm: true })).toMatchObject({ needsAuth: 'adobe' });
        expect(executeEdsResetMock).not.toHaveBeenCalled();
    });

    it('declares the sign-ins either kind can need, and that it is destructive', async () => {
        // The descriptor is what the consent layer and the auth pre-flight read.
        // A tool that rewrites a repo and its content must not be annotated as a
        // read, and must not be reachable without DA.live.
        const s = fakeServer();
        registerResetProjectTool(s, ctxFactory);

        const def = s.def();
        expect(def.needsAuth).toEqual(['adobe', 'dalive']);
        expect(def.annotations).toEqual({ readOnlyHint: false, destructiveHint: true });
        // removeData, changes, saveAs and added: Uninstall Datapack, as delete_project takes it (step-05 S7).
        // No block-library or CDN switch: the reset decides both, for every door (PL-104 fix 1).
        expect(Object.keys(def.inputSchema!)).toEqual([
            'removeData',
            'changes',
            'saveAs',
            'added',
            'confirm',
        ]);
    });

    it('refuses a call with no arguments at all rather than throwing', async () => {
        const s = fakeServer();
        registerResetProjectTool(s, ctxFactory);
        const res = await s.call();
        expect(res).toMatchObject({ destructive: true, project: 'eds-proj' });
        expect(executeEdsResetMock).not.toHaveBeenCalled();
    });

    it('proceeds and redeploys when the project has a mesh and Adobe IS signed in', async () => {
        // The mesh handoff must be a REFUSAL, not the normal path: a valid token
        // has to let the reset through, and turn the redeploy on.
        getMeshComponentInstanceMock.mockReturnValue({ path: '/p/mesh' });
        mockInspectToken.mockResolvedValue({ valid: true });
        const s = fakeServer();
        registerResetProjectTool(s, ctxFactory);

        const res = await s.call({ confirm: true });

        expect(res).toMatchObject({ reset: true });
        expect(executeEdsResetMock).toHaveBeenCalledWith(
            expect.objectContaining({ redeployMesh: true }),
            expect.anything(),
            expect.anything(),
            expect.anything(),
            expect.any(Function)
        );
    });

    it('treats an Adobe token inspection that throws as not signed in', async () => {
        // The pre-flight is best-effort; a thrown inspection must hand off rather
        // than fall through into a reset whose mesh redeploy will fail late.
        getCurrentProject.mockResolvedValue(WITH_ORG);
        mockInspectToken.mockRejectedValue(new Error('IMS unreachable'));
        const s = fakeServer();
        registerResetProjectTool(s, ctxFactory);

        expect(await s.call({ confirm: true })).toMatchObject({ needsAuth: 'adobe' });
        expect(executeEdsResetMock).not.toHaveBeenCalled();
    });

    it('restores the block library and checks the CDN on every reset, as the button does', async () => {
        const s = fakeServer();
        registerResetProjectTool(s, ctxFactory);

        await s.call({ confirm: true });

        expect(executeEdsResetMock).toHaveBeenCalledWith(
            expect.objectContaining({
                includeBlockLibrary: true,
                verifyCdn: true,
            }),
            expect.anything(),
            expect.anything(),
            expect.anything(),
            expect.any(Function)
        );
    });

    it('hands the reset the command executor and auth manager it redeploys with', async () => {
        // ADR-015: these arrive as a parameter. Passing an empty object instead
        // typechecks nowhere and fails only once a mesh redeploy is attempted.
        const s = fakeServer();
        registerResetProjectTool(s, ctxFactory);

        await s.call({ confirm: true });

        const deps = executeEdsResetMock.mock.calls[0][3];
        expect(deps).toEqual({
            commandManager: expect.anything(),
            authManager: expect.anything(),
        });
    });

    it('resets and returns the captured timeline + result fields on success', async () => {
        const s = fakeServer();
        registerResetProjectTool(s, ctxFactory);
        const res = await s.call({ confirm: true });

        expect(res).toMatchObject({
            reset: true,
            filesReset: 12,
            contentCopied: 5,
            meshRedeployed: false,
        });
        expect(res.phases).toEqual([
            { step: 1, totalSteps: 2, message: 'Resetting repo' },
            { step: 2, totalSteps: 2, message: 'Publishing' },
        ]);
        expect(executeEdsResetMock).toHaveBeenCalledWith(
            expect.objectContaining({
                repoOwner: 'me',
                includeBlockLibrary: true,
                verifyCdn: true,
                redeployMesh: false,
            }),
            expect.anything(),
            expect.anything(),
            // ADR-015: the mesh-redeploy deps.
            expect.anything(),
            expect.any(Function)
        );
    });

    it('runs the reset under the stored session org context', async () => {
        const s = fakeServer();
        registerResetProjectTool(s, ctxFactory);
        await s.call({ confirm: true });
        expect(runWithAdobeTarget).toHaveBeenCalled();
    });

    it('returns a re-runnable failure when the reset reports failure', async () => {
        executeEdsResetMock.mockImplementationOnce(
            async (
                _p: unknown,
                _c: unknown,
                _tp: unknown,
                // ADR-015: the mesh-redeploy deps now sit between the token
                // provider and the progress callback.
                _deps: unknown,
                onProgress?: (x: { step: number; totalSteps: number; message: string }) => void
            ) => {
                onProgress?.({ step: 1, totalSteps: 2, message: 'Resetting repo' });
                return { success: false, error: 'rate limited', agentDetail: 'HTTP 429', errorType: 'GITHUB_RATE_LIMIT' };
            }
        );
        const s = fakeServer();
        registerResetProjectTool(s, ctxFactory);
        const res = await s.call({ confirm: true });
        expect(res).toMatchObject({
            reset: false,
            stage: 'eds-reset',
            error: 'rate limited',
            agentDetail: 'HTTP 429',
            rerunSafe: true,
        });
        expect(res.phases).toHaveLength(1);
    });

    // AI-88: the window said "done" after each of these.
    it('a reset that failed reads as failed in the window, with our sentence', async () => {
        const said = plain('GitHub is limiting requests. Wait a few minutes.');
        const s = fakeServer();
        registerResetProjectTool(s, ctxFactory);

        executeEdsResetMock.mockResolvedValueOnce({ success: false, error: said, agentDetail: 'HTTP 429' });
        expect(await s.outcome({ confirm: true })).toEqual({ kind: 'failed', text: said, said });

        executeEdsResetMock.mockRejectedValueOnce(new PlainError(said, 'HTTP 429'));
        expect(await s.outcome({ confirm: true })).toEqual({ kind: 'failed', text: 'HTTP 429', said });
    });

    it('catches a thrown error as a re-runnable failure', async () => {
        executeEdsResetMock.mockRejectedValueOnce(new Error('boom'));
        const s = fakeServer();
        registerResetProjectTool(s, ctxFactory);
        const res = await s.call({ confirm: true });
        expect(res).toMatchObject({ reset: false, error: 'boom', rerunSafe: true });
    });

    // Owner 2026-11-14 (item 4): the agent's reset checks an added demo's source as the screen's does.
    describe('on a project built on an added demo', () => {
        const UNREACHABLE = plain("The Isle5 by Robin demo's repository can't be reached. Reset and updates are unavailable until it is.");
        const withDemo = { ...PROJECT, demo: makeAddedDemo() };

        beforeEach(() => {
            getCurrentProject.mockResolvedValue(withDemo);
            getGitHubServicesMock.mockReturnValue({
                tokenService: { validateToken: jest.fn(async () => ({ valid: true })) },
                repoOperations: { getRepository: jest.fn() },
            });
        });

        it("refuses in the screen's sentence when the repository can't be reached, resetting nothing", async () => {
            checkDemoSourceMock.mockResolvedValue({ reachable: false, checked: true, message: UNREACHABLE, contentReachable: false });
            const s = fakeServer();
            registerResetProjectTool(s, ctxFactory);

            const res = await s.call({ confirm: true });

            expect(res).toMatchObject({ reset: false, project: 'eds-proj', error: UNREACHABLE, errorType: 'DEMO_SOURCE_UNREACHABLE' });
            expect(executeEdsResetMock).not.toHaveBeenCalled();
        });

        it("keeps the content and says so when only the demo's pages can't be reached", async () => {
            checkDemoSourceMock.mockResolvedValue({ reachable: true, checked: true, message: plain(''), contentReachable: false });
            const s = fakeServer();
            registerResetProjectTool(s, ctxFactory);

            const res = await s.call({ confirm: true });

            expect(executeEdsResetMock.mock.calls[0][0]).toMatchObject({ keepContent: true });
            // Kept on purpose is a note, not a caveat, as both screens say it (review of step-07 small fix 2).
            expect(res).toMatchObject({ reset: true, note: CONTENT_KEPT_LINE });
            expect('caveats' in res).toBe(false);
        });

        it('CONTROL: sends no keepContent when the source and its pages answer', async () => {
            const s = fakeServer();
            registerResetProjectTool(s, ctxFactory);

            const res = await s.call({ confirm: true });

            expect('keepContent' in executeEdsResetMock.mock.calls[0][0]).toBe(false);
            expect('caveats' in res).toBe(false);
        });
    });

    // EDS-72 decision 1: the answer says what the reset restored for an imported project.
    describe('on a project imported from a demo bundle', () => {
        it('says it restored the code to the import, and its commit', async () => {
            getCurrentProject.mockResolvedValue({
                ...PROJECT,
                importedFrom: { bundleName: 'Bodea Summit', commit: '1234567890abcdef' },
            });
            const s = fakeServer();
            registerResetProjectTool(s, ctxFactory);

            const res = await s.call({ confirm: true });

            expect(res).toMatchObject({ reset: true, restored: 'Restored the code to Bodea Summit as it was imported (commit 1234567).' });
        });

        it('CONTROL: says nothing of the kind for any other project', async () => {
            const s = fakeServer();
            registerResetProjectTool(s, ctxFactory);

            const res = await s.call({ confirm: true });

            expect(res.reset).toBe(true);
            expect('restored' in res).toBe(false);
        });
    });
});
