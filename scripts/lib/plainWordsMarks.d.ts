/**
 * Hand-written declarations for plainWordsMarks.js so the test tree typechecks
 * (tsconfig.test.json has no allowJs). Keep in sync with plainWordsMarks.js.
 */

import type { LedgerKind, OwnSite } from './ownSentences';

export interface Refusal {
    readonly line: number;
    readonly why: string;
    readonly text?: string;
}

export interface MarkResult {
    readonly source: string;
    readonly marked: Array<{ line: number; text: string; wrappedAsNames: string[] }>;
    readonly refused: Refusal[];
}

export interface UnmarkResult {
    readonly source: string;
    readonly unmarked: Array<{ line: number; text: string }>;
    readonly refused: Refusal[];
}

/** A site as the scan reads it, or with the ledger's kind applied (`internalInvariant`). */
export type MarkableSite = Omit<OwnSite, 'kind'> & { readonly kind: LedgerKind };

/**
 * `sites` must be the scan's sites for THIS source: their `wordsAt` offsets are used as is. Give
 * them the ledger's kind, so an internal invariant is refused.
 */
export function markSource(
    file: string,
    source: string,
    sites: readonly MarkableSite[],
    lines: readonly number[]
): MarkResult;

export function unmarkSource(file: string, source: string, lines: readonly number[]): UnmarkResult;
