/**
 * Hand-written declarations for the plain-JS listing so the test tree typechecks
 * (tsconfig.test.json has no allowJs). Keep in sync with plainSentences.js.
 */

export interface RuleBreak {
    readonly rule: string;
    /** False for a heuristic that is reported, never enforced (Title Case). */
    readonly enforced: boolean;
}

export interface PlainSentence {
    readonly file: string;
    readonly line: number;
    readonly area: string;
    readonly side: 'webview' | 'extension';
    readonly maker: 'plain' | 'plainLine' | 'plainName' | 'PlainError' | 'translated';
    /** The fixed words, each `${…}` written `${}`. A name's or a constant's code for the other two. */
    readonly text: string;
    readonly landsIn: string;
    readonly inFunction: string | undefined;
    readonly breaks: RuleBreak[];
}

export function ruleBreaks(text: string): RuleBreak[];

export function plainSentencesIn(file: string, source: string): PlainSentence[];

/** Each use of `notYetPlain` in a source: a call, or the function handed on. */
export function debtUses(source: string): number;

/** The line of each use of `notYetPlain`, one entry per use. */
export function debtLines(source: string): number[];

/** The file that defines `notYetPlain`, left out of every count of the debt. */
export const DEBT_DEFINED_IN: string;

export function duplicates(sentences: readonly PlainSentence[]): Array<{ text: string; at: string[] }>;

export function ownRuleBreaks(
    sites: ReadonlyArray<{ file: string; line: number; kind: string; words: string }>,
): Array<{ at: string; kind: string; words: string; breaks: RuleBreak[] }>;
