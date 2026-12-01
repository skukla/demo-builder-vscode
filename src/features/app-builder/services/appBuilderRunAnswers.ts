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
import { notYetPlain, PlainError, rawBehind, type PlainText } from '@/core/utils/plainText';
import { explainAdobeAccessFailure } from '@/features/authentication/services/authenticationErrorFormatter';
import type { Logger } from '@/types/logger';

/** A finished add or deploy, carrying the warnings it has (left-behind code, republish). */
export function withWarnings(...warnings: Array<PlainText | undefined>): RunnerResult {
    const said = warnings.filter((warning): warning is PlainText => Boolean(warning));
    return { success: true, ...(said.length > 0 ? { warnings: said } : {}) };
}

/**
 * What the SC reads for a failure: a sentence of ours as written (a PlainError's), Adobe's
 * permission and outage refusals in plain words, anything else as it was written. The raw words
 * behind a plain sentence still reach Debug Logs.
 */
export function readableFailure(failure: Error | string, logger: Logger): PlainText {
    if (failure instanceof PlainError) {
        const raw = rawBehind(failure);
        if (raw) logger.warn(`[AppBuilderComponent Runner] ${raw}`);
        return failure.plain;
    }
    const reason = typeof failure === 'string' ? failure : failure.message;
    const said = explainAdobeAccessFailure(reason);
    if (!said) return notYetPlain(reason);
    logger.warn(`[AppBuilderComponent Runner] Adobe refused: ${reason}`);
    return said;
}

/** What a run answers for an id the project does not have. */
export function notFound(id: string): RunnerResult {
    // Words only an agent or a developer reads: the catalog's code name for an integration.
    return { success: false, error: notYetPlain(`AppBuilderComponent "${id}" not found.`) };
}
