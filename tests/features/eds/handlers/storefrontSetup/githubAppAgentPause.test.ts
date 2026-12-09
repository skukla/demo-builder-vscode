/**
 * The AEM Code Sync wait, told to an agent (AI-94).
 *
 * Seen 2026-12-07: an agent's create_project sat silent through the whole app wait. Its call
 * timed out after about 30 minutes while the run waited on, and the agent never heard that
 * the SC had to install the app. With an agent listening (no panel, an agent pause listener),
 * the wait now announces the same pause a failed creation step does, and takes Check Again.
 */

// Each poll's sleep never ends unless a test lets it: the agent's answer drives these runs.
jest.mock('@/core/utils/sleep', () => ({ sleep: jest.fn() }));

import { sleep } from '@/core/utils/sleep';
import { waitForAppTellingAgent } from '@/features/eds/handlers/storefrontSetup/githubAppAgentPause';
import type {
    RepoInfo,
    SetupServices,
} from '@/features/eds/handlers/storefrontSetup/storefrontSetupTypes';
import type { HandlerContext } from '@/types/handlers';
import type { Logger } from '@/types/logger';
import type { CreationPauseNotice } from '@/types/webview';
import { createMockHandlerContext } from '../../../../helpers/handlerContextTestHelpers';
import { createMockLogger } from '../../../../helpers/loggerFake';

const REPO_INFO: RepoInfo = {
    repoOwner: 'acme-demos',
    repoName: 'aircraft-demo',
    repoUrl: 'https://github.com/acme-demos/aircraft-demo',
};
const INSTALL_URL = 'https://github.com/apps/aem-code-sync/installations/select_target';
const PAUSE = { installUrl: INSTALL_URL, step: 'Setting up the repository' };

/** The wait as setup runs it, with no cancel signal and the default probe. */
function waitFor(context: HandlerContext, services: SetupServices) {
    return waitForAppTellingAgent(context, services, REPO_INFO, PAUSE, {});
}

function plainContext(): HandlerContext {
    return createMockHandlerContext({
        logger: createMockLogger() as unknown as Logger,
        sendMessage: jest.fn().mockResolvedValue(undefined),
    });
}

function agentContext(onCreationPause: (pause: CreationPauseNotice) => void): HandlerContext {
    const context = plainContext();
    context.sharedState.onCreationPause = onCreationPause;
    return context;
}

/** `isAppInstalled` answers missing until `installed()` is called. */
function servicesWithSwitch(): { services: SetupServices; installed: () => void } {
    let isInstalled = false;
    const services = {
        githubAppService: {
            isAppInstalled: jest.fn(async () => ({
                isInstalled,
                codeStatus: isInstalled ? 200 : 404,
            })),
            getInstallUrl: jest.fn().mockReturnValue(INSTALL_URL),
        },
    } as unknown as SetupServices;
    return {
        services,
        installed: () => {
            isInstalled = true;
        },
    };
}

/** Resolves on the next pause the run announces. */
function nextPause(pauses: CreationPauseNotice[]): Promise<CreationPauseNotice> {
    const seen = pauses.length;
    return new Promise((resolve) => {
        const poll = (): void => {
            if (pauses.length > seen) resolve(pauses[pauses.length - 1]);
            else setImmediate(poll);
        };
        poll();
    });
}

describe('waitForAppTellingAgent (AI-94)', () => {
    beforeEach(() => {
        jest.mocked(sleep).mockReset();
        jest.mocked(sleep).mockImplementation(() => new Promise(() => undefined));
    });

    it('tells the agent at once: the SC must install the app on the named repository', async () => {
        const pauses: CreationPauseNotice[] = [];
        const context = agentContext((pause) => pauses.push(pause));
        const { services } = servicesWithSwitch();

        const first = nextPause(pauses);
        void waitFor(context, services);
        const pause = await first;

        expect(pause).toMatchObject({
            step: PAUSE.step,
            actions: ['Check Again'],
            canSkip: false,
        });
        expect(pause.reason).toContain('acme-demos/aircraft-demo');
        expect(pause.reason).toContain('AEM Code Sync');
        expect(pause.reason).toContain(INSTALL_URL);
        expect(pause.hint).toContain('continue_project_creation');
        expect(pause.hint).toContain('Check Again');
    });

    it('pauses again on Check Again while the app is still missing', async () => {
        const pauses: CreationPauseNotice[] = [];
        const context = agentContext((pause) => pauses.push(pause));
        const { services } = servicesWithSwitch();

        const first = nextPause(pauses);
        void waitFor(context, services);
        await first;
        const again = nextPause(pauses);
        context.sharedState.creationPauseAnswer?.('Check Again');

        await expect(again).resolves.toMatchObject({ actions: ['Check Again'] });
        expect(pauses).toHaveLength(2);
    });

    it('resumes on Check Again once the app is installed', async () => {
        const pauses: CreationPauseNotice[] = [];
        const context = agentContext((pause) => pauses.push(pause));
        const { services, installed } = servicesWithSwitch();

        const first = nextPause(pauses);
        const run = waitFor(context, services);
        await first;
        installed();
        context.sharedState.creationPauseAnswer?.('Check Again');

        await expect(run).resolves.toBe('installed');
        expect(context.sharedState.creationPauseAnswer).toBeUndefined();
    });

    it('still resumes by itself when the app appears before the agent answers', async () => {
        const pauses: CreationPauseNotice[] = [];
        const context = agentContext((pause) => pauses.push(pause));
        const { services, installed } = servicesWithSwitch();
        let wake: () => void = () => undefined;
        jest.mocked(sleep).mockImplementation(
            () =>
                new Promise<void>((resolve) => {
                    wake = resolve;
                })
        );

        const first = nextPause(pauses);
        const run = waitFor(context, services);
        await first;
        installed();
        wake();

        await expect(run).resolves.toBe('installed');
        expect(context.sharedState.creationPauseAnswer).toBeUndefined();
    });

    it('tells nobody when no agent is listening (the wizard shows its dialog)', async () => {
        const context = plainContext();
        const { services, installed } = servicesWithSwitch();
        jest.mocked(sleep).mockResolvedValue(undefined);
        installed();

        await expect(waitFor(context, services)).resolves.toBe('installed');
        expect(context.sharedState.creationPauseAnswer).toBeUndefined();
    });
});
