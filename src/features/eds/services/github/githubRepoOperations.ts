/**
 * GitHub Repository Operations — the reads.
 *
 * What GitHub says about repositories the SC can see: one repository by name,
 * whether the SC can push to it, and the list the repository picker shows (with
 * the single-sign-on gap GitHub only reports in a header, EDS-17).
 *
 * Until 2026-10-08 this file also created, flagged, polled, deleted and archived
 * repositories, and carried a `git clone` nothing called. EDS-8 split it by job:
 * the writes and the readiness poll are `githubRepoLifecycle.ts`; the clone was
 * deleted with the CommandExecutor the constructor took only for it.
 *
 * @module features/eds/services/github/githubRepoOperations
 */

import { knownGitHubPlain } from '../errorFormatters';
import type {
    GitHubRepo,
    GitHubApiError,
} from '../types';
import { GitHubAuthenticatedOperations } from './githubAuthenticatedOperations';
import { explainOrgRefusal } from './githubOrgRefusal';
import { toGitHubRepo } from './githubRepoRecord';
import type { GitHubTokenService } from './githubTokenService';
import { getLogger } from '@/core/logging/debugLogger';
import { plain, PlainError, type PlainText } from '@/core/utils/plainText';
import type { Logger } from '@/types/logger';

/** GitHub API repository response shape (subset used by this module) */
interface GitHubApiRepoResponse {
    id: number;
    name: string;
    full_name: string;
    html_url: string;
    clone_url: string;
    default_branch: string;
    description: string | null;
    updated_at: string;
    private: boolean;
    permissions?: {
        push?: boolean;
        pull?: boolean;
        admin?: boolean;
    };
}

/** Whether this sign-in can push to a repository, and why not when it cannot. */
export interface RepositoryAccess {
    hasAccess: boolean;
    repo?: GitHubRepo;
    /**
     * Without access, why, as a code (`error` holds the words): GitHub said this sign-in
     * cannot push (`no-write`); GitHub showed no permissions at all, as it may for a token
     * that is not a person's (`unknown`); the repository is not there for this sign-in
     * (`not-found`); an organization's own rule refused it, such as single sign-on or its
     * approval of the app VS Code signs in through (`org-refusal`, with `error` saying what
     * to do, from `explainOrgRefusal`); or GitHub refused the question itself (`refused`:
     * a 403 can be a rate limit).
     */
    denial?: 'no-write' | 'unknown' | 'not-found' | 'org-refusal' | 'refused';
    error?: PlainText;
}

export class GitHubRepoOperations extends GitHubAuthenticatedOperations {
    private logger: Logger;

    constructor(tokenService: GitHubTokenService, logger?: Logger) {
        super(tokenService);
        this.logger = logger ?? getLogger();
    }

    /**
     * Get repository information
     * @param owner - Repository owner
     * @param repo - Repository name
     * @returns Repository information
     */
    async getRepository(owner: string, repo: string): Promise<GitHubRepo> {
        const octokit = await this.ensureAuthenticated();

        try {
            const response = await octokit.request('GET /repos/{owner}/{repo}', {
                owner,
                repo,
            });

            return toGitHubRepo(response.data);
        } catch (error) {
            const apiError = error as GitHubApiError;

            if (apiError.status === 404) {
                // The status rides along: "GitHub says it does not exist" is an answer, where a
                // network or sign-in failure is not one, and callers tell them apart by it.
                throw Object.assign(new PlainError(plain('Repository not found')), { status: 404 });
            }

            if (apiError.status === 403) {
                throw new PlainError(explainOrgRefusal(error, owner) ?? plain('Access denied to this repository'));
            }

            throw error;
        }
    }

    /**
     * List repositories accessible to the authenticated user
     * @returns Array of repositories with write access
     */
    async listUserRepositories(): Promise<GitHubRepo[]> {
        const octokit = await this.ensureAuthenticated();

        try {
            const allRepos: GitHubRepo[] = [];
            let page = 1;
            const perPage = 100;

            while (true) {
                const response = await octokit.request('GET /user/repos', {
                    sort: 'updated',
                    direction: 'desc',
                    per_page: perPage,
                    page,
                    affiliation: 'owner,collaborator',
                });

                const repos = response.data;
                this.logger.debug(`[GitHub:ListRepos] Page ${page}: received ${repos.length} repos`);
                this.warnIfSsoHidRepos(response.headers);

                // Filter to only repos with push access and map to our type
                const mappedRepos = (repos as GitHubApiRepoResponse[])
                    .filter((repo) => repo.permissions?.push)
                    .map((repo) => ({
                        id: repo.id,
                        name: repo.name,
                        fullName: repo.full_name,
                        htmlUrl: repo.html_url,
                        cloneUrl: repo.clone_url,
                        defaultBranch: repo.default_branch,
                        description: repo.description,
                        updatedAt: repo.updated_at,
                        isPrivate: repo.private,
                    }));

                const filteredOut = repos.length - mappedRepos.length;
                if (filteredOut > 0) {
                    this.logger.debug(`[GitHub:ListRepos] Page ${page}: filtered out ${filteredOut} repos (no push access)`);
                }

                allRepos.push(...mappedRepos);

                // If we got fewer repos than perPage, we've reached the end
                if (repos.length < perPage) {
                    break;
                }

                page++;

                // Safety limit: don't fetch more than 10 pages (1000 repos)
                if (page > 10) {
                    this.logger.warn('[GitHub] Reached pagination limit (1000 repos)');
                    break;
                }
            }

            this.logger.debug(`[GitHub:ListRepos] Total repos returned: ${allRepos.length}`);
            return allRepos;
        } catch (error) {
            const apiError = error as GitHubApiError;
            this.logger.error('[GitHub:ListRepos] Failed to list repositories', error as Error);
            this.logger.debug(`[GitHub:ListRepos] Error status: ${apiError.status}, message: ${(error as Error).message}`);
            // A known GitHub cause (an expired session, a rate limit) says itself, not the generic line.
            throw new PlainError(
                knownGitHubPlain(error) ?? plain('Failed to list repositories'),
                `Failed to list repositories: ${(error as Error).message}`,
            );
        }
    }

    /**
     * Check if user has access to a repository
     * @param owner - Repository owner
     * @param repo - Repository name
     * @returns Object with hasAccess boolean and optional repo info or error; without access,
     *   `denial` says why (see {@link RepositoryAccess})
     */
    async checkRepositoryAccess(
        owner: string,
        repo: string,
    ): Promise<RepositoryAccess> {
        const octokit = await this.ensureAuthenticated();

        try {
            const response = await octokit.request('GET /repos/{owner}/{repo}', {
                owner,
                repo,
            });

            // Check if user has push access (needed for EDS operations)
            const permissions = response.data.permissions as { push?: boolean } | undefined;
            const hasPushAccess = permissions?.push ?? false;

            if (!hasPushAccess) {
                return {
                    hasAccess: false,
                    denial: permissions ? 'no-write' : 'unknown',
                    error: plain('You need write access to this repository'),
                };
            }

            return { hasAccess: true, repo: toGitHubRepo(response.data) };
        } catch (error) {
            const apiError = error as GitHubApiError;

            if (apiError.status === 404) {
                return {
                    hasAccess: false,
                    denial: 'not-found',
                    error: plain('Repository not found'),
                };
            }

            if (apiError.status === 403) {
                const orgRefusal = explainOrgRefusal(error, owner);
                return {
                    hasAccess: false,
                    denial: orgRefusal ? 'org-refusal' : 'refused',
                    error: orgRefusal ?? plain('Access denied to this repository'),
                };
            }

            throw error;
        }
    }

    /**
     * GitHub leaves out the repositories of an organization whose single sign-on
     * this sign-in is not authorized for, and says so only in a header:
     * `X-GitHub-SSO: partial-results; organizations=<ids>` (docs.github.com/en/rest/
     * authentication/authenticating-to-the-rest-api, read 2026-10-04). EDS-17.
     */
    private warnIfSsoHidRepos(headers: Record<string, unknown> | undefined): void {
        const sso = headers?.['x-github-sso'];
        if (typeof sso === 'string' && sso.startsWith('partial-results')) {
            this.logger.warn(
                '[GitHub:ListRepos] Some organization repositories are hidden: those organizations ' +
                    `require single sign-on this GitHub sign-in is not authorized for (${sso})`,
            );
        }
    }
}
