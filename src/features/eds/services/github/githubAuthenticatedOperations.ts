/**
 * The authenticated Octokit the GitHub operations classes request through.
 *
 * One client per instance: built from the token service on the first request and
 * reused until the stored sign-in changes. `GitHubFileOperations`,
 * `GitHubTreeCommits`, `GitHubRepoOperations` and `GitHubRepoLifecycle` extend this rather than each
 * carrying the same ten lines — the file and repository classes did carry them
 * verbatim until the 2026-10-08 split (a pinned clone pair), and a third copy for
 * the tree commits would have made it three.
 *
 * @module features/eds/services/github/githubAuthenticatedOperations
 */

import { Octokit } from '@octokit/core';
import { createAuthenticatedOctokit, notSignedInToGitHub } from './githubHelpers';
import type { GitHubTokenService } from './githubTokenService';

export abstract class GitHubAuthenticatedOperations {
    protected tokenService: GitHubTokenService;
    private client: { token: string; octokit: InstanceType<typeof Octokit> } | null = null;

    protected constructor(tokenService: GitHubTokenService) {
        this.tokenService = tokenService;
    }

    /**
     * The client for the sign-in stored now. Rebuilt when that changes: these instances live as
     * long as the window, and one built for the first account went on acting as it after a
     * switch (AI-87).
     */
    protected async ensureAuthenticated(): Promise<InstanceType<typeof Octokit>> {
        const token = await this.tokenService.getToken();
        if (!token) {
            throw notSignedInToGitHub();
        }

        if (this.client?.token !== token.token) {
            this.client = { token: token.token, octokit: createAuthenticatedOctokit(token.token) };
        }

        return this.client.octokit;
    }
}
