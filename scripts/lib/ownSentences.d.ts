/**
 * Hand-written declarations for the plain-JS scan so the test tree typechecks
 * (tsconfig.test.json has no allowJs). Keep in sync with ownSentences.js.
 */

/** What a site's words are, as read off the code. */
export type OwnKind = 'ownLiteral' | 'ownTemplateRaw' | 'rethrowRaw' | 'passedOn' | 'customClass';

/** A read kind, or the ledger's own `internalInvariant` (owner decision 3). */
export type LedgerKind = OwnKind | 'internalInvariant';

/** Where the words go: see the header of ownSentences.js. */
export type Sink =
    | 'thrown'
    | 'errorField'
    | 'reasonField'
    | 'assignment'
    | 'errorNotification'
    | 'warningNotification'
    | 'failureList'
    | 'helperArgument'
    | 'returnedWords'
    | 'rawReturn'
    | 'class';

export interface OwnSite {
    readonly file: string;
    readonly line: number;
    readonly area: string;
    readonly kind: OwnKind;
    readonly sink: Sink;
    /** The fixed words the site writes (each `${…}` as `${}`), '' when it writes none of its own. */
    readonly words: string;
    readonly text: string;
    /** Character offsets of the words expression; absent on a class or a raw return. */
    readonly wordsAt?: { readonly start: number; readonly end: number };
    /** `file | text`, with ` #2` for a repeat in the same file. No line number. */
    readonly key: string;
}

export interface OwnSentencesLedger {
    readonly own: Readonly<Record<string, OwnKind>>;
    readonly internalInvariants: Readonly<Record<string, string>>;
}

export interface LedgerComparison {
    readonly unlisted: OwnSite[];
    readonly wrongKind: Array<{ key: string; listed: OwnKind; read: OwnKind }>;
    readonly stale: string[];
    readonly unreasoned: string[];
    /** Invariant rows whose site is not a plain `Error` with our words only. */
    readonly notAnInvariant: string[];
}

/** The shapes the scan knows it does not list, counted (see ownSentenceGaps.js). */
export interface Gaps {
    uiWords: number;
    modalWarnings: number;
    messageFields: number;
    handedOn: number;
    callsNotFollowed: number;
}

export interface TreeReading {
    readonly sites: OwnSite[];
    readonly gaps: Gaps;
    /** Each file with any gap, by path. */
    readonly gapsByFile: Readonly<Record<string, Gaps>>;
}

/** Whole-tree facts (error classes, failure helpers, raw-text helpers). Opaque to callers. */
export interface ProgramFacts {
    readonly __programFacts: unique symbol;
}

export function areaOf(file: string): string;

/** Classes and helpers come from this file alone unless `facts` is given. */
export function scanSource(file: string, source: string, facts?: ProgramFacts): OwnSite[];

/** The known gaps in one source. */
export function gapsOfSource(file: string, source: string): Gaps;

/** One read of the tree: every site and every known gap. */
export function scanTree(root: string, files: readonly string[]): TreeReading;

export function scanFiles(root: string, files: readonly string[]): OwnSite[];

export function sourceFiles(root: string): string[];

export function compareWithLedger(
    ledger: OwnSentencesLedger,
    sites: readonly OwnSite[]
): LedgerComparison;

export function ledgerKind(ledger: OwnSentencesLedger, site: OwnSite): LedgerKind;
