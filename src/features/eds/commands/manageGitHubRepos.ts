/**
 * Command: Manage GitHub Repositories
 *
 * Interactive VS Code command to manage ALL user's GitHub repositories.
 *
 * Features:
 * - Fetches ALL repositories from GitHub API (not filtered by Demo Builder projects)
 * - Shows linkage info for repos connected to Demo Builder projects
 * - Multi-select QuickPick for batch operations
 * - Batch deletion with confirmation; a storefront's code on aem.live goes with its
 *   repository (EDS-67, `deleteStorefrontRepository`)
 * - GitHub sign-in through the one GitHub sign-in (`signInToGitHub`)
 */

import * as vscode from 'vscode';
import { getLinkedEdsProjects } from '../services/resourceCleanupHelpers';
import {
    deleteStorefrontRepository,
    type StorefrontRepoDeletion,
} from '../services/storefront/storefrontCodeRemoval';
import { ServiceLocator } from '@/core/di/serviceLocator';
import { getLogger } from '@/core/logging/debugLogger';
import {
    plain,
    plainJoin,
    plainLine,
    plainList,
    plainName,
    PlainError,
    type PlainText,
} from '@/core/utils/plainText';
import { showPlainError, showPlainWarning } from '@/core/vscode/plainNotice';
import { showSuccessInStatusBar } from '@/core/vscode/statusBarSuccess';
import { signInToGitHub, type GitHubSignInTokenStore } from '@/features/eds/handlers/edsGitHubHandlers';
import type { Logger } from '@/types/logger';

interface RepoQuickPickItem extends vscode.QuickPickItem {
    repoFullName: string;
    linkedProject?: string;
}

/** What a batch delete did. */
export interface RepoBatchOutcome {
    deleted: string[];
    failed: Array<{ repo: string; error: string }>;
    /**
     * Deleted storefronts that AEM may still hold something of, a line each with the SC's
     * sentence: their code on aem.live (EDS-67), their site configuration (EDS-73).
     */
    aemLeft: Array<{ repo: string; summary: PlainText }>;
    /**
     * Storefronts NOT deleted, because there was no working DA.live sign-in to remove their
     * code with (owner, 2026-10-28), each with the SC's sentence.
     */
    kept: Array<{ repo: string; reason: PlainText }>;
}

export interface RepoBatchDeps {
    logger: Logger;
    /** Delete one repository and, for a storefront, its code on aem.live after it. */
    deleteRepository: (owner: string, repo: string) => Promise<StorefrontRepoDeletion>;
    /** Each repository as it starts. */
    onRepo?: (repo: string) => void;
}

/**
 * Delete each repository in turn. One failure never stops the rest; each is recorded.
 *
 * @param repos - `owner/repo` names
 * @param deps - the delete, and where to log and report
 */
export async function deleteGitHubRepos(repos: string[], deps: RepoBatchDeps): Promise<RepoBatchOutcome> {
    const outcome: RepoBatchOutcome = { deleted: [], failed: [], aemLeft: [], kept: [] };
    for (const repo of repos) {
        deps.onRepo?.(repo);
        try {
            const [owner, repoName] = repo.split('/');
            if (!owner || !repoName) {
                throw new PlainError(plainLine`Invalid repository format: ${plainName(repo)}`);
            }
            const { code, siteConfig, kept } = await deps.deleteRepository(owner, repoName);
            if (kept) {
                outcome.kept.push({ repo, reason: kept });
                deps.logger.warn(`[GitHub Manage] Kept: ${repo} - ${kept}`);
                continue;
            }
            outcome.deleted.push(repo);
            if (code?.summary) outcome.aemLeft.push({ repo, summary: code.summary });
            if (siteConfig && !siteConfig.removed) outcome.aemLeft.push({ repo, summary: siteConfig.summary });
            deps.logger.info(`[GitHub Manage] ✓ Deleted: ${repo}`);
        } catch (error) {
            const errorMsg = (error as Error).message;
            outcome.failed.push({ repo, error: errorMsg });
            deps.logger.error(`[GitHub Manage] ✗ Failed: ${repo} - ${errorMsg}`);
        }
    }
    return outcome;
}

/**
 * What the SC is told: a success only when everything went, code included, so a
 * storefront whose code still answers is never reported as cleanly deleted.
 */
export function describeRepoOutcome(outcome: RepoBatchOutcome): {
    level: 'success' | 'warning' | 'error';
    message: PlainText;
} {
    const { deleted, failed, aemLeft, kept } = outcome;
    // The repository names, as `owner/repo` ids, in one comma list.
    const repoList = (rows: ReadonlyArray<{ repo: string }>) => plainList(rows.map((r) => plainName(r.repo)));
    if (kept.length > 0) {
        // One sentence for the lot: the reason is the same, and it says what to do.
        const done = deleted.length > 0 ? plainLine`Deleted ${deleted.length}. ` : plain('');
        const broken = failed.length > 0 ? plainLine` Failed: ${repoList(failed)}.` : plain('');
        const message = plainLine`${done}Kept ${repoList(kept)}. ${kept[0].reason}${broken}`;
        return { level: 'warning', message };
    }
    if (deleted.length === 0) {
        return {
            level: 'error',
            message: plainLine`Failed to delete all ${failed.length} repositories.`,
        };
    }
    if (failed.length > 0) {
        return {
            level: 'warning',
            message: plainLine`Deleted ${deleted.length}, failed ${failed.length}: ${repoList(failed)}`,
        };
    }
    const count = plainLine`Deleted ${deleted.length} repositor${plain(deleted.length !== 1 ? 'ies' : 'y')}`;
    if (aemLeft.length > 0) {
        const left = plainJoin(aemLeft.map((c) => plainLine`${plainName(c.repo)}: ${c.summary}`));
        return { level: 'warning', message: plainLine`${count}. ${left}` };
    }
    return { level: 'success', message: count };
}

/**
 * Ask the SC to sign in, then sign in through the one GitHub sign-in (`signInToGitHub`):
 * every scope the extension uses, and the recovery from a stale cached session. This
 * command stored a token scoped only ['repo','delete_repo'] until PL-104 fix 2, and the
 * stored token is the one every later GitHub call reads.
 *
 * @returns whether a token is now stored
 */
export async function signInForRepoManagement(tokenService: GitHubSignInTokenStore, logger: Logger): Promise<boolean> {
    const signInButton = 'Sign In';
    const selection = await showPlainWarning(
        plain('GitHub authentication required to manage repositories.'),
        signInButton,
    );
    if (selection !== signInButton) return false;

    try {
        const outcome = await signInToGitHub(tokenService, logger);
        return !('error' in outcome);
    } catch (error) {
        logger.error('[GitHub Manage] Authentication failed:', error as Error);
        showPlainError(plain('GitHub authentication failed. Please try again.'));
        return false;
    }
}

export async function manageGitHubReposCommand(context: vscode.ExtensionContext): Promise<void> {
    const logger = getLogger();

    try {
        // Step 1: Check GitHub authentication
        const { getGitHubServices, tryCreateDaLiveTokenProvider } = await import('@/features/eds/handlers/edsHelpers');

        // getGitHubServices' parameter is narrowed to the one field it reads,
        // so a command without a full HandlerContext calls it without a cast.
        const { tokenService, repoOperations, repoLifecycle, fileOperations } = getGitHubServices(context.secrets);

        // Check if we have a valid token
        let token = await tokenService.getToken();
        if (!token) {
            // Declined or failed: the sign-in has already said what it needs to.
            if (!(await signInForRepoManagement(tokenService, logger))) return;
            token = await tokenService.getToken();
        }

        if (!token) {
            showPlainError(plain('GitHub authentication required.'));
            return;
        }

        // Step 2: Load ALL user repositories from GitHub API + Demo Builder linkage info
        const stateManager = ServiceLocator.getStateManager();
        if (!stateManager) {
            showPlainError(plain('Extension not fully initialized. Please try again.'));
            return;
        }

        let allRepos: Array<{ fullName: string }> = [];
        const repoToProjectMap = new Map<string, string[]>();

        await vscode.window.withProgress(
            {
                location: vscode.ProgressLocation.Notification,
                title: 'Loading GitHub Repositories',
                cancellable: false,
            },
            async () => {
                try {
                    // Fetch ALL repositories from GitHub API
                    allRepos = await repoOperations.listUserRepositories();
                    logger.debug(`[GitHub Manage] Found ${allRepos.length} GitHub repositories`);

                    // Also load Demo Builder projects to show linkage info
                    const edsProjects = await getLinkedEdsProjects(stateManager);
                    logger.debug(`[GitHub Manage] Found ${edsProjects.length} linked EDS projects`);

                    // Build map of repo -> projects (for linkage display only)
                    for (const project of edsProjects) {
                        if (project.metadata.githubRepo) {
                            const repo = project.metadata.githubRepo;
                            const projects = repoToProjectMap.get(repo) || [];
                            projects.push(project.name);
                            repoToProjectMap.set(repo, projects);
                        }
                    }
                } catch (error) {
                    logger.error('[GitHub Manage] Failed to load repositories:', error as Error);
                    throw error;
                }
            },
        );

        if (allRepos.length === 0) {
            vscode.window.showInformationMessage('No GitHub repositories found for your account.');
            return;
        }

        // Step 3: Create QuickPick items from ALL repos
        const quickPickItems: RepoQuickPickItem[] = allRepos.map((repo) => {
            const linkedProjects = repoToProjectMap.get(repo.fullName) || [];
            return {
                label: `$(repo) ${repo.fullName}`,
                description:
                    linkedProjects.length > 0
                        ? `Linked to: ${linkedProjects.join(', ')}`
                        : undefined,
                repoFullName: repo.fullName,
                linkedProject: linkedProjects[0],
            };
        });

        // Step 4: Show multi-select QuickPick
        const selectedItems = await vscode.window.showQuickPick(quickPickItems, {
            canPickMany: true,
            placeHolder: `Select repositories to delete (${allRepos.length} total)`,
            title: 'Manage GitHub Repositories',
            matchOnDescription: true,
        });

        if (!selectedItems || selectedItems.length === 0) {
            return; // User cancelled or selected nothing
        }

        // Step 5: Confirm deletion with strong warning
        const reposToDelete = selectedItems.map((item) => item.repoFullName);
        const confirmMessage =
            reposToDelete.length === 1
                ? plainLine`Delete repository "${plainName(reposToDelete[0])}"?`
                : plainLine`Delete ${reposToDelete.length} repositories?`;

        const confirmDetail = plainJoin([
            plain('WARNING: This will permanently delete the selected repositories from GitHub.'),
            plain('All code, issues, pull requests, and releases will be lost.'),
            plain("A storefront's code on aem.live is removed with its repository."),
            plain('This action cannot be undone.'),
        ]);

        const confirmed = await showPlainWarning(
            confirmMessage,
            { modal: true, detail: confirmDetail },
            'Delete Permanently',
        );

        if (confirmed !== 'Delete Permanently') {
            return; // User cancelled
        }

        // Step 6: Delete selected repositories, and a storefront's code on aem.live
        // after each (EDS-67): the DA.live session, read without asking, removes it.
        const tokenProvider = tryCreateDaLiveTokenProvider(context);
        const outcome = await vscode.window.withProgress(
            {
                location: vscode.ProgressLocation.Notification,
                title: 'Deleting Repositories',
                cancellable: false,
            },
            (progress) =>
                deleteGitHubRepos(reposToDelete, {
                    logger,
                    deleteRepository: (owner, repo) =>
                        deleteStorefrontRepository(
                            { owner, repo },
                            {
                                files: fileOperations,
                                deleteRepository: (o, r) => repoLifecycle.deleteRepository(o, r),
                                tokenProvider,
                                logger,
                            },
                        ),
                    // Which repository; how many is a count, never a position (handbook, progress).
                    onRepo: (repo) => progress.report({ message: repo, increment: 100 / reposToDelete.length }),
                }),
        );

        // Step 7: Show results. A success says so as every success does: a ✅ line that
        // goes by itself (owner, 2026-10-15). The other outcomes stay messages that wait.
        const told = describeRepoOutcome(outcome);
        if (told.level === 'success') showSuccessInStatusBar(told.message);
        else if (told.level === 'warning') showPlainWarning(told.message);
        else showPlainError(told.message);

        logger.info(
            `[GitHub Manage] Complete - Deleted: ${outcome.deleted.length}, Failed: ${outcome.failed.length}, ` +
                `kept: ${outcome.kept.length}, left on AEM: ${outcome.aemLeft.length}`,
        );
    } catch (error) {
        logger.error('[GitHub Manage Command] Error:', error as Error);
        showPlainError(plain('Failed to manage GitHub repositories.'));
    }
}
