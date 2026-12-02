/**
 * What an App Builder component operation answers (add, redeploy, remove): a finished run with
 * its warnings, a failure in the words the SC reads, and an id the project does not have. Every
 * field is plain words (PL-124 slice 4); the raw words behind them reach the Debug Logs.
 *
 * Split from `appBuilderDeploySteps.ts` (2026-12-01), which keeps the shared steps themselves.
 *
 * @module features/app-builder/services/appBuilderRunAnswers
 */

import type { RunnerResult } from './appBuilderComponentRunner';
import { agentDetailOf, failureSentence } from '@/core/utils/failureSentence';
import { plainLine, plainName, plainOf, type PlainText } from '@/core/utils/plainText';
import { explainAdobeAccessFailure } from '@/features/authentication/services/authenticationErrorFormatter';
import { toError } from '@/types/typeGuards';

/** A finished add or deploy, carrying the warnings it has (left-behind code, republish). */
export function withWarnings(...warnings: Array<PlainText | undefined>): RunnerResult {
    const said = warnings.filter((warning): warning is PlainText => Boolean(warning));
    return { success: true, ...(said.length > 0 ? { warnings: said } : {}) };
}

/** The raw words a finished run gathered along the way, as its `agentDetail`. */
export function rawFrom(...words: Array<string | undefined>): { agentDetail?: string } {
    const agentDetail = words.filter(Boolean).join(' ');
    return agentDetail ? { agentDetail } : {};
}

/**
 * A run that threw, as its answer: a sentence of ours as written (a PlainError's), Adobe's
 * permission and outage refusals in plain words, else what did not finish. The raw words go to an
 * agent; the caller has logged the error.
 *
 * @param stem - what did not finish, without a full stop
 * @param error - what was thrown
 */
export function runFailed(
    stem: PlainText,
    error: unknown,
): { success: false; error: PlainText; agentDetail?: string } {
    const said = plainOf(error) ?? explainAdobeAccessFailure(toError(error).message);
    return { success: false, error: said ?? failureSentence(stem, error), ...agentDetailOf(error) };
}

/** What a run answers for an id the project does not have. */
export function notFound(id: string): RunnerResult {
    return { success: false, error: plainLine`"${plainName(id)}" is not in this project.` };
}

/** What a run answers for a component the project has, whose folder it does not. */
export function folderMissing(name: string): RunnerResult {
    return { success: false, error: plainLine`${plainName(name)} has no folder in this project.` };
}
