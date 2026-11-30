/**
 * A failure a dashboard handler answers in our words (PL-124).
 *
 * Shared by the ERP verbs, the attribute-set verbs and the store preparation, so each answers a
 * step that threw the same way: our stem, then the sentence a PlainError carries; or our stem alone
 * when the error carries no sentence of ours. The raw words behind it go to the log, or the reason is
 * lost.
 *
 * @module features/dashboard/handlers/failedInWords
 */

import { PlainError, plainLine, plainOf, rawBehind, type PlainText } from '@/core/utils/plainText';
import type { HandlerContext, HandlerResponse } from '@/types/handlers';

/** The raw words behind a failure, for the log: a PlainError's own, else the message. */
function rawOf(error: unknown): string | undefined {
    if (error instanceof PlainError) return rawBehind(error);
    return error instanceof Error ? error.message : String(error);
}

/**
 * The sentence for a failure: `<stem>: <sentence>` when the error carries a sentence of ours, else
 * `<stem>.` For a door that also says it in a notification; it logs nothing.
 *
 * @param stem - our words without a full stop, e.g. "Could not read the products"
 */
export function failureSentence(stem: PlainText, error: unknown): PlainText {
    const ours = plainOf(error);
    return ours ? plainLine`${stem}: ${ours}` : plainLine`${stem}.`;
}

/**
 * Answer a failure with {@link failureSentence}, and log the raw words behind it.
 *
 * @param stem - our words without a full stop, e.g. "Could not read the products"
 */
export function failedInWords(context: HandlerContext, stem: PlainText, error: unknown): HandlerResponse {
    const raw = rawOf(error);
    if (raw) context.logger.warn(`[Dashboard] ${stem}: ${raw}`);
    return { success: false, error: failureSentence(stem, error) };
}
