/**
 * The AEM Code Sync wait, told to the agent that started the run (AI-94).
 *
 * The wizard shows its install dialog and the run polls until the app is there. An agent has no
 * dialog: until 2026-12-07 its `create_project` answered nothing for the whole wait, the agent's
 * call timed out after about 30 minutes while the run waited on, and the SC was never told. Now,
 * when an agent is listening, the wait announces the pause a failed creation step announces
 * (F307, `creationAgentPause.ts`): `create_project` answers `paused:true` with the repository and
 * the install page, and the agent answers Check Again through `continue_project_creation`.
 *
 * The polling goes on meanwhile, so the run still resumes by itself once the app appears. Check
 * Again checks once at once: installed, the run resumes; still missing, it pauses again, so the
 * agent's call never waits the whole half hour.
 *
 * @module features/eds/handlers/storefrontSetup/githubAppAgentPause
 */

import {
    statusProbe,
    waitForAppInstallation,
    type AppInstallationWaitVerdict,
    type WaitForAppInstallationOptions,
} from '../../services/appInstallationResolver';
import type { RepoInfo, SetupServices } from './storefrontSetupTypes';
import { plainLine, plainName } from '@/core/utils/plainText';
import { TIMEOUTS } from '@/core/utils/timeoutConfig';
import { CHECK_AGAIN } from '@/features/project-creation/handlers/creationPause';
import type { HandlerContext } from '@/types/handlers';
import type { CreationPauseNotice } from '@/types/webview';

/** Where the wait stands after the agent's answer or the poll, whichever came first. */
type Turn = { verdict: AppInstallationWaitVerdict } | { answer: string };

/**
 * Whether an agent started this run and hears its pauses: no wizard screen, and an agent
 * listening (`untilPausedOrEnded`). The wizard never sets the listener.
 */
function agentListening(context: HandlerContext): boolean {
    return !context.panel && context.sharedState.onCreationPause !== undefined;
}

/** The pause the agent hears: the repository, the page, and what to do. */
function appPauseNotice(repo: string, installUrl: string, step: string): CreationPauseNotice {
    const minutes = Math.round(TIMEOUTS.EDS_CODE_SYNC_INSTALL_WAIT / (60 * 1000));
    return {
        step,
        reason: plainLine`The AEM Code Sync GitHub App is not installed on ${plainName(repo)}, and only the SC can install it: add the repository to the app at ${plainName(installUrl)}.`,
        actions: [CHECK_AGAIN],
        canSkip: false,
        hint:
            `Tell the SC to install the AEM Code Sync GitHub App on ${repo} at ${installUrl}. ` +
            `The creation resumes by itself once it is installed (it waits up to ${minutes} minutes). ` +
            'Once the SC says it is installed, call continue_project_creation with projectName and ' +
            'Check Again: it answers paused again while the app is still missing. ' +
            'cancel_project_creation stops the creation and removes what it made.',
    };
}

/**
 * Wait for the app, telling the agent that started the run when one is listening.
 *
 * @param context - the run's context: its shared state carries the agent's listener
 * @param services - setup services, for the app check
 * @param repoInfo - the repository being waited on
 * @param pause - the install page and the step the wait interrupts
 * @param options - the run's cancel signal and the probe that ends the wait
 * @returns how the wait ended
 */
export async function waitForAppTellingAgent(
    context: HandlerContext,
    services: SetupServices,
    repoInfo: RepoInfo,
    pause: { installUrl: string; step: string },
    options: Pick<WaitForAppInstallationOptions, 'signal' | 'probe'>,
): Promise<AppInstallationWaitVerdict> {
    const { githubAppService } = services;
    if (!agentListening(context)) {
        return waitForAppInstallation(githubAppService, repoInfo, context.logger, options);
    }
    const repo = `${repoInfo.repoOwner}/${repoInfo.repoName}`;
    const probe = options.probe ?? statusProbe(githubAppService, repoInfo, context.logger);
    const stopPolling = new AbortController();
    options.signal?.addEventListener('abort', () => stopPolling.abort(), { once: true });
    if (options.signal?.aborted) stopPolling.abort();
    const polled = waitForAppInstallation(githubAppService, repoInfo, context.logger, {
        signal: stopPolling.signal,
        probe,
    }).then((verdict): Turn => ({ verdict }));
    const notice = appPauseNotice(repo, pause.installUrl, pause.step);
    let answerSlot: ((answer: string) => void) | undefined;
    try {
        for (;;) {
            const answered = new Promise<Turn>((resolve) => {
                answerSlot = (answer) => resolve({ answer });
                context.sharedState.creationPauseAnswer = answerSlot;
            });
            context.sharedState.onCreationPause?.(notice);
            const turn = await Promise.race([polled, answered]);
            if ('verdict' in turn) return turn.verdict;
            if (await probe()) {
                stopPolling.abort();
                context.logger.info(
                    `[Storefront Setup] The agent's Check Again found AEM Code Sync on ${repo}`,
                );
                return 'installed';
            }
        }
    } finally {
        if (context.sharedState.creationPauseAnswer === answerSlot) {
            context.sharedState.creationPauseAnswer = undefined;
        }
    }
}
