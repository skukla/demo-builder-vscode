/**
 * Bring a storefront's local copy up to GitHub before a sync commits (EDS-131).
 *
 * Two steps, in this order:
 *   1. Put back each Demo Builder code patch an `npm install` undid (`undonePatches.ts`). It
 *      comes first because a file holding the unpatched original would otherwise block the
 *      fast-forward whenever GitHub's newer commits touch it.
 *   2. Fast-forward to GitHub. The storefront's GitHub branch also takes commits the local copy
 *      never sees (config.json republish, fstab writes, asset vendoring and every update commit
 *      through the GitHub API or a throwaway clone), so without this the next push is refused.
 *
 * This module answers what it found and throws nothing of its own; `syncAndPublish` turns an
 * answer that needs a person into its refusal. Nothing here discards a change: git touches no
 * file when it refuses a fast-forward, a patch is put back only on proof, and a file in the way is
 * set aside only when its content is GitHub's own, and written back if the fast-forward then fails.
 *
 * That last rule, a local change "held" by GitHub (EDS-133), is defined here once and also used by
 * the updates refresh (`localStorefrontRefresh.ts`). It lives here because this module imports
 * nothing of VS Code: the push door also runs in the standalone push hook.
 *
 * @module features/eds/services/storefront/localCopyRefresh
 */

import * as childProcess from 'child_process';
import * as fsPromises from 'fs/promises';
import * as path from 'path';
import { promisify } from 'util';
import { injectTokenIntoUrl } from '../github/githubHelpers';
import { readShippedPatches } from '../patches/shippedPatchLedger';
import { putBackUndonePatches, type LivePatchRead, type UndonePatchFile } from './undonePatches';
import { DEFAULT_SHELL } from '@/core/shell/defaultShell';
import type { CommandResult } from '@/core/shell/types';
import { TIMEOUTS } from '@/core/utils/timeoutConfig';
import type { GitStep } from '@/features/updates/services/templateMergeBase';
import type { Logger } from '@/types/logger';

const execFile = promisify(childProcess.execFile);

/** One `git status --porcelain=v1 -z` entry: two status letters and a path. */
export interface LocalChange {
    status: string;
    file: string;
}

export function parseStatus(output: string): LocalChange[] {
    const entries = output.split('\0').filter(Boolean);
    const changes: LocalChange[] = [];
    for (let i = 0; i < entries.length; i++) {
        const status = entries[i].slice(0, 2);
        changes.push({ status, file: entries[i].slice(3) });
        // A rename or copy carries its old path as the next entry.
        if (status.startsWith('R') || status.startsWith('C')) i++;
    }
    return changes;
}

/** What one local change means for the fast-forward. */
export type ChangeVerdict = 'held' | 'harmless' | 'blocks';

/**
 * Whether a local change holds exactly what GitHub's copy of the file holds (`held`, compared by
 * git's own object id so a binary file compares as reliably as text), is a new file GitHub does
 * not have (`harmless`), or is a change GitHub does not have (`blocks`). Reads `FETCH_HEAD`, so
 * it answers only after a fetch.
 */
export async function verdictOf(git: GitStep, change: LocalChange): Promise<ChangeVerdict> {
    // Only a plain modification or an untracked file can be compared by content.
    if (change.status !== ' M' && change.status !== '??') return 'blocks';
    const remote = await git(`git rev-parse "FETCH_HEAD:${change.file}"`, TIMEOUTS.QUICK);
    if (remote.code !== 0) return change.status === '??' ? 'harmless' : 'blocks';
    const local = await git(`git hash-object -- "${change.file}"`, TIMEOUTS.QUICK);
    if (local.code !== 0) return 'blocks';
    return local.stdout.trim() === remote.stdout.trim() ? 'held' : 'blocks';
}

/** Drop a local change GitHub already holds, so the fast-forward can write the file. */
export async function drop(
    git: GitStep,
    storefrontPath: string,
    change: LocalChange,
): Promise<boolean> {
    if (change.status === '??') {
        await fsPromises.rm(path.join(storefrontPath, change.file), { force: true });
        return true;
    }
    return (await git(`git checkout -- "${change.file}"`, TIMEOUTS.QUICK)).code === 0;
}

/** A GitStep that runs in `cwd` through the default shell; a failing command answers its code. */
export function shellGitStep(cwd: string): GitStep {
    return (command, timeout) =>
        new Promise<CommandResult>((resolve) => {
            const started = Date.now();
            childProcess.exec(command, { cwd, timeout, shell: DEFAULT_SHELL }, (error, stdout, stderr) => {
                resolve({
                    code: exitCodeOf(error),
                    stdout: String(stdout),
                    stderr: String(stderr),
                    duration: Date.now() - started,
                });
            });
        });
}

/** 0 for success, git's own exit code for a failure, 1 when the process gave none (a timeout). */
function exitCodeOf(error: childProcess.ExecException | null): number {
    if (!error) return 0;
    return typeof error.code === 'number' ? error.code : 1;
}

/** What bringing the copy up to GitHub found. */
export interface LocalCopyRefresh {
    /** Files whose undone Demo Builder fix was put back. */
    putBack: UndonePatchFile[];
    /** Files that lost a fix and changed otherwise too: untouched, and the copy was not refreshed. */
    patchLost: string[];
    /** Changed files a fix may cover that could not be checked (a patch ledger was unreadable). */
    unchecked: string[];
    /** Files GitHub's newer commits change that are also changed locally (only under `'stop'`). */
    clashWith: string[];
}

/**
 * Trailing args that point a pull at origin: a token-injected URL plus `HEAD`
 * when we hold a token, nothing at all when git's ambient auth is doing the work.
 */
export async function remoteArgs(storefrontPath: string, githubToken?: string): Promise<string[]> {
    if (!githubToken) return [];
    const { stdout: remoteRaw } = await execFile('git', [
        '-C',
        storefrontPath,
        'remote',
        'get-url',
        'origin',
    ]);
    return [injectTokenIntoUrl(remoteRaw.trim(), githubToken), 'HEAD'];
}

/** The files git lists when it refuses a merge that would overwrite local changes. */
function filesInTheWay(stderr: string): string[] {
    const start = stderr.search(/would be overwritten by merge:/);
    if (start < 0) return [];
    const lines = stderr.slice(start).split('\n').slice(1);
    const end = lines.findIndex((line) => !/^\s/.test(line) || line.trim() === '');
    return (end < 0 ? lines : lines.slice(0, end)).map((line) => line.trim()).filter(Boolean);
}

/**
 * The files in the way as local changes, when EVERY one holds exactly GitHub's incoming copy
 * (the extension writes config.json both into the copy and through the API, EDS-133); undefined
 * when any one is a person's change, so all of them stay where they are.
 */
async function heldChanges(storefrontPath: string, files: string[]): Promise<LocalChange[] | undefined> {
    const git = shellGitStep(storefrontPath);
    const paths = files.map((file) => `"${file}"`).join(' ');
    const status = await git(`git status --porcelain=v1 -z --untracked-files=all -- ${paths}`, TIMEOUTS.QUICK);
    if (status.code !== 0) return undefined;
    const changes = parseStatus(status.stdout);
    if (changes.length !== files.length) return undefined;
    for (const change of changes) {
        if ((await verdictOf(git, change)) !== 'held') return undefined;
    }
    return changes;
}

/**
 * Set the held changes aside and pull once more. Their bytes are kept, and written back when a
 * change cannot be dropped or the second pull fails for any reason, so the copy is never left
 * missing a file.
 */
async function dropAndPull(
    storefrontPath: string,
    githubToken: string | undefined,
    held: LocalChange[],
): Promise<string[]> {
    const git = shellGitStep(storefrontPath);
    const where = (change: LocalChange): string => path.join(storefrontPath, change.file);
    const saved = await Promise.all(held.map((change) => fsPromises.readFile(where(change))));
    const restore = (): Promise<void[]> =>
        Promise.all(held.map((change, i) => fsPromises.writeFile(where(change), saved[i])));
    for (const change of held) {
        if (!(await drop(git, storefrontPath, change))) {
            await restore();
            return held.map((c) => c.file);
        }
    }
    const second = await pullFastForward(storefrontPath, githubToken);
    if (!second.ok) await restore();
    return second.inTheWay;
}

/**
 * `git pull --ff-only`. A diverged history (local commits of its own) cannot fast-forward;
 * that failure is not an answer here, and the push → rebase recovery handles it. A local change
 * the incoming commits would overwrite IS one: git refuses and names the files, unless each holds
 * GitHub's own copy, which is set aside and the pull run once more.
 */
async function fastForward(
    storefrontPath: string,
    githubToken: string | undefined,
): Promise<string[]> {
    const { inTheWay } = await pullFastForward(storefrontPath, githubToken);
    if (inTheWay.length === 0) return [];
    const held = await heldChanges(storefrontPath, inTheWay);
    return held ? dropAndPull(storefrontPath, githubToken, held) : inTheWay;
}

/** One `git pull --ff-only`: whether it went through, and the files git refused over. */
async function pullFastForward(
    storefrontPath: string,
    githubToken: string | undefined,
): Promise<{ ok: boolean; inTheWay: string[] }> {
    try {
        await execFile('git', [
            '-C',
            storefrontPath,
            'pull',
            '--ff-only',
            ...(await remoteArgs(storefrontPath, githubToken)),
        ]);
        return { ok: true, inTheWay: [] };
    } catch (err) {
        return { ok: false, inTheWay: filesInTheWay((err as { stderr?: string }).stderr ?? '') };
    }
}

const SILENT: Logger = {
    trace: () => undefined,
    debug: () => undefined,
    info: () => undefined,
    warn: () => undefined,
    error: () => undefined,
};

/** The live patches of every shipped ledger, and whether every ledger was read. */
async function readLivePatchesDefault(): Promise<LivePatchRead> {
    const { live, complete } = await readShippedPatches(SILENT);
    return { live, complete };
}

/**
 * Put back undone fixes, then fast-forward to GitHub.
 *
 * @param storefrontPath - the storefront's local copy
 * @param options.githubToken - for the pull; ambient git auth without it
 * @param options.clash - `'stop'` reports files in the way; `'push-and-resolve'` leaves them to
 *   the push, whose rejection the dashboard resolves in the merge editor
 * @param options.readLivePatches - the patch ledger; every shipped ledger by default
 */
export async function bringCopyUpToGitHub(
    storefrontPath: string,
    options: {
        githubToken?: string;
        clash: 'stop' | 'push-and-resolve';
        readLivePatches?: () => Promise<LivePatchRead>;
    },
): Promise<LocalCopyRefresh> {
    const sorted = await putBackUndonePatches(
        storefrontPath,
        options.readLivePatches ?? readLivePatchesDefault,
    );
    const patchLost = sorted.needAnswer.map((file) => file.path);
    const { unchecked } = sorted;
    if (patchLost.length > 0 || unchecked.length > 0) {
        return { putBack: sorted.putBack, patchLost, unchecked, clashWith: [] };
    }
    const inTheWay = await fastForward(storefrontPath, options.githubToken);
    return {
        putBack: sorted.putBack,
        patchLost: [],
        unchecked: [],
        clashWith: options.clash === 'stop' ? inTheWay : [],
    };
}
