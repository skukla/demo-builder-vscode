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

import { knownPlain, plain, plainClause, PlainError, plainLine, plainOf, rawBehind, type PlainText } from '@/core/utils/plainText';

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
 * The raw words behind a failure, for the log and an agent: a PlainError's own when it carries more
 * than its sentence, else the message. Undefined when the sentence is all there is.
 */
export function rawWords(error: unknown): string | undefined {
    if (error instanceof PlainError) return rawBehind(error);
    return error instanceof Error ? error.message : String(error);
}

/** {@link rawWords} as an answer's `agentDetail`, to spread; nothing when there are none. */
export function agentDetailOf(error: unknown): { agentDetail?: string } {
    const agentDetail = rawWords(error);
    return agentDetail ? { agentDetail } : {};
}

/**
 * ` (<cause>)` for the middle of a sentence of ours, or nothing when the cause is not known:
 * plainLine`Couldn't list the pages${inBrackets(knownCause(error))}, so none were removed.`
 * reads "Couldn't list the pages (No answer came in time), so none were removed." The two
 * builders below put the cause last; this is for a sentence that goes on after it.
 *
 * @param cause - the cause in our words (`knownCause`), when there is one
 */
export function inBrackets(cause: PlainText | undefined): PlainText {
    return cause ? plainLine` (${plainClause(cause)})` : plain('');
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
 * for a sentence that already ends in a full stop, where `failureSentence` takes a stem. The cause
 * gets a full stop when it was written without one ("Failed to purge cache").
 *
 * @param sentence - our sentence, with its full stop
 * @param error - what was thrown or answered
 * @param known - the area's translator for causes it knows (default: the core's `knownPlain`)
 * @returns the sentence a person reads
 */
export function thenKnownCause(sentence: PlainText, error: unknown, known: KnownCause = knownPlain): PlainText {
    const cause = knownCause(error, known);
    return cause ? plainLine`${sentence} ${plainClause(cause)}.` : sentence;
}
