/**
 * The temporary clone every template sync works in: clone the SC's repository, back up
 * the files it never overwrites, fetch the template, hand the checkout over, and always
 * remove it afterwards; then stage, commit and push. Split from `templateSyncService.ts`
 * by job (2026-10-16, EDS-51).
 *
 * @module features/updates/services/templateCheckout
 */

import * as fs from 'fs/promises';
import * as os from 'os';
import * as path from 'path';
import type { CommandResult } from '@/core/shell/types';
import { plain, plainLine, plainName, plainOf } from '@/core/utils/plainText';
import { TIMEOUTS } from '@/core/utils/timeoutConfig';
import { injectTokenIntoUrl } from '@/features/eds/services/github/githubHelpers';
import { cannotWriteSaid, readPushRefusal, writeAccessRefusal } from '@/features/updates/services/githubWriteAccess';
import { backupPreservedFiles } from '@/features/updates/services/preservedFiles';
import { describeStepFailure, failure, refusal } from '@/features/updates/services/templateSyncMessages';
import { TemplateSyncStepError } from '@/features/updates/services/templateSyncStepError';
import type {
    Checkout,
    GitHubAccess,
    TemplateSyncResult,
    TemplateSyncTarget,
} from '@/features/updates/services/templateSyncTypes';
import type { Logger } from '@/types/logger';

/** What the checkout needs: a git runner, a logger, the GitHub token and its access check. */
export interface SyncDeps {
    git: (cwd: string, command: string, timeout: number) => Promise<CommandResult>;
    logger: Logger;
    github: Pick<GitHubAccess, 'tokenService' | 'repoOperations'>;
}

/** The step that failed, for the log line: a step error's own sentence, else nothing. */
function stepOf(error: unknown): string {
    return error instanceof TemplateSyncStepError ? ` (${error.plain})` : '';
}

/**
 * Clone the SC's repo into a temp dir, back up the preserved files and fetch
 * the template, then hand the checkout to `work`. Any thrown step becomes a
 * failed result; the temp dir is always removed.
 */
export async function withCheckout(
    deps: SyncDeps,
    strategy: 'merge' | 'reset',
    target: TemplateSyncTarget,
    preserveFiles: string[],
    work: (checkout: Checkout) => Promise<TemplateSyncResult>,
): Promise<TemplateSyncResult> {
    // The SHARED instance. NOTE: this site only calls getToken() and never
    // validates, so a fresh instance cost nothing here — this is consistency with
    // the other call sites, not a fix for a redundant round trip.
    const { tokenService: githubTokenService } = deps.github;
    const token = await githubTokenService.getToken();
    if (!token) {
        const notSignedIn = plain('Not authenticated with GitHub');
        return failure(strategy, notSignedIn, notSignedIn);
    }

    const { repoOwner, repoName, templateOwner, templateRepo } = target;
    // Ask before cloning: a sign-in that cannot write would otherwise learn it at the push (EDS-129).
    const cannotWrite = await writeAccessRefusal(deps.github, repoOwner, repoName, deps.logger);
    if (cannotWrite) {
        deps.logger.warn(
            `[TemplateSync] Stopped before cloning: the GitHub sign-in cannot write to ${repoOwner}/${repoName}`,
        );
        return refusal(strategy, cannotWrite);
    }

    const branch = target.repoBranch ?? 'main';
    const templateBranch = target.templateBranch ?? 'main';
    const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'template-sync-'));
    deps.logger.info(`[TemplateSync] Starting ${strategy} from ${templateOwner}/${templateRepo} to ${repoOwner}/${repoName}`);

    try {
        deps.logger.debug(`[TemplateSync] Cloning user repo`);
        const userRepoUrl = injectTokenIntoUrl(`https://github.com/${repoOwner}/${repoName}.git`, token.token);
        const depth = strategy === 'merge' ? 50 : 1;
        const clone = `git clone --depth ${depth} --branch ${branch} "${userRepoUrl}" repo`;
        const cloneResult = await deps.git(tempDir, clone, TIMEOUTS.LONG);
        if (cloneResult.code !== 0) {
            throw new TemplateSyncStepError(
                plainLine`Could not clone ${plainName(`${repoOwner}/${repoName}`)} from GitHub.`, cloneResult.stderr,
            );
        }

        const repoDir = path.join(tempDir, 'repo');
        const backups = await backupPreservedFiles(repoDir, preserveFiles, deps.logger);

        deps.logger.debug(`[TemplateSync] Fetching template repo`);
        const templateUrl = `https://github.com/${templateOwner}/${templateRepo}.git`;
        await deps.git(repoDir, `git remote add template "${templateUrl}"`, TIMEOUTS.QUICK);
        // Another branch is fetched INTO template/main, the one ref the later steps name.
        const refspec = templateBranch === 'main' ? 'main' : `${templateBranch}:refs/remotes/template/main`;
        const fetchResult = await deps.git(repoDir, `git fetch template ${refspec}`, TIMEOUTS.LONG);
        if (fetchResult.code !== 0) {
            throw new TemplateSyncStepError(
                plainLine`Could not fetch the template ${plainName(`${templateOwner}/${templateRepo}`)} from GitHub.`,
                fetchResult.stderr,
            );
        }

        return await work({ tempDir, repoDir, backups, branch });
    } catch (error) {
        const gitOutput = error instanceof TemplateSyncStepError ? `: ${error.gitOutput.trim()}` : '';
        const label = strategy === 'merge' ? 'Merge' : 'Reset';
        deps.logger.error(
            // Which step failed, then git's words; a step error's message IS git's words, so it is
            // not passed again (PL-124 2d review).
            `[TemplateSync] ${label} failed${stepOf(error)}${gitOutput}`,
            error instanceof TemplateSyncStepError ? undefined : (error as Error),
        );
        return failure(strategy, describeStepFailure(error), plainOf(error));
    } finally {
        try {
            await fs.rm(tempDir, { recursive: true, force: true });
        } catch (cleanupError) {
            deps.logger.warn(`[TemplateSync] Failed to clean up temp directory: ${(cleanupError as Error).message}`);
        }
    }
}

/** Stage everything, commit when anything is staged, and push. */
export async function commitAndPush(
    deps: SyncDeps,
    repoDir: string,
    message: string,
    pushCommand: string,
): Promise<void> {
    const staged = await deps.git(repoDir, `git add -A`, TIMEOUTS.QUICK);
    if (staged.code !== 0) {
        throw new TemplateSyncStepError(plain("Could not stage the template's changes."), staged.stderr);
    }

    const statusResult = await deps.git(repoDir, `git status --porcelain`, TIMEOUTS.QUICK);
    if (statusResult.stdout.trim()) {
        const commit = `git commit -m "${message}"`;
        const commitResult = await deps.git(repoDir, commit, TIMEOUTS.QUICK);
        if (commitResult.code !== 0) {
            throw new TemplateSyncStepError(
                plain("Could not commit the template's changes."), commitResult.stderr,
            );
        }
    }

    deps.logger.debug(`[TemplateSync] Pushing to origin`);
    const pushResult = await deps.git(repoDir, pushCommand, TIMEOUTS.LONG);
    if (pushResult.code !== 0) {
        // GitHub refusing this account says who and what to do, not the general sentence (EDS-129).
        const refused = readPushRefusal(pushResult.stderr);
        const said = refused ? cannotWriteSaid(refused) : plain('Could not push the update to GitHub.');
        throw new TemplateSyncStepError(said, pushResult.stderr);
    }
}
