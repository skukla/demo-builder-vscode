/**
 * Hand-written declarations for plainWordsCommands.js so the test tree typechecks
 * (tsconfig.test.json has no allowJs). Keep in sync with plainWordsCommands.js.
 */

import type { OwnSentencesLedger, TreeReading } from './ownSentences';

/** A bad argument: the command line prints its message and exits 2. */
export class UsageError extends Error {}

/** Each job takes the repo root and its own arguments; it prints and may write files. */
export const COMMANDS: Readonly<
    Record<'ledger-sync' | 'gaps' | 'split' | 'mark' | 'unmark', (root: string, argv: string[]) => void>
>;

export const LEDGER_PATH: string;

export function scan(root: string): {
    files: string[];
    ledger: OwnSentencesLedger;
    tree: TreeReading;
};

/** The sources `gaps --debt` reads: every scanned file but the one defining `notYetPlain`. */
export function debtSources(root: string): Array<{ file: string; text: string }>;
