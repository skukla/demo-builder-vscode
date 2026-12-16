/** Declarations for quickCheckPaths.js (tsconfig.test.json has no allowJs). Keep in sync. */

/** Up to three test files nearest a path that is not there, closest name first. */
export function nearestTests(root: string, missing: string): string[];
