/**
 * An agent's creation that paused on a failed step, held between tool calls (F307):
 * `create_project` answers "paused", and `continue_project_creation` answers the run.
 * Driven through the real pause: the run is a real `untilDone`, answered through the
 * same handler the wizard's buttons post to.
 */

import {
    answerPausedCreation,
    pausedRunEnd,
    untilPausedOrEnded,
} from '@/features/project-creation/handlers/creationAgentPause';
import type { CreationPauseNotice } from '@/types/webview';
import { CHECK_AGAIN, untilDone } from '@/features/project-creation/handlers/creationPause';
import type { StepFailure } from '@/features/project-creation/services/stepFailure';
import { createMockHandlerContext } from '../../../helpers/handlerContextTestHelpers';
import { plain } from '@/core/utils/plainText';

const FAILED: StepFailure = { reason: plain('The mesh could not be deployed.'), retryable: false };

/** An agent's run of one step that fails `times` times; ends with 'created'. */
function agentRun(times: number) {
    const context = createMockHandlerContext();
    let left = times;
    const attempt = jest.fn(async () => (left-- > 0 ? FAILED : undefined));
    const ended = untilDone(
        {
            context,
            reporter: { pause: () => undefined },
            projectName: 'agent-demo',
            step: 'Deploying the mesh',
        },
        attempt,
    ).then(() => 'created');
    return { context, attempt, ended };
}

beforeEach(() => {
    jest.useRealTimers();
});

describe('an agent creation that pauses', () => {
    it('answers paused with the step, why and the answers, then ends once answered', async () => {
        const { context, attempt, ended } = agentRun(1);

        await expect(untilPausedOrEnded(context, 'agent-demo', ended)).resolves.toStrictEqual({
            paused: { reason: FAILED.reason, actions: [CHECK_AGAIN], canSkip: false, step: 'Deploying the mesh' },
        });
        await expect(answerPausedCreation('agent-demo', CHECK_AGAIN)).resolves.toStrictEqual({
            ended: 'created',
        });
        expect(attempt).toHaveBeenCalledTimes(2);
    });

    it('answers paused again when the step fails again', async () => {
        const { context, ended } = agentRun(2);

        await untilPausedOrEnded(context, 'agent-demo', ended);
        const again = await answerPausedCreation('agent-demo', CHECK_AGAIN);

        expect(again).toHaveProperty('paused.step', 'Deploying the mesh');
        await expect(answerPausedCreation('agent-demo', CHECK_AGAIN)).resolves.toStrictEqual({
            ended: 'created',
        });
    });

    it('refuses a skip before a fix attempt, then takes it once Check Again failed too', async () => {
        const { context, ended } = agentRun(5);
        await untilPausedOrEnded(context, 'agent-demo', ended);

        await expect(answerPausedCreation('agent-demo', 'Skip This Step')).resolves.toStrictEqual({
            error: 'Skip This Step is not an answer to this step. Answer one of: Check Again.',
        });
        await expect(answerPausedCreation('agent-demo', CHECK_AGAIN)).resolves.toHaveProperty(
            'paused.canSkip',
            true,
        );
        await expect(answerPausedCreation('agent-demo', 'Skip This Step')).resolves.toStrictEqual({
            ended: 'created',
        });
    });

    it('names a paused run\'s end, for a stop held until the run ends; nothing for one not paused', async () => {
        const { context, ended } = agentRun(1);

        expect(pausedRunEnd('agent-demo')).toBeUndefined();
        await untilPausedOrEnded(context, 'agent-demo', ended);

        expect(pausedRunEnd('agent-demo')).toBe(ended);
        await answerPausedCreation('agent-demo', CHECK_AGAIN);
        expect(pausedRunEnd('agent-demo')).toBeUndefined();
    });

    it('answers with the end when nothing fails, and holds no run afterwards', async () => {
        const { context, ended } = agentRun(0);

        await expect(untilPausedOrEnded(context, 'agent-demo', ended)).resolves.toStrictEqual({
            ended: 'created',
        });
        await expect(answerPausedCreation('agent-demo', CHECK_AGAIN)).resolves.toStrictEqual({
            error: 'No creation of agent-demo is waiting for an answer.',
        });
    });
});

/**
 * A pause the run leaves by itself (AI-94): the AEM Code Sync wait resumes once the app is
 * installed, whether or not the agent has answered. The agent's later answer must still reach
 * the run: its end, or a pause it has not heard.
 */
describe('a pause the run leaves by itself', () => {
    const APP_PAUSE: CreationPauseNotice = {
        step: 'Publishing code and settings',
        reason: plain('The AEM Code Sync GitHub App is not installed.'),
        actions: [CHECK_AGAIN],
        canSkip: false,
    };

    /** A run that announces the app pause, then goes on by itself when `resume` is called. */
    function selfResumingRun() {
        const context = createMockHandlerContext();
        let finish: (value: string) => void = () => undefined;
        const ended = new Promise<string>((resolve) => {
            finish = resolve;
        });
        const paused = untilPausedOrEnded(context, 'agent-demo', ended);
        context.sharedState.onCreationPause?.(APP_PAUSE);
        return { context, ended, paused, finish };
    }

    it('answers the agent with the end when the run ended before it answered', async () => {
        const { paused, finish } = selfResumingRun();
        await expect(paused).resolves.toStrictEqual({ paused: APP_PAUSE });

        finish('created');
        await new Promise((resolve) => setImmediate(resolve));

        await expect(answerPausedCreation('agent-demo', CHECK_AGAIN)).resolves.toStrictEqual({
            ended: 'created',
        });
        expect(pausedRunEnd('agent-demo')).toBeUndefined();
    });

    it('answers the agent with a later pause it has not heard, and hands that pause no answer', async () => {
        const { context, paused, finish } = selfResumingRun();
        await paused;
        const later: CreationPauseNotice = { ...APP_PAUSE, step: 'Installing the datapack' };
        const handed = jest.fn();
        context.sharedState.creationPauseAnswer = handed;
        context.sharedState.onCreationPause?.(later);

        await expect(answerPausedCreation('agent-demo', CHECK_AGAIN)).resolves.toStrictEqual({ paused: later });
        expect(handed).not.toHaveBeenCalled();

        const done = answerPausedCreation('agent-demo', CHECK_AGAIN);
        expect(handed).toHaveBeenCalledWith(CHECK_AGAIN);
        finish('created');
        await expect(done).resolves.toStrictEqual({ ended: 'created' });
    });

    it("does not answer a new run of the same name with the end of one the agent never came back for", async () => {
        const old = selfResumingRun();
        await old.paused;
        old.finish('cancelled');
        await new Promise((resolve) => setImmediate(resolve));

        // The agent makes it again; the new run has neither paused nor ended yet.
        void untilPausedOrEnded(createMockHandlerContext(), 'agent-demo', new Promise<string>(() => undefined));

        await expect(answerPausedCreation('agent-demo', CHECK_AGAIN)).resolves.toStrictEqual({
            error: 'No creation of agent-demo is waiting for an answer.',
        });
    });
});
