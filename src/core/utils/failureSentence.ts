/**
 * A failure in our words (PL-124): our stem, then the cause when it is known (a sentence of ours the
 * error carries, or a meaning the area's translator knows), else our stem alone. The raw words
 * behind it are the caller's to log.
 *
 * Moved here from the dashboard's handlers when the Adobe project and workspace creation needed it
 * too; the critical-error notification uses it as well.
 *
 * @module core/utils/failureSentence
 */

import { knownPlain, plainLine, plainOf, type PlainText } from '@/core/utils/plainText';

/** An area's known causes: plain words for raw text it recognises, else undefined. */
export type KnownCause = (error: unknown) => PlainText | undefined;

/**
 * The cause of a failure in our words, when there is one: the sentence of ours a PlainError
 * carries, else a meaning the area's translator knows, else undefined. The rule both sentence
 * builders below use, and the one a caller that shapes its own sentence uses too.
 *
 * @param error - what was thrown or answered
 * @param known - the area's translator for causes it knows (default: the core's `knownPlain`)
 */
export function knownCause(error: unknown, known: KnownCause = knownPlain): PlainText | undefined {
    return plainOf(error) ?? known(error);
}

/**
 * `<stem>: <cause>` when the cause is known, else `<stem>.`
 *
 * @param stem - our words without a full stop, e.g. "Could not read the products"
 * @param error - what was thrown or answered
 * @param known - the area's translator for causes it knows (default: the core's `knownPlain`)
 * @returns the sentence a person reads
 */
export function failureSentence(
    stem: PlainText,
    error: unknown,
    known: KnownCause = knownPlain,
): PlainText {
    const cause = knownCause(error, known);
    return cause ? plainLine`${stem}: ${cause}` : plainLine`${stem}.`;
}

/**
 * A whole sentence of ours, then the cause as its own sentence when it is known, else the
 * sentence alone: "Commerce refused 1 of 2 product saves. No answer came in time." The form
 * for a sentence that already ends in a full stop, where `failureSentence` takes a stem.
 *
 * @param sentence - our sentence, with its full stop
 * @param error - what was thrown or answered
 * @param known - the area's translator for causes it knows (default: the core's `knownPlain`)
 * @returns the sentence a person reads
 */
export function thenKnownCause(sentence: PlainText, error: unknown, known: KnownCause = knownPlain): PlainText {
    const cause = knownCause(error, known);
    return cause ? plainLine`${sentence} ${cause}` : sentence;
}
