/**
 * Plain words: the one door failure text takes to a person (PL-102; owner, 2026-11-19).
 *
 * A failure a person reads is in plain words, never a library's, a CLI's or a server's own message.
 * Every field a screen draws a failure from is typed {@link PlainText}, and only these make one:
 * {@link plain} for a literal, {@link plainLine} for a sentence built from plain pieces,
 * {@link plainName} for a name the SC sees, {@link plainFailure} to translate whatever arrived, and a
 * translator module's own words through {@link translated}. eslint bans `as PlainText` outside this
 * module, and limits `translated` to the translator modules, so the compiler refuses raw text at
 * every such field. The raw text is not lost: it goes to the log and, where a door has one, to a
 * separate `agentDetail` field for an agent. A datapack removal's outcome has none: it carries
 * only plain words (`tests/sop/plain-text-debt.test.ts`), and its raw reason is in the Debug Logs
 * alone.
 *
 * Moved to core from the data installer (release walk F221, where it began) when the rule became
 * the whole extension's. The data installer's Commerce translations sit on top of it.
 *
 * {@link notYetPlain} is the named debt: text that is not yet typed at its source (raw text, words
 * only an agent reads, a `string` from another module), translated where the cause is known and
 * otherwise passed through as today. Wrap only the raw piece of a sentence of ours
 * (`plainLine\`ours ${notYetPlain(raw)}\``): a known raw phrase replaces the whole text it is
 * given. Its calls are counted by `tests/sop/plain-text-debt.test.ts` against a ceiling that only
 * falls.
 *
 * Pure, with no Node or VS Code import: the webview bundles draw from it too.
 *
 * @module core/utils/plainText
 */

import { andList } from './andList';

declare const PLAIN: unique symbol;

/** Words fit for a person's screen. Made only by the functions in `src/core/utils/plainText.ts`. */
export type PlainText = string & { readonly [PLAIN]: true };

/** A literal, and only a literal: a string built at run time is `never` here. */
type Literal<T extends string> = Record<never, never> extends Record<T, 1> ? never : T;

/**
 * A translator's own words. ONLY for a module whose job is turning raw text into plain words (the
 * data installer's `plainFailure`); eslint refuses its import anywhere else.
 */
export function translated(text: string): PlainText {
    return text as PlainText;
}

/** A literal already in plain words. Anything built at run time has to come through a translator. */
export function plain<T extends string>(text: Literal<T>): PlainText {
    return translated(text);
}

/** A name the SC sees and knows: a project, a website, a datapack. Never error text. */
export function plainName(name: string): PlainText {
    return translated(name);
}

/**
 * A sentence written here with plain pieces and counts in it:
 * plainLine`Couldn't open ${plainName(title)}.`, plainLine`${3} of ${10} products differ.`
 * A count is written as the SC reads numbers ("1,200").
 */
export function plainLine(strings: TemplateStringsArray, ...parts: ReadonlyArray<PlainText | number>): PlainText {
    const said = (part: PlainText | number): string => (typeof part === 'number' ? part.toLocaleString('en-US') : part);
    return translated(strings.reduce((line, piece, i) => `${line}${piece}${i < parts.length ? said(parts[i]) : ''}`, ''));
}

/** Plain lines as one paragraph, a space between. */
export function plainJoin(lines: readonly PlainText[]): PlainText {
    return translated(lines.join(' '));
}

/** The plain lines there are, one under another: what a dialog's detail lists. `gap` sets paragraphs apart. */
export function plainLines(lines: ReadonlyArray<PlainText | undefined>, gap: '\n' | '\n\n' = '\n'): PlainText {
    return translated(lines.filter(Boolean).join(gap));
}

/** Plain pieces as a list in a sentence: "a", "a and b", "a, b and c" (the shape `andList` writes). */
export function plainAnd(items: readonly PlainText[]): PlainText {
    return translated(andList(items));
}

/** Plain pieces as a comma list: "a", "a, b", "a, b, c" (the shape the site and address lists use). */
export function plainList(items: readonly PlainText[]): PlainText {
    return translated(items.join(', '));
}

/**
 * A plain sentence without its closing full stop, to sit inside another one:
 * plainLine`It could not be checked (${plainClause(why)}).` reads "(No answer came in time)." and not
 * "(No answer came in time.)." when `why` was translated.
 */
export function plainClause(line: PlainText): PlainText {
    return translated(line.replace(/\.$/u, ''));
}

/** Part of a plain sentence, cut by position: what is left of our words is still our words. */
export function plainSlice(line: PlainText, start: number, end?: number): PlainText {
    return translated(line.slice(start, end));
}

/** When nothing says what went wrong (owner decision 2, 2026-11-19). */
export const COULDNT_TELL = plain("Demo Builder couldn't tell what went wrong.");

/** No answer came: a request that timed out or a connection that dropped. */
export const NO_ANSWER =
    /did not (respond|answer)|timed? ?out|ETIMEDOUT|ECONNRESET|ECONNREFUSED|fetch failed|socket hang up/iu;

export const NO_ANSWER_IN_TIME = plain('No answer came in time.');

/**
 * Only a library's or a network's own words, never a phrase a sentence of ours might contain: these
 * translate text `notYetPlain` would otherwise pass through, so a match must be raw for certain. "did
 * not answer" is not here: "Commerce did not answer. Fill ERPs from Commerce again to retry." is a
 * sentence of ours, and swapping it lost the retry (found 2026-11-19).
 */
const RAW_NO_ANSWER = /ETIMEDOUT|ECONNRESET|ECONNREFUSED|fetch failed|socket hang up/u;

/** Raw words whose meaning is known, in plain words. The first that matches says it. */
const KNOWN: ReadonlyArray<readonly [RegExp, PlainText]> = [
    // git's 3-way apply without the file versions the change was made from (walk F295).
    [
        /lacks the necessary blob/u,
        plain(
            "Couldn't merge the changes: the versions of the files the changes were made from aren't available.",
        ),
    ],
    [RAW_NO_ANSWER, NO_ANSWER_IN_TIME],
];

function textOf(raw: unknown): string {
    if (raw instanceof Error) return raw.message;
    return typeof raw === 'string' ? raw : '';
}

/** The plain words for raw text whose meaning is known; undefined when it is not known. */
export function knownPlain(raw: unknown): PlainText | undefined {
    const text = textOf(raw);
    return KNOWN.find(([pattern]) => pattern.test(text))?.[1];
}

/** An Error that carries the sentence a person reads; its `message` stays the raw text for the log. */
export class PlainError extends Error {
    constructor(
        readonly plain: PlainText,
        message: string = plain,
    ) {
        super(message);
        this.name = 'PlainError';
    }
}

/**
 * The raw text behind a {@link PlainError}, when it carries more than its sentence: what a door that
 * answers with the sentence must still write to the log, or the reason is lost (PL-124 2a review F1).
 */
export function rawBehind(error: PlainError): string | undefined {
    return error.message === error.plain ? undefined : error.message;
}

/** A thrown failure's plain sentence, when it carries one. */
export function plainOf(error: unknown): PlainText | undefined {
    return error instanceof PlainError ? error.plain : undefined;
}

/**
 * Whatever arrived, in plain words: a {@link PlainError}'s sentence, a known meaning, or
 * {@link COULDNT_TELL}. Unknown text is never passed through; log it where it is caught.
 */
export function plainFailure(raw: unknown): PlainText {
    const said = plainOf(raw) ?? knownPlain(raw);
    if (said) return said;
    return NO_ANSWER.test(textOf(raw)) ? NO_ANSWER_IN_TIME : COULDNT_TELL;
}

/**
 * PL-102 DEBT. Text not yet typed at its source, translated where its meaning is known and
 * otherwise passed through unchanged, as it was before the rule. Each call is counted against a
 * ceiling that only falls (`tests/sop/plain-text-debt.test.ts`); slices 3 to 6 bring it to zero.
 */
export function notYetPlain(text: string): PlainText {
    return knownPlain(text) ?? translated(text);
}
