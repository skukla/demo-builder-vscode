/**
 * Storefront Sync Service (vscode-free).
 *
 * Orchestrates the storefront sync flow shared between the standalone MCP
 * server process (`src/mcp-server.ts`'s `sync_storefront` tool) and the
 * extension dashboard tile (`SyncStorefrontCommand`, shipped in B8). Lives in
 * `src/features/eds/services/` and MUST NOT import `vscode` — the MCP server
 * imports this module at process start.
 *
 * Flow:
 *   0. Bring the copy up to GitHub (EDS-131, `localCopyRefresh.ts`): put back any Demo
 *      Builder code patch an `npm install` undid, then fast-forward. A file that lost a
 *      patch AND changed otherwise, or a local change GitHub's new commits would
 *      overwrite, stops the sync before anything is committed: nothing is discarded.
 *   1. git add -A
 *   2. git commit -m <message>  (skipped cleanly when nothing to commit)
 *   3. git push  (with token-injected remote URL if `githubToken` is provided;
 *      falls back to ambient git auth otherwise)
 *   4. helixApiClient.previewAndPublishPage  (only when both Helix tokens AND
 *      `githubRepo` are provided)
 *
 * Conflict resolution is NOT handled here. On `git push` rejection the service
 * throws `PushRejectedError`, tagged with the `reason` that separates a remote
 * that moved from a ruleset that refused; callers decide whether to surface the
 * merge-editor flow (the extension wrapper in B8) or rebase-and-retry
 * unattended (the MCP wrapper, via the exported `rebaseOntoRemote`).
 */

import * as childProcess from 'child_process';
import { promisify } from 'util';
import { injectTokenIntoUrl } from '../github/githubHelpers';
import { isRulesetRejection } from '../github/githubWriteRejection';
import { previewAndPublishPage } from '../helix/helixApiClient';
import { hasKeptClash, KEPT_CLASH_REFUSAL } from './keptClashMark';
import { bringCopyUpToGitHub, remoteArgs } from './localCopyRefresh';
import { SECRET_FILES_PATHSPEC_EXCLUDE } from './neverShippedFiles';
import type { LivePatchRead, UndonePatchFile } from './undonePatches';
import { OPERATION_STAGES } from '@/core/utils/operationStages';
import { plain, PlainError, plainLine, plainName, type PlainText } from '@/core/utils/plainText';

const execFile = promisify(childProcess.execFile);

/**
 * Why the remote refused the push. The two causes look alike in stderr — both
 * contain "rejected" — and have opposite remedies: one is cleared by rebasing
 * onto the new remote head, the other cannot be cleared by rebasing at all.
 * Callers that retry MUST check this rather than the message text.
 */
export type PushRejectionReason = 'non-fast-forward' | 'ruleset';

export class PushRejectedError extends PlainError {
    /** Fixes this sync put back before the refused push, for a caller that retries (EDS-131). */
    patchesPutBack?: UndonePatchFile[];

    constructor(
        said: PlainText,
        readonly reason: PushRejectionReason,
        readonly stderr?: string,
    ) {
        super(said);
        this.name = 'PushRejectedError';
    }
}

/** A git step that failed: our sentence, git's own text as the raw message (PL-124 slice 2b). */
export class GitOperationError extends PlainError {
    constructor(
        said: PlainText,
        readonly operation: string,
        readonly stderr?: string,
        raw?: string,
    ) {
        super(said, raw);
        this.name = 'GitOperationError';
    }
}

export interface SyncAndPublishInput {
    /** Absolute path to the storefront git working tree. */
    storefrontPath: string;
    /** Commit message. Newlines/CR are stripped to a single space. */
    commitMessage: string;
    /** GitHub coordinates for the Helix preview/publish call. Optional. */
    githubRepo?: { owner: string; site: string; branch?: string };
    /** GitHub token used to authenticate `git push`. Optional — falls back to ambient git auth. */
    githubToken?: string;
    /** DA.live IMS token used for the Helix Admin call. Required for Helix step. */
    daLiveToken?: string;
    /** Skip the Helix preview/publish chain even if all tokens are present. */
    skipHelix?: boolean;
    /**
     * Skip the stage + commit steps. Useful for the rebase-recovery path: the
     * extension wrapper has already resolved conflicts and run
     * `git rebase --continue`, so a fresh `git add -A` would mis-stage things
     * and `git commit` would create an empty commit on top of the rebased
     * head. With this flag, the service starts directly at `push`.
     */
    skipCommit?: boolean;
    /**
     * Named as each step after the save begins: the push, then the code publish.
     * Without it a caller narrating progress kept showing "Saving your changes"
     * over both (progress vocabulary slice 2, owner 2026-10-16).
     */
    onStep?: (step: string) => void;
    /**
     * What to do when GitHub's new commits change a file that is also changed locally.
     * `'stop'` (the default) refuses before committing and names the files: an agent's push
     * must not decide between two people's changes. `'push-and-resolve'` leaves the clash to
     * the push, for the dashboard button, which opens the merge editor on the rejection.
     */
    refreshClash?: 'stop' | 'push-and-resolve';
    /** The patch ledgers; every shipped one by default (`readShippedPatches`). */
    readLivePatches?: () => Promise<LivePatchRead>;
}

export interface SyncAndPublishResult {
    committed: boolean;
    pushed: boolean;
    helixPublished: boolean;
    /**
     * Short sha of the commit this sync pushed, when it pushed one.
     *
     * The one per-call fact that answers "did my work survive?". Publishing
     * reaches the CDN on a delay, so an agent that checks the rendered site
     * right after a sync sees the OLD page and has nothing to weigh that
     * against. Naming the commit gives it something git can confirm. Read
     * best-effort: a failed `rev-parse` leaves this undefined rather than
     * failing a sync that already succeeded.
     */
    commitSha?: string;
    /** Files whose fix an `npm install` undid, put back before the push (EDS-131). */
    patchesPutBack?: UndonePatchFile[];
    /** One-line summary safe to log or surface to a user. */
    summary: string;
}

/** A sync input that carries everything the Helix preview/publish step needs. */
type HelixPublishableInput = SyncAndPublishInput & {
    githubRepo: NonNullable<SyncAndPublishInput['githubRepo']>;
    githubToken: string;
    daLiveToken: string;
};

/** True when the input has a repo, both tokens, and Helix isn't being skipped. */
function isHelixPublishableInput(input: SyncAndPublishInput): input is HelixPublishableInput {
    return Boolean(input.githubRepo && !input.skipHelix && input.githubToken && input.daLiveToken);
}

/**
 * Commit, push, and (optionally) publish a storefront in one operation.
 *
 * @throws `PushRejectedError` when `git push` returns a non-fast-forward
 *   rejection (caller should `git pull --rebase` and retry).
 * @throws `GitOperationError` for any other git failure.
 * @throws `HelixApiError` for any Helix admin failure (re-thrown from the client).
 */
export async function syncAndPublish(input: SyncAndPublishInput): Promise<SyncAndPublishResult> {
    const safeMessage = input.commitMessage.replace(/[\n\r]/g, ' ').trim() || 'AI: sync files';
    const result: SyncAndPublishResult = {
        committed: false,
        pushed: false,
        helixPublished: false,
        summary: '',
    };

    // A kept clash means the copy holds a half-applied update; syncing would push it (EDS-57).
    if (await hasKeptClash(input.storefrontPath)) {
        throw new GitOperationError(KEPT_CLASH_REFUSAL, 'kept-clash');
    }

    if (!input.skipCommit) {
        result.patchesPutBack = await refreshOrStop(input);
        await stageAll(input.storefrontPath);

        const commitOutcome = await commit(input.storefrontPath, safeMessage);
        result.committed = commitOutcome === 'committed';

        // Skip push and Helix when there is nothing to commit. Edge case:
        // unpushed local commits without working-tree changes are not pushed
        // by this path — users with unpushed commits should `git push` directly.
        if (!result.committed) {
            result.summary = buildSummary(result);
            return result;
        }
    }

    input.onStep?.(OPERATION_STAGES.pushingToGitHub.label);
    try {
        await push(input.storefrontPath, input.githubToken);
    } catch (err) {
        if (err instanceof PushRejectedError) err.patchesPutBack = result.patchesPutBack;
        throw err;
    }
    result.pushed = true;
    result.commitSha = await readHeadSha(input.storefrontPath);

    if (isHelixPublishableInput(input)) {
        input.onStep?.(OPERATION_STAGES.publishingCode.label);
        await previewAndPublishPage(
            input.githubRepo.owner,
            input.githubRepo.site,
            '/',
            input.githubRepo.branch ?? 'main',
            { githubToken: input.githubToken, daLiveToken: input.daLiveToken },
        );
        result.helixPublished = true;
    }

    result.summary = buildSummary(result);
    return result;
}

// ─── git helpers ────────────────────────────────────────────────────────────

/**
 * Bring the copy up to GitHub before committing (`localCopyRefresh.ts`), and refuse when what
 * it found needs a person's answer: choosing between two versions of a file is not a sync's
 * call (EDS-131). Answers the files whose undone fix was put back.
 */
async function refreshOrStop(input: SyncAndPublishInput): Promise<UndonePatchFile[]> {
    const found = await bringCopyUpToGitHub(input.storefrontPath, {
        githubToken: input.githubToken,
        clash: input.refreshClash ?? 'stop',
        readLivePatches: input.readLivePatches,
    });
    if (found.unchecked.length > 0) {
        throw new GitOperationError(
            plainLine`Nothing was pushed: Demo Builder could not read its list of storefront fixes, so it cannot tell whether ${plainName(found.unchecked.join(', '))} still has them. Pushing without checking could take a fix off the live site. Nothing was changed. Sync again once GitHub can be reached.`,
            'patch-check-failed',
        );
    }
    if (found.patchLost.length > 0) {
        throw new GitOperationError(
            plainLine`Nothing was pushed: ${plainName(found.patchLost.join(', '))} in the local copy is missing a Demo Builder fix and has other changes too. Pushing it would take the fix off the live site. Nothing anyone wrote was changed or discarded. To go on, either add the fix back into the file or undo the file's local changes, then sync again.`,
            'patch-lost',
        );
    }
    if (found.clashWith.length > 0) {
        throw new GitOperationError(
            plainLine`Nothing was pushed: GitHub has newer changes to ${plainName(found.clashWith.join(', '))}, and the local copy changed the same files. Nothing was discarded. To choose which version to keep, run Sync Storefront from the Demo Builder dashboard, which opens the merge editor.`,
            'refresh-conflict',
        );
    }
    return found.putBack;
}

/** Result of `rebaseOntoRemote`. */
export type RebaseOutcome = 'clean' | 'aborted';

/**
 * Replay the local commits on top of the remote's new ones so the next push
 * fast-forwards. Use ONLY for a `non-fast-forward` rejection — a ruleset
 * rejection survives any rebase, and replaying it just costs another round trip.
 *
 * On ANY failure (conflict, dirty tree, anything) this runs `git rebase
 * --abort` and reports `'aborted'`. That matters more than the retry does:
 * these commands run inside someone else's checkout, and leaving it
 * half-rebased is a worse state than the rejected push we started from. The
 * abort is itself best-effort — when no rebase is in progress it fails, and
 * that failure means there is nothing to undo.
 */
export async function rebaseOntoRemote(
    storefrontPath: string,
    githubToken?: string,
): Promise<RebaseOutcome> {
    try {
        await execFile('git', [
            '-C',
            storefrontPath,
            'pull',
            '--rebase',
            ...(await remoteArgs(storefrontPath, githubToken)),
        ]);
        return 'clean';
    } catch {
        try {
            await execFile('git', ['-C', storefrontPath, 'rebase', '--abort']);
        } catch {
            // No rebase in progress (e.g. the pull refused before starting one).
        }
        return 'aborted';
    }
}

/** Stage every change except a `.env*` file at any depth: a secret never reaches GitHub. */
async function stageAll(storefrontPath: string): Promise<void> {
    try {
        await execFile('git', [
            '-C',
            storefrontPath,
            'add',
            '-A',
            '--',
            '.',
            SECRET_FILES_PATHSPEC_EXCLUDE,
        ]);
    } catch (err) {
        throw wrapGitError(err, 'add');
    }
}

type CommitOutcome = 'committed' | 'nothing-to-commit';

async function commit(storefrontPath: string, message: string): Promise<CommitOutcome> {
    try {
        await execFile('git', ['-C', storefrontPath, 'commit', '-m', message]);
        return 'committed';
    } catch (err) {
        const stderr = (err as NodeJS.ErrnoException & { stderr?: string }).stderr ?? '';
        const stdout = (err as NodeJS.ErrnoException & { stdout?: string }).stdout ?? '';
        if (/nothing to commit/i.test(stderr) || /nothing to commit/i.test(stdout)) {
            return 'nothing-to-commit';
        }
        throw wrapGitError(err, 'commit');
    }
}

async function push(storefrontPath: string, githubToken?: string): Promise<void> {
    try {
        if (githubToken) {
            const { stdout: remoteRaw } = await execFile('git', [
                '-C',
                storefrontPath,
                'remote',
                'get-url',
                'origin',
            ]);
            const tokenizedUrl = injectTokenIntoUrl(remoteRaw.trim(), githubToken);
            await execFile('git', ['-C', storefrontPath, 'push', tokenizedUrl, 'HEAD']);
        } else {
            await execFile('git', ['-C', storefrontPath, 'push']);
        }
    } catch (err) {
        const stderr = (err as NodeJS.ErrnoException & { stderr?: string }).stderr ?? '';
        // Checked BEFORE non-fast-forward: GitHub prints `! [remote rejected] main ->
        // main (push declined due to repository rule violations)`, which contains
        // "rejected" and so used to be reported as "pull and rebase, then retry" —
        // a remedy that cannot clear a ruleset rejection, so the user loops.
        if (isRulesetRejection(stderr)) {
            throw new PushRejectedError(
                plain(
                    "git push blocked: the repository's rules rejected it (for example push protection finding a secret). Rebasing will not clear this — the content itself has to change.",
                ),
                'ruleset',
                stderr,
            );
        }
        if (/non-fast-forward|rejected/i.test(stderr)) {
            throw new PushRejectedError(
                plain('git push rejected: remote has new commits. Pull and rebase, then retry.'),
                'non-fast-forward',
                stderr,
            );
        }
        throw wrapGitError(err, 'push');
    }
}

/**
 * Short sha of HEAD, or undefined when it cannot be read.
 *
 * Deliberately swallows: this runs AFTER a successful push, so a failure here
 * means we cannot name the commit, not that the commit is missing.
 */
async function readHeadSha(storefrontPath: string): Promise<string | undefined> {
    try {
        const { stdout } = await execFile('git', [
            '-C',
            storefrontPath,
            'rev-parse',
            '--short',
            'HEAD',
        ]);
        return stdout.trim() || undefined;
    } catch {
        return undefined;
    }
}

function wrapGitError(err: unknown, operation: string): GitOperationError {
    const stderr = (err as NodeJS.ErrnoException & { stderr?: string }).stderr;
    const baseMessage = err instanceof Error ? err.message : String(err);
    // Git's own words go to the raw message; the sentence says which step stopped.
    return new GitOperationError(
        plain("Git couldn't finish updating the storefront's code."),
        operation,
        stderr,
        `git ${operation} failed: ${baseMessage}`,
    );
}

function buildSummary(result: SyncAndPublishResult): string {
    const parts: string[] = [];
    parts.push(result.committed ? 'committed' : 'no changes to commit');
    parts.push(result.pushed ? 'pushed' : 'push skipped');
    if (result.helixPublished) parts.push('Helix preview+publish');
    return parts.join('; ');
}
