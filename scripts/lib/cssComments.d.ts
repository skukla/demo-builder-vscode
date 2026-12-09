/** Declarations for cssComments.js (tsconfig.test.json has no allowJs). Keep in sync. */

export function withoutComments(css: string): string;

export function changedBeyondComments(root: string, range: string, files: readonly string[]): string[];
