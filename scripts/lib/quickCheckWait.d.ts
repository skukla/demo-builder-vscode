/** Declarations for quickCheckWait.js (tsconfig.test.json has no allowJs). Keep in sync. */

export const JEST_WAIT_LIMIT_MS: number;
export const JEST_WAIT_POLL_MS: number;

export function waitForJest(
    ask: () => string | undefined,
    options: {
        limitMs: number;
        pollMs: number;
        now: () => number;
        sleep: (ms: number) => Promise<void>;
        say: (message: string) => void;
    }
): Promise<void>;
