/**
 * Bring a storefront's local copy level with GitHub after the extension wrote to the repository
 * through GitHub's API (EDS-133).
 *
 * Config sync (at creation and at republish) commits config.json through the contents API, and a
 * reset rewrites the repository the same way. Neither touches the project's local copy, so it
 * stands behind GitHub and its next push (an agent's block tools, the push hook, Sync Storefront)
 * is refused. Measured 2026-12-14: behind 1 after a config sync, behind 12 after a reset.
 *
 * The one refresh the updates path already uses does the work (`refreshLocalStorefront`): fetch,
 * then fast-forward, dropping only a local change whose content is GitHub's own (the config.json
 * the extension also wrote locally). Anything else, a person's change or a commit of their own,
 * leaves the copy as it is, and the reason goes to the log. Best effort: this never throws, because
 * the write it follows has already landed on GitHub.
 *
 * @module features/updates/services/localCopyLevel
 */

import { injectTokenIntoUrl } from '@/features/eds/services/github/githubHelpers';
import { shellGitStep } from '@/features/eds/services/storefront/localCopyRefresh';
import {
    hasGitFolder,
    refreshAndLog,
    type LocalRefreshOutcome,
} from '@/features/updates/services/localStorefrontRefresh';
import type { GitStep } from '@/features/updates/services/templateMergeBase';
import type { Logger } from '@/types/logger';

export interface LevelLocalCopyInput {
    /** The project's local storefront copy. */
    storefrontPath: string;
    /** The storefront's GitHub repository, `owner/name`. */
    repo: string;
    /**
     * Where the SC's GitHub token comes from (the shared token service); injected into the fetch
     * URL only. Nothing is done without one, or when it cannot be read.
     */
    tokens: { getToken(): Promise<{ token: string } | undefined> };
    logger: Logger;
    /** Log prefix of the caller, e.g. `[ConfigSync]`. */
    logPrefix: string;
    /** Runs one git command in the copy; a shell in the copy's folder by default. */
    git?: GitStep;
}

async function readToken(tokens: LevelLocalCopyInput['tokens']): Promise<string | undefined> {
    try {
        return (await tokens.getToken())?.token;
    } catch {
        return undefined;
    }
}

/**
 * Fast-forward the local copy to GitHub when nothing of a person's would be lost; else leave it
 * and log why.
 *
 * @returns what the refresh did, or undefined when it did not run (no token, no git copy) or failed
 */
export async function levelLocalCopy(
    input: LevelLocalCopyInput,
): Promise<LocalRefreshOutcome | undefined> {
    const { storefrontPath, repo, logger, logPrefix } = input;
    const token = await readToken(input.tokens);
    if (!token || !(await hasGitFolder(storefrontPath))) return undefined;
    const remoteUrl = injectTokenIntoUrl(`https://github.com/${repo}.git`, token);
    const git = input.git ?? shellGitStep(storefrontPath);
    const request = { storefrontPath, remoteUrl, branch: 'main' };
    return refreshAndLog(git, request, logger, `${logPrefix} Local storefront copy`);
}
