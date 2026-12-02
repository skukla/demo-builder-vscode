/**
 * Hand-written declarations for plainWordsWork.js so the test tree typechecks
 * (tsconfig.test.json has no allowJs). Keep in sync with plainWordsWork.js.
 */

import type { Gaps, LedgerKind, OwnKind, OwnSentencesLedger, OwnSite } from './ownSentences';
import type { DebtSite } from './plainSentences';

/** A site whose kind is the ledger's (an internal invariant reads `internalInvariant`). */
export type LedgerSite = Omit<OwnSite, 'kind'> & { readonly kind: LedgerKind };

export interface LedgerSync<L extends OwnSentencesLedger> {
    readonly ledger: L;
    readonly added: Array<{ key: string; kind: OwnKind }>;
    readonly removed: string[];
    readonly rekinded: Array<{ key: string; from: OwnKind; to: OwnKind }>;
    readonly forAPerson: {
        readonly goneInvariants: string[];
        readonly unreasoned: string[];
        readonly notAnInvariant: string[];
    };
}

/** One `notYetPlain` use, with the trimmed source line it sits on. */
export interface DebtUse extends DebtSite {
    readonly code: string;
}

export interface WorkEntry {
    readonly file: string;
    readonly sentences: LedgerSite[];
    readonly gaps?: Gaps;
    /** The file's `notYetPlain` uses, when it has any (`debtByFile`, `withDebt`). */
    readonly debt?: DebtUse[];
    /** Present on a `--debt` worklist: the file's area, as the rest of the tool names it. */
    readonly area?: string;
}

export interface WorkGroup {
    readonly weight: number;
    /** The families kept whole in this group (`familyOf`), such as `dashboard:erp`. */
    readonly families: string[];
    readonly files: WorkEntry[];
}

/** The kinds that count as not yet plain, shared with own-sentences.test.ts's area ceilings. */
export const UNMARKED: ReadonlySet<LedgerKind>;

export function syncLedger<L extends OwnSentencesLedger>(
    ledger: L,
    sites: readonly OwnSite[]
): LedgerSync<L>;

export function ledgerText(ledger: OwnSentencesLedger): string;

export function gapsByFile(
    sites: readonly LedgerSite[],
    fileGaps?: Readonly<Record<string, Gaps>>,
    areaOf?: (file: string) => string,
    area?: string
): WorkEntry[];

/** The `notYetPlain` uses file by file; files with none are left out. */
export function debtByFile(
    sources: ReadonlyArray<{ file: string; text: string }>,
    areaOf?: (file: string) => string,
    area?: string
): WorkEntry[];

/** The worklist with each file's `notYetPlain` uses (`debtByFile`'s list) added. */
export function withDebt(worklist: readonly WorkEntry[], uses: readonly WorkEntry[]): WorkEntry[];

export function familyOf(file: string): string;

export function weightOf(entry: WorkEntry): number;

/** Throws a RangeError unless `groups` is a whole number, 1 or more. */
export function splitWork(worklist: readonly WorkEntry[], groups: number): WorkGroup[];
