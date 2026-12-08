/**
 * An agent's creation that paused on a failed step, held between tool calls (F307).
 *
 * The wizard's creation screen asks the SC what to do about a failed step and the run
 * waits for the button. An agent has no screen, so `create_project` answers "paused"
 * with the step, the reason and the answers it can give, while the run goes on waiting.
 * The agent fixes the cause with its tools and answers with `continue_project_creation`,
 * which hands the answer to the run and waits again, for the next pause or the end.
 * Owner, 2026-11-19: the agent uses the same approach as the wizard.
 *
 * Runs are held by project name, as `cancel_project_creation` finds them, and dropped
 * when they end. A run stopped while it waits ends as a stopped creation; its door
 * cleans up as it always did.
 *
 * @module features/project-creation/handlers/creationAgentPause
 */

import { handleCreationPauseAnswer } from './creationPause';
import type { HandlerContext } from '@/types/handlers';
import type { CreationPauseNotice } from '@/types/webview';

/** Where a run stands when the agent hears back: paused on a step, or ended. */
export type AgentRunState<T> = { paused: CreationPauseNotice } | { ended: T };

interface WaitingRun {
    context: HandlerContext;
    ended: Promise<unknown>;
    /** The latest pause: the one the agent heard, or a later one it has not (`unheard`). */
    pause: CreationPauseNotice;
    /** A pause announced after the agent's call answered, which nobody has told it of yet. */
    unheard?: boolean;
    /** The run ended while the agent had not answered: kept until it does. */
    result?: { value: unknown };
}

const waiting = new Map<string, WaitingRun>();

/**
 * Wait until a creation an agent started ends, or pauses on a failed step.
 *
 * @param context - the run's context: the pause is announced on its shared state
 * @param projectName - the project being created, by which the run is found again
 * @param ended - the run and what its door answers when it ends; it never rejects
 * @param answer - given to the paused run once the listener is in place
 * @returns the pause, or what the door answered
 */
export async function untilPausedOrEnded<T>(
    context: HandlerContext,
    projectName: string,
    ended: Promise<T>,
    answer?: () => void,
): Promise<AgentRunState<T>> {
    // A run of this name the agent never came back for (it was cancelled, say) is not this
    // one: its kept end must not answer for the new run.
    if (waiting.get(projectName)?.ended !== ended) waiting.delete(projectName);
    const paused = new Promise<CreationPauseNotice>((resolve) => {
        context.sharedState.onCreationPause = resolve;
    });
    answer?.();
    const state = await Promise.race([
        ended.then((value): AgentRunState<T> => ({ ended: value })),
        paused.then((pause): AgentRunState<T> => ({ paused: pause })),
    ]);
    if ('paused' in state) {
        holdUntilAnswered(context, projectName, ended, state.paused);
    } else {
        context.sharedState.onCreationPause = undefined;
        waiting.delete(projectName);
    }
    return state;
}

/**
 * Hold a paused run between the agent's calls. The run can move on without an answer: the
 * AEM Code Sync wait resumes by itself once the app is installed (AI-94). So a pause announced
 * later is recorded as unheard, and an end is kept, for the agent's next answer to collect.
 */
function holdUntilAnswered(
    context: HandlerContext,
    projectName: string,
    ended: Promise<unknown>,
    pause: CreationPauseNotice,
): void {
    const run: WaitingRun = { context, ended, pause };
    waiting.set(projectName, run);
    context.sharedState.onCreationPause = (later) => {
        run.pause = later;
        run.unheard = true;
    };
    void ended.then((value) => {
        if (waiting.get(projectName) === run) run.result = { value };
    });
}

/**
 * The end of a run that is paused waiting for its agent, or undefined when none is. The
 * agent's call answers "paused" before the run ends, so what the run holds until its end
 * (its stop, F275) is let go here, not when the call answers.
 *
 * @param projectName - the project being created
 * @returns the run's end, while it waits for an answer
 */
export function pausedRunEnd(projectName: string): Promise<unknown> | undefined {
    const run = waiting.get(projectName);
    return run && !run.result ? run.ended : undefined;
}

/**
 * Hand an agent's answer to its paused creation, then wait for the next pause or the end.
 *
 * @param projectName - the project being created
 * @param answer - Retry, Check Again or Skip This Step, as the pause offered
 * @returns where the run stands, or why the answer was refused
 */
export async function answerPausedCreation(
    projectName: string,
    answer: string,
): Promise<AgentRunState<unknown> | { error: string }> {
    const run = waiting.get(projectName);
    if (!run) return { error: `No creation of ${projectName} is waiting for an answer.` };
    // The run moved on without this answer (AI-94): it ended, or paused again where the agent
    // has not looked. Either is what the agent hears, and the answer goes nowhere.
    if (run.result) {
        waiting.delete(projectName);
        return { ended: run.result.value };
    }
    if (run.unheard) {
        run.unheard = false;
        return { paused: run.pause };
    }
    const offered = [...run.pause.actions, ...(run.pause.canSkip ? ['Skip This Step'] : [])];
    if (!offered.includes(answer)) {
        return {
            error: `${answer} is not an answer to this step. Answer one of: ${offered.join(', ')}.`,
        };
    }
    waiting.delete(projectName);
    return untilPausedOrEnded(run.context, projectName, run.ended, () => {
        void handleCreationPauseAnswer(run.context, { answer });
    });
}
