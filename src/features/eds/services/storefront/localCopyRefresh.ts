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
 * file when it refuses a fast-forward, and a patch is put back only on proof.
 *
 * @module features/eds/services/storefront/localCopyRefresh
 */

import * as childProcess from 'child_process';
import { promisify } from 'util';
import { injectTokenIntoUrl } from '../github/githubHelpers';
import { readShippedPatches } from '../patches/shippedPatchLedger';
import { putBackUndonePatches, type LivePatchRead, type UndonePatchFile } from './undonePatches';
import type { Logger } from '@/types/logger';

const execFile = promisify(childProcess.execFile);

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
 * `git pull --ff-only`. A diverged history (local commits of its own) cannot fast-forward;
 * that failure is not an answer here, and the push → rebase recovery handles it. A local change
 * the incoming commits would overwrite IS one: git refuses and names the files.
 */
async function fastForward(
    storefrontPath: string,
    githubToken: string | undefined,
): Promise<string[]> {
    try {
        await execFile('git', [
            '-C',
            storefrontPath,
            'pull',
            '--ff-only',
            ...(await remoteArgs(storefrontPath, githubToken)),
        ]);
        return [];
    } catch (err) {
        return filesInTheWay((err as { stderr?: string }).stderr ?? '');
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
