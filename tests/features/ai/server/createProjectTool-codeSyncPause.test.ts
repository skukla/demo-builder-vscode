/**
 * create_project answers while storefront setup waits for the AEM Code Sync app (AI-94).
 *
 * Seen 2026-12-07: the call answered nothing during the app wait. The agent's request timed
 * out after about 30 minutes while the run kept waiting, and the agent could not tell the SC
 * to install the app. Setup used to run BEFORE the call raced the run against a pause; now
 * setup and creation are one run, so a pause setup announces answers the call. What setup
 * announces is pinned in githubAppAgentPause.test.ts; here the setup is
 * faked to pause as the real one does. Mocks are owned by `createProjectTool.testUtils.ts`.
 */

import {
    EDS,
    defaultStorefrontSetup,
    executeProjectCreation,
    fakeServer,
    registerCreateProjectTool,
    storefrontSetup,
    toolLogger,
    toolServer,
} from './createProjectTool.testUtils';
import { runningWork } from '@/core/state/projectWorkRunning';
import { registerContinueProjectCreationTool } from '@/features/ai/server/continueProjectCreationTool';
import { stopCreation } from '@/features/project-creation/handlers/creationStop';
import { creationPath } from '@/features/project-creation/handlers/executorPreflight';
import type { AgentWorkingProject, HandlerContext } from '@/types/handlers';
import type { CreationPauseNotice } from '@/types/webview';
import type { StorefrontSetupCompletePayload } from '@/types/webviewPayloads';
import { createMockHandlerContext } from '../../../helpers/handlerContextTestHelpers';
import { createMockProject } from '../../../helpers/projectFake';
import { createMockStateManager } from '../../../helpers/stateManagerFake';

const FOLDER = creationPath({ projectName: EDS.projectName });

const APP_PAUSE: CreationPauseNotice = {
    step: 'Setting up the repository',
    reason: 'The AEM Code Sync GitHub App is not installed on steve/my-repo.' as CreationPauseNotice['reason'],
    actions: ['Check Again'],
    canSkip: false,
    hint: 'Ask the SC to install it, then call continue_project_creation with Check Again.',
};

/** A setup that pauses for the app once, and finishes once it is answered. */
function setupPausingForTheApp(): void {
    storefrontSetup.mockImplementationOnce(async (ctx: HandlerContext) => {
        const answered = new Promise<string>((resolve) => {
            ctx.sharedState.creationPauseAnswer = resolve;
        });
        ctx.sharedState.onCreationPause?.(APP_PAUSE);
        await answered;
        await ctx.sendMessage('storefront-setup-complete', {
            message: 'Done',
            githubRepo: 'https://github.com/o/r',
            daLiveSite: 'https://da.live/co/cs',
            repoOwner: 'o',
            repoName: 'r',
        } satisfies StorefrontSetupCompletePayload);
        return { success: true };
    });
}

function continueTool() {
    const server = fakeServer('continue_project_creation');
    registerContinueProjectCreationTool(server);
    return server;
}

describe('create_project — a pause during storefront setup reaches the agent (AI-94)', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        defaultStorefrontSetup();
    });

    it("answers paused with the pause's own hint while setup waits, and finishes on Check Again", async () => {
        setupPausingForTheApp();

        const paused = await toolServer().call(EDS);

        expect(paused).toMatchObject({
            created: false,
            paused: true,
            step: 'Setting up the repository',
            reason: APP_PAUSE.reason,
            answers: ['Check Again'],
            hint: APP_PAUSE.hint,
        });
        expect(executeProjectCreation).not.toHaveBeenCalled();

        const done = await continueTool().call({
            projectName: EDS.projectName,
            answer: 'Check Again',
        });

        expect(done).toMatchObject({ created: true, name: EDS.projectName });
        expect(executeProjectCreation).toHaveBeenCalledTimes(1);
    });

    it('keeps the run stoppable after the call answers paused, and lets go once it ends', async () => {
        setupPausingForTheApp();
        await toolServer().call(EDS);
        // A stop that is held answers true; one let go when the call answered would not.
        expect(stopCreation(FOLDER)).toBe(true);

        await continueTool().call({ projectName: EDS.projectName, answer: 'Check Again' });
        await Promise.resolve();
        expect(stopCreation(FOLDER)).toBe(false);
    });

    it('keeps the tile marked as creating while paused, and hands the agent the project at the end', async () => {
        setupPausingForTheApp();
        const working: AgentWorkingProject = {};
        const stateManager = createMockStateManager({
            getAllProjects: jest.fn().mockResolvedValue([]),
            loadProjectFromPath: jest.fn().mockResolvedValue(createMockProject({ name: EDS.projectName, path: FOLDER })),
        });
        const server = fakeServer();
        registerCreateProjectTool(server, () =>
            createMockHandlerContext({ logger: toolLogger, stateManager, agentWorkingProject: working }),
        );

        await server.call(EDS);
        expect(runningWork(FOLDER)).toBe('creating');
        expect(working.path).toBeUndefined();

        await continueTool().call({ projectName: EDS.projectName, answer: 'Check Again' });
        await new Promise((resolve) => setImmediate(resolve));
        expect(runningWork(FOLDER)).toBeUndefined();
        expect(working.path).toBe(FOLDER);
    });

    it('leaves a project the agent picked while the run waited', async () => {
        setupPausingForTheApp();
        const working: AgentWorkingProject = {};
        const stateManager = createMockStateManager({
            getAllProjects: jest.fn().mockResolvedValue([]),
            loadProjectFromPath: jest.fn().mockResolvedValue(createMockProject({ name: EDS.projectName, path: FOLDER })),
        });
        const server = fakeServer();
        registerCreateProjectTool(server, () =>
            createMockHandlerContext({ logger: toolLogger, stateManager, agentWorkingProject: working }),
        );

        await server.call(EDS);
        working.path = '/projects/tailspin';
        await continueTool().call({ projectName: EDS.projectName, answer: 'Check Again' });
        await new Promise((resolve) => setImmediate(resolve));

        expect(working.path).toBe('/projects/tailspin');
    });
});
