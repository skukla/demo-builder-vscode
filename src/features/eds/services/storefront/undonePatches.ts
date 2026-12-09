/**
 * Local files that lost a Demo Builder code patch, found before a push sends them to GitHub
 * (EDS-131).
 *
 * The storefront's `postinstall` copies Adobe's dropin files over the local copy, so an
 * `npm install` there puts back the unpatched original of a file a Demo Builder patch rewrites
 * (seen: `scripts/__dropins__/tools/lib/aem/assets.js`). `git add -A` would then push the
 * original and take the fix off the live site.
 *
 * Owner decision, 2026-12-09: when the file is EXACTLY that original, put the patch back
 * without asking: nobody wrote that change. The proof is mechanical: applying the patch to the
 * local file gives back the committed file, character for character. A file that lost its
 * patch and changed in any other way is not touched: the push stops and someone is asked.
 *
 * @module features/eds/services/storefront/undonePatches
 */

import * as childProcess from 'child_process';
import * as fsPromises from 'fs/promises';
import * as path from 'path';
import { promisify } from 'util';
import { isAlreadyApplied, type CodePatch } from '../patches/codePatchRegistry';
import { checkPatchTarget } from '../patches/patchTargetPolicy';

const execFile = promisify(childProcess.execFile);

/** One changed file: its text in the local copy, and its committed text. */
export interface ChangedFile {
    /** Repo-relative path, as git names it. */
    path: string;
    local: string;
    head: string;
}

/** A file that lost one or more Demo Builder patches, and which ones. */
export interface UndonePatchFile {
    path: string;
    patchIds: string[];
}

/** The two answers: put back without asking, or stop and ask. */
export interface SortedUndonePatches {
    putBack: UndonePatchFile[];
    needAnswer: UndonePatchFile[];
}

/** The patch ledgers as read: their live patches, and whether every ledger was read. */
export interface LivePatchRead {
    live: readonly CodePatch[];
    complete: boolean;
}

/** What the check before a push found. */
export interface UndonePatchCheck extends SortedUndonePatches {
    /**
     * Changed files a patch may target that could not be checked, because a patch ledger could
     * not be read. Nothing is put back when this is non-empty.
     */
    unchecked: string[];
}

/** The patches whose fix is in the committed file and missing from the local one. */
function lostPatches(file: ChangedFile, live: readonly CodePatch[]): CodePatch[] {
    return live.filter(
        (patch) =>
            patch.target === file.path &&
            isAlreadyApplied(file.head, patch) &&
            !isAlreadyApplied(file.local, patch),
    );
}

/** The local text with each lost patch applied once, as the patch engine applies it. */
function withPatchesApplied(local: string, patches: readonly CodePatch[]): string {
    return patches.reduce(
        (text, patch) =>
            text.includes(patch.precondition)
                ? text.replace(patch.precondition, patch.replacement)
                : text,
        local,
    );
}

/**
 * Sort changed files into those that are exactly a patch undone and those that lost a patch
 * along with some other change. A file that lost no patch is in neither list.
 *
 * @param files - the changed files, local and committed text
 * @param live - the code patches Demo Builder applies today
 */
export function sortUndonePatches(
    files: readonly ChangedFile[],
    live: readonly CodePatch[],
): SortedUndonePatches {
    const sorted: SortedUndonePatches = { putBack: [], needAnswer: [] };
    for (const file of files) {
        const lost = lostPatches(file, live);
        if (lost.length === 0) continue;
        const entry = { path: file.path, patchIds: lost.map((patch) => patch.id) };
        if (withPatchesApplied(file.local, lost) === file.head) sorted.putBack.push(entry);
        else sorted.needAnswer.push(entry);
    }
    return sorted;
}

/** Tracked files whose local text differs from the last commit. */
async function changedTrackedFiles(storefrontPath: string): Promise<string[]> {
    const { stdout } = await execFile('git', ['-C', storefrontPath, 'diff', '--name-only', 'HEAD']);
    return stdout
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean);
}

/** A changed file's two texts, or undefined when either cannot be read (deleted locally). */
async function readChangedFile(
    storefrontPath: string,
    file: string,
): Promise<ChangedFile | undefined> {
    try {
        const local = await fsPromises.readFile(path.join(storefrontPath, file), 'utf8');
        const { stdout: head } = await execFile(
            'git',
            ['-C', storefrontPath, 'show', `HEAD:${file}`],
            {
                maxBuffer: 32 * 1024 * 1024,
            },
        );
        return { path: file, local, head };
    } catch {
        return undefined;
    }
}

/**
 * Find the local files that lost a Demo Builder patch, put back the ones that are exactly the
 * unpatched original, and answer the rest without touching them.
 *
 * Putting back is `git checkout HEAD -- <file>`: the proof says the committed text IS the local
 * text with the patch applied, so nothing anyone wrote is lost.
 *
 * A ledger that cannot be read leaves the changed files it might cover UNCHECKED, and nothing is
 * put back: pushing such a file could take a fix off the live site, so the caller stops.
 *
 * @param storefrontPath - the storefront's local copy
 * @param readLive - the code patches Demo Builder applies today. Read only when a changed file
 *   is one a patch may target (`checkPatchTarget`: JavaScript under blocks/ or scripts/, a
 *   stylesheet under blocks/), so an edit to anything else costs no fetch.
 */
export async function putBackUndonePatches(
    storefrontPath: string,
    readLive: () => Promise<LivePatchRead>,
): Promise<UndonePatchCheck> {
    const changed = (await changedTrackedFiles(storefrontPath)).filter(
        (file) => checkPatchTarget(file).allowed,
    );
    if (changed.length === 0) return { putBack: [], needAnswer: [], unchecked: [] };
    const read = await readLive().catch((): LivePatchRead => ({ live: [], complete: false }));
    if (!read.complete) return { putBack: [], needAnswer: [], unchecked: changed };
    const live = read.live;
    const targets = new Set(live.map((patch) => patch.target));
    const candidates = changed.filter((file) => targets.has(file));
    const files: ChangedFile[] = [];
    for (const file of candidates) {
        const read = await readChangedFile(storefrontPath, file);
        if (read) files.push(read);
    }
    const sorted = sortUndonePatches(files, live);
    for (const file of sorted.putBack) {
        await execFile('git', ['-C', storefrontPath, 'checkout', 'HEAD', '--', file.path]);
    }
    return { ...sorted, unchecked: [] };
}

/**
 * The sentence every push surface says when it put a fix back: the dashboard button, the
 * agent's `sync_storefront`, and the hook that pushes an agent's edit. Undefined when nothing
 * was put back.
 *
 * @param putBack - the files whose fix was put back
 * @param pushed - whether the sync then pushed; when it did not, the sentence does not say
 *   "before pushing"
 */
export function describePatchesPutBack(
    putBack: readonly UndonePatchFile[] | undefined,
    pushed: boolean,
): string | undefined {
    if (!putBack || putBack.length === 0) return undefined;
    const files = putBack.map((file) => file.path).join(', ');
    const when = pushed ? ' before pushing' : '';
    return (
        `Demo Builder put its fix back in ${files}${when}: the local copy had Adobe's ` +
        'original file again, which an npm install does. Nothing anyone wrote was changed.'
    );
}
