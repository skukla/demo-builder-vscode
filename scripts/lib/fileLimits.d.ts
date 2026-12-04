/** Declarations for fileLimits.js (tsconfig.test.json has no allowJs). Keep in sync. */

export function limitFor(path: string): { kind: string; limit: number } | null;

export function excluded(path: string): boolean;
