/** Hand-written declarations for `localSettings.js`, so the test tree typechecks. */

export function vscodeSetting(key: string, userDir?: string): string | undefined;

export function githubCliToken(): string | undefined;

export function lastPublishedStorefront(
    projectsDir?: string,
): { owner: string; repo: string; daOrg: string; daSite: string } | undefined;
