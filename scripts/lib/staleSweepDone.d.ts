/**
 * Hand-written declarations for the plain-JS rule so the test tree typechecks
 * (tsconfig.test.json has no allowJs). Keep in sync with staleSweepDone.js.
 */

export function staleSweepDone(t: {
    reached: number;
    queued: number;
    measured: number;
    failed: number;
    timedOut: number;
}): boolean;
