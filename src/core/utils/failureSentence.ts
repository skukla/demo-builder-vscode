/**
 * A failure in our words (PL-124): our stem, then the sentence the error carries when it is a
 * sentence of ours, else our stem alone. The raw words behind it are the caller's to log.
 *
 * Moved here from the dashboard's handlers when the Adobe project and workspace creation needed it
 * too; the critical-error notification uses it as well.
 *
 * @module core/utils/failureSentence
 */

import { plainLine, plainOf, type PlainText } from '@/core/utils/plainText';

/**
 * `<stem>: <sentence>` when the error carries a sentence of ours, else `<stem>.`
 *
 * @param stem - our words without a full stop, e.g. "Could not read the products"
 * @param error - what was thrown or answered
 * @returns the sentence a person reads
 */
export function failureSentence(stem: PlainText, error: unknown): PlainText {
    const ours = plainOf(error);
    return ours ? plainLine`${stem}: ${ours}` : plainLine`${stem}.`;
}
