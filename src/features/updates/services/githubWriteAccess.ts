/**
 * Can the GitHub sign-in write to the storefront, and what the SC reads when it cannot
 * (EDS-129).
 *
 * A template update used to clone, back up, fetch and patch, and only learn at the push
 * that GitHub refused this account, saying "Could not push the update to GitHub." An SC
 * signed in with one account whose storefronts belonged to another had no way to tell
 * that from a network failure. Now the update asks GitHub first (`checkRepositoryAccess`,
 * the repository read's own access check) and stops before any clone; and a push that is
 * still refused is read from git's own answer. Both say the same plain words.
 *
 * @module features/updates/services/githubWriteAccess
 */

import { plainLine, plainName, type PlainText } from '@/core/utils/plainText';
import type { RepositoryAccess } from '@/features/eds/services/github/githubRepoOperations';
import type { GitHubTokenService } from '@/features/eds/services/github/githubTokenService';
import type { GitHubAccess } from '@/features/updates/services/templateSyncTypes';
import type { Logger } from '@/types/logger';

/** Who GitHub refused, and where. */
export interface WriteRefusal {
    /** The GitHub login Demo Builder is signed in with, when it could be read. */
    account?: string;
    /** `owner/repo`. */
    repo: string;
}

/**
 * The refusal in plain words: the signed-in account, the repository, and the two ways
 * out. "Nothing was changed" holds on both paths: the check runs before the clone, and a
 * refused push leaves GitHub as it was.
 */
export function cannotWriteSaid({ account, repo }: WriteRefusal): PlainText {
    const where = plainName(repo);
    if (account) {
        const who = plainName(account);
        return plainLine`GitHub is signed in as ${who}, which cannot write to ${where}. Sign in to GitHub in VS Code as an account that can write to it, or give ${who} write access to ${where} on github.com. Nothing was changed.`;
    }
    return plainLine`The GitHub account Demo Builder is signed in with cannot write to ${where}. Sign in to GitHub in VS Code as an account that can write to it, or give that account write access on github.com. Nothing was changed.`;
}

/**
 * The same refusal as one clause, for a line that already says what stopped: finishing an
 * update fixed with AI reads "the template update was not finished: <this>." git names both.
 */
export function pushRefusedReason({ account, repo }: Required<WriteRefusal>): PlainText {
    const who = plainName(account);
    return plainLine`GitHub refused the push because ${who} cannot write to ${plainName(repo)}; sign in to GitHub in VS Code as an account that can, or give ${who} write access on github.com`;
}

/** git's refusal: `remote: Permission to owner/repo.git denied to login.` */
const PERMISSION_DENIED = /Permission to ([\w.-]+\/[\w.-]+?)(?:\.git)? denied to ([\w-]+)/;

/**
 * Who git says GitHub refused, read from a failed push's output; undefined when the push
 * failed for any other reason. A bare 403 is one of those: an organization's single sign-on
 * answers 403 too, for an account that can write, so it keeps the general sentence.
 */
export function readPushRefusal(gitOutput: string): Required<WriteRefusal> | undefined {
    const named = PERMISSION_DENIED.exec(gitOutput);
    return named ? { repo: named[1], account: named[2] } : undefined;
}

/** What the check reads: whether this sign-in can push, and who it is. */
export interface WriteAccessReader {
    tokenService: Pick<GitHubTokenService, 'validateToken'>;
    repoOperations: GitHubAccess['repoOperations'];
}

/** The signed-in login, read without signing anyone out; undefined when it cannot be read. */
async function signedInAs(github: WriteAccessReader): Promise<string | undefined> {
    try {
        const validation = await github.tokenService.validateToken({ clearInvalid: false });
        return validation.user?.login;
    } catch {
        return undefined;
    }
}

/**
 * The refusal to show before an update clones anything, or undefined to go on. Only a
 * clear answer stops it: GitHub said this sign-in cannot push, or an organization's own rule
 * refused it, such as single sign-on (its own explanation, which says what to do). Anything
 * else lets the update go on and its own step decides: a repository not found (gone, or
 * brand new and not yet visible) fails at the clone, and a 403 on the question or no permissions shown
 * (a rate limit, a token that is not a person's) leaves it to the push.
 */
export async function writeAccessRefusal(
    github: WriteAccessReader,
    owner: string,
    repo: string,
    logger: Pick<Logger, 'warn'>,
): Promise<PlainText | undefined> {
    let access: RepositoryAccess;
    try {
        access = await github.repoOperations.checkRepositoryAccess(owner, repo);
    } catch (error) {
        logger.warn(
            `[TemplateSync] Could not check write access to ${owner}/${repo}: ${(error as Error).message}`,
        );
        return undefined;
    }
    if (access.hasAccess) return undefined;
    if (access.denial === 'org-refusal') return access.error;
    if (access.denial !== 'no-write') return undefined;
    return cannotWriteSaid({ account: await signedInAs(github), repo: `${owner}/${repo}` });
}
