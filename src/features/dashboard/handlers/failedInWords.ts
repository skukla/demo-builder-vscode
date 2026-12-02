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

import { agentDetailOf, failureSentence, rawWords } from '@/core/utils/failureSentence';
import type { PlainText } from '@/core/utils/plainText';
import type { HandlerContext, HandlerResponse } from '@/types/handlers';

/**
 * Answer a failure with `failureSentence` (core); the raw words behind it go to the log and to
 * an agent (`agentDetail`), never to the screen.
 *
 * @param stem - our words without a full stop, e.g. "Could not read the products"
 */
export function failedInWords(context: HandlerContext, stem: PlainText, error: unknown): HandlerResponse {
    const raw = rawWords(error);
    if (raw) context.logger.warn(`[Dashboard] ${stem}: ${raw}`);
    return { success: false, error: failureSentence(stem, error), ...agentDetailOf(error) };
}
