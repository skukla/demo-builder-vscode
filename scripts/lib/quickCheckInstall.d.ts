/** Declarations for quickCheckInstall.js (tsconfig.test.json has no allowJs). Keep in sync. */

export const NPM_CI_TIMEOUT_MS: number;

/** Runs a command with its output in `log` (from `cwd`), stopping it at `timeoutMs`. */
export type NpmRun = (
    command: string,
    args: string[],
    options: { cwd: string; log: string; timeoutMs: number }
) => Promise<{ code: number | null; timedOut: boolean }>;

export function ensureInstalled(
    root: string,
    options: { run: NpmRun; say: (message: string) => void; pluginsDir?: string }
): Promise<void>;
