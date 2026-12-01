/**
 * Hand-written declarations for handCounts.js so the test tree typechecks
 * (tsconfig.test.json has no allowJs). Keep in sync with handCounts.js.
 */

/** One hand-typed live count. */
export interface HandCount {
    readonly line: number;
    /** The number as written: `22`, `eight`, `Twenty-two`. */
    readonly cardinal: string;
    /** The noun with any modifiers (`webview bundles`), `of them`, or the ledger key. */
    readonly noun: string;
    /** The countable thing it names. */
    readonly thing: string;
    /** The sentence, whitespace-flattened. */
    readonly text: string;
}

export interface ScanOptions {
    /** Ledger keys whose backticked mention beside a number is a hit (`ledgerKeys(root)`). */
    readonly ledgerKeys?: readonly string[];
}

export interface Countable {
    readonly thing: string;
    readonly nouns: readonly string[];
    /** The true number, read from the source of truth. */
    count(): number;
}

/** The functions that each apply the AI-bundle gate (CLAUDE.md "Hit every surface" names them). */
export const AI_BUNDLE_SEAMS: readonly string[];

export function countables(root: string): Countable[];
export function ledgerKeys(root: string): string[];
export function scanMarkdown(text: string, opts?: ScanOptions): HandCount[];
export function scanComments(text: string, file: string, opts?: ScanOptions): HandCount[];
export function scanTitles(text: string, file: string, opts?: ScanOptions): HandCount[];

/** One hit from a whole-repo scan, with the repo-relative file it is in. */
export interface RepoHandCount extends HandCount {
    readonly file: string;
}

/** Which scans read a repo-relative file; `[]` when the file is out of scope. */
export function scansFor(file: string): Array<'markdown' | 'comments' | 'titles'>;
export function scanRepo(
    files: readonly string[],
    read: (file: string) => string,
    opts?: ScanOptions
): RepoHandCount[];
