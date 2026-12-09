/**
 * Bring a project's local storefront copy up to GitHub after an update pushed (EDS-57 step 1).
 *
 * Every EDS project has a git clone of its storefront at the eds-storefront instance's
 * `path`, and the generated AGENTS.md tells agents to edit there. Updates commit through
 * a throwaway clone or GitHub's API and never touch it, so it falls behind: Tailspin's
 * was 11 commits behind on 2026-10-20. An agent then edits an old copy, and EDS-57's
 * clash fix would start from one.
 *
 * The rule is that nothing local is ever lost. A local change whose content already
 * equals GitHub's copy is dropped, because GitHub holds it: the extension writes
 * `config.json` both locally and through the API, which is what Tailspin's uncommitted
 * change was (measured: byte-for-byte GitHub's). Any other local change, or a local
 * commit GitHub does not have, leaves the copy exactly as it is, with the reason. A new file
 * GitHub does not have blocks nothing: the fast-forward cannot touch it, so it simply stays.
 *
 * The update itself has landed on GitHub, so a copy left as it is is a quiet note under the
 * update, not a warning (owner, EDS-130). Its changed files can be replaced with GitHub's
 * version (`replaceLocalChanges`), only after the SC, or the agent's confirmed call, said yes.
 *
 * The fetch names the URL rather than `origin`, so the token is never written into the
 * clone's git config. Nothing here pushes.
 *
 * @module features/updates/services/localStorefrontRefresh
 */

import * as fsPromises from 'fs/promises';
import * as path from 'path';
import { COMPONENT_IDS } from '@/core/constants';
import { DEFAULT_SHELL } from '@/core/shell/defaultShell';
import { OPERATION_STAGES as S } from '@/core/utils/operationStages';
import { plain, plainLine, plainName, type PlainText } from '@/core/utils/plainText';
import { getProjectDisplayName } from '@/core/utils/projectDisplayName';
import { TIMEOUTS } from '@/core/utils/timeoutConfig';
import { getGitHubServices } from '@/features/eds/handlers/edsServiceCache';
import { injectTokenIntoUrl } from '@/features/eds/services/github/githubHelpers';
import { localCopyNote, localCopyOutcomeOf, type LocalCopyOutcome } from '@/features/updates/services/localCopyNote';
import type { GitStep } from '@/features/updates/services/templateMergeBase';
import type { UpdateContext } from '@/features/updates/services/updateCore';
import type { Project } from '@/types/base';

export type LocalRefreshOutcome =
    | { kind: 'refreshed'; from: string; to: string }
    | { kind: 'current' }
    /**
     * `reason` names the file, for the log and the agent; `plain` names none, for the SC's row (owner,
     * 2026-10-24). `files`: the changed files GitHub's version would replace, when that is why.
     */
    | { kind: 'left'; reason: string; plain: PlainText; files?: string[] };

export interface LocalRefreshRequest {
    /** The local copy's folder. */
    storefrontPath: string;
    /** The storefront repository's fetch URL (token injected by the caller). */
    remoteUrl: string;
    /** The branch the storefront deploys from. */
    branch: string;
}

const left = (said: PlainText, reason: string = said): LocalRefreshOutcome => ({ kind: 'left', reason, plain: said });

/** One `git status --porcelain=v1 -z` entry: two status letters and a path. */
interface LocalChange {
    status: string;
    file: string;
}

function parseStatus(output: string): LocalChange[] {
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
type ChangeVerdict = 'held' | 'harmless' | 'blocks';

/**
 * Whether a local change holds exactly what GitHub's copy of the file holds (`held`, compared by
 * git's own object id so a binary file compares as reliably as text), is a new file GitHub does
 * not have (`harmless`), or is a change GitHub does not have (`blocks`).
 */
async function verdictOf(git: GitStep, change: LocalChange): Promise<ChangeVerdict> {
    // Only a plain modification or an untracked file can be compared by content.
    if (change.status !== ' M' && change.status !== '??') return 'blocks';
    const remote = await git(`git rev-parse "FETCH_HEAD:${change.file}"`, TIMEOUTS.QUICK);
    if (remote.code !== 0) return change.status === '??' ? 'harmless' : 'blocks';
    const local = await git(`git hash-object -- "${change.file}"`, TIMEOUTS.QUICK);
    if (local.code !== 0) return 'blocks';
    return local.stdout.trim() === remote.stdout.trim() ? 'held' : 'blocks';
}

/** Drop a local change GitHub already holds, so the fast-forward can write the file. */
async function drop(git: GitStep, storefrontPath: string, change: LocalChange): Promise<boolean> {
    if (change.status === '??') {
        await fsPromises.rm(path.join(storefrontPath, change.file), { force: true });
        return true;
    }
    return (await git(`git checkout -- "${change.file}"`, TIMEOUTS.QUICK)).code === 0;
}

/** The changes GitHub already holds, to drop; or why the copy is left, naming every blocking file. */
async function sortLocalChanges(git: GitStep): Promise<{ blocked: LocalRefreshOutcome } | { held: LocalChange[] }> {
    const status = await git('git status --porcelain=v1 -z --untracked-files=all', TIMEOUTS.QUICK);
    if (status.code !== 0) return { blocked: left(plain('its git status could not be read')) };
    const held: LocalChange[] = [];
    const blocking: string[] = [];
    for (const change of parseStatus(status.stdout)) {
        const verdict = await verdictOf(git, change);
        if (verdict === 'held') held.push(change);
        else if (verdict === 'blocks') blocking.push(change.file);
    }
    if (blocking.length === 0) return { held };
    const said = plain('it has a local change GitHub does not have');
    return { blocked: { kind: 'left', reason: `${said} (${blocking.join(', ')})`, plain: said, files: blocking } };
}

/** Where the copy stands against GitHub: why it is left, or what a refresh would do. */
type Preflight = { blocked: LocalRefreshOutcome } | { head: string; target: string; held: LocalChange[] };

/** Every check a refresh makes before it changes anything. Its only write is the fetch. */
async function preflight(git: GitStep, request: LocalRefreshRequest): Promise<Preflight> {
    const { remoteUrl, branch } = request;
    const current = await git('git rev-parse --abbrev-ref HEAD', TIMEOUTS.QUICK);
    if (current.code !== 0) return { blocked: left(plain('it is not a git repository')) };
    if (current.stdout.trim() !== branch) {
        return { blocked: left(plainLine`it is on ${plainName(current.stdout.trim())}, not ${plainName(branch)}`) };
    }
    const fetched = await git(`git fetch --quiet "${remoteUrl}" "${branch}"`, TIMEOUTS.LONG);
    if (fetched.code !== 0) return { blocked: left(plain('GitHub could not be reached')) };
    const head = (await git('git rev-parse HEAD', TIMEOUTS.QUICK)).stdout.trim();
    const target = (await git('git rev-parse FETCH_HEAD', TIMEOUTS.QUICK)).stdout.trim();
    const behind = await git(`git merge-base --is-ancestor ${head} ${target}`, TIMEOUTS.QUICK);
    if (behind.code !== 0) return { blocked: left(plain('it has commits GitHub does not have')) };
    const sorted = await sortLocalChanges(git);
    return 'blocked' in sorted ? sorted : { head, target, held: sorted.held };
}

/**
 * Why a refresh would leave the copy as it is, or undefined when it would go ahead. Changes
 * nothing in the copy: what an agent reads before it asks for the changed files to be replaced.
 *
 * @param git - runs one git command in the local copy
 * @param request - where the copy is and what it follows
 */
export async function checkLocalStorefront(git: GitStep, request: LocalRefreshRequest): Promise<LocalRefreshOutcome | undefined> {
    const checked = await preflight(git, request);
    return 'blocked' in checked ? checked.blocked : undefined;
}

/**
 * Fast-forward the local copy to GitHub's branch, losing nothing.
 *
 * @param git - runs one git command in the local copy
 * @param request - where the copy is and what it follows
 */
export async function refreshLocalStorefront(
    git: GitStep,
    request: LocalRefreshRequest,
): Promise<LocalRefreshOutcome> {
    const checked = await preflight(git, request);
    if ('blocked' in checked) return checked.blocked;
    const { head, target, held } = checked;
    for (const change of held) {
        if (!(await drop(git, request.storefrontPath, change))) return left(plain('a local change could not be reset'), `${change.file} could not be reset`);
    }
    if (head === target) return { kind: 'current' };

    const merged = await git(`git merge --ff-only --quiet ${target}`, TIMEOUTS.NORMAL);
    if (merged.code !== 0) return left(plain('the fast-forward failed'));
    return { kind: 'refreshed', from: head, to: target };
}

/**
 * Put one changed file back to what the copy's last commit holds, so the fast-forward brings
 * GitHub's version. A file that commit does not have goes only when GitHub has its own version
 * to bring; one GitHub does not have either has no version to replace it with, so it stays.
 */
async function restore(git: GitStep, storefrontPath: string, file: string): Promise<void> {
    const committed = await git(`git cat-file -e "HEAD:${file}"`, TIMEOUTS.QUICK);
    if (committed.code === 0) {
        await git(`git checkout HEAD -- "${file}"`, TIMEOUTS.QUICK);
        return;
    }
    if ((await git(`git cat-file -e "FETCH_HEAD:${file}"`, TIMEOUTS.QUICK)).code !== 0) return;
    await git(`git rm -q --cached --ignore-unmatch -- "${file}"`, TIMEOUTS.QUICK);
    await fsPromises.rm(path.join(storefrontPath, file), { force: true });
}

/**
 * Replace the changed files the SC said yes to with GitHub's version, then refresh the copy
 * (EDS-130). Only files that are still changed AND were named in the yes are touched; any
 * other change keeps the copy as it is, and the answer names it.
 *
 * @param git - runs one git command in the local copy
 * @param request - where the copy is and what it follows
 * @param confirmed - the files the SC (or the agent's confirmed call) agreed to replace
 */
export async function replaceLocalChanges(
    git: GitStep,
    request: LocalRefreshRequest,
    confirmed: readonly string[],
): Promise<LocalRefreshOutcome> {
    const first = await refreshLocalStorefront(git, request);
    const replaceable = first.kind === 'left' ? (first.files ?? []).filter((file) => confirmed.includes(file)) : [];
    if (replaceable.length === 0) return first;
    for (const file of replaceable) await restore(git, request.storefrontPath, file);
    return refreshLocalStorefront(git, request);
}

/** The local copy's folder and its GitHub repository, when the project has both. */
function localCopyOf(project: Project): { storefrontPath: string; repo: string } | undefined {
    const instance = project.componentInstances?.[COMPONENT_IDS.EDS_STOREFRONT];
    const repo = instance?.metadata?.githubRepo;
    if (!instance?.path || typeof repo !== 'string' || !repo.includes('/')) return undefined;
    return { storefrontPath: instance.path, repo };
}

async function hasGitFolder(storefrontPath: string): Promise<boolean> {
    try {
        await fsPromises.access(path.join(storefrontPath, '.git'));
        return true;
    } catch {
        return false;
    }
}

/** Whether the project has a local storefront copy on disk as a git repository. */
export async function hasLocalCopy(project: Project): Promise<boolean> {
    const copy = localCopyOf(project);
    if (!copy) return false;
    return hasGitFolder(copy.storefrontPath);
}

/** A project's local storefront copy, ready to run git in, with its GitHub fetch URL. */
export interface LocalCopy extends LocalRefreshRequest {
    git: GitStep;
}

/**
 * The project's local copy when it exists on disk as a git repository, or undefined.
 *
 * @param token - the SC's GitHub token, injected into the fetch URL only
 */
export async function openLocalCopy(project: Project, ctx: UpdateContext, token: string): Promise<LocalCopy | undefined> {
    const copy = localCopyOf(project);
    if (!copy || !(await hasGitFolder(copy.storefrontPath))) return undefined;
    const git: GitStep = (command, timeout) =>
        ctx.commandManager.execute(command, { cwd: copy.storefrontPath, timeout, shell: DEFAULT_SHELL });
    const remoteUrl = injectTokenIntoUrl(`https://github.com/${copy.repo}.git`, token);
    return { storefrontPath: copy.storefrontPath, remoteUrl, branch: 'main', git };
}

/**
 * After an update pushed, refresh each touched project's local copy. Best effort: a copy
 * that cannot be refreshed is logged with the reason and never fails the update, which has
 * already landed on GitHub. Each copy it refreshes is reported as a stage: it runs after
 * the last update has ended, and a window told nothing looked finished but still running.
 *
 * @param projects - the projects whose storefront an update wrote to (repeats are ignored)
 * @param onProgress - told the stage, and the project, as each copy is refreshed
 * @param onCopy - told as each copy starts and ends, as a step of its own: done either way,
 *   with a quiet note (and the changed files, when that is why) when it was left as it is
 */
export async function refreshLocalStorefronts(
    projects: Project[],
    ctx: UpdateContext,
    onProgress?: (stage: string, item?: string) => void,
    onCopy?: (project: Project, outcome: LocalCopyOutcome) => void,
): Promise<void> {
    const seen = new Set<string>();
    const token = (await getGitHubServices(ctx.secrets).tokenService.getToken())?.token;
    if (!token) return;
    for (const project of projects) {
        const copy = await openLocalCopy(project, ctx, token);
        if (!copy || seen.has(copy.storefrontPath)) continue;
        seen.add(copy.storefrontPath);
        onProgress?.(S.updatingLocalCopy.label, getProjectDisplayName(project));
        onCopy?.(project, { state: 'running' });
        try {
            const outcome = await refreshLocalStorefront(copy.git, copy);
            if (outcome.kind === 'left') {
                ctx.logger.info(`[Updates] Local storefront copy of ${project.name} left as it is: ${outcome.reason}`);
            } else if (outcome.kind === 'refreshed') {
                ctx.logger.info(`[Updates] Local storefront copy of ${project.name} brought up to GitHub`);
            }
            onCopy?.(project, localCopyOutcomeOf(outcome));
        } catch (error) {
            ctx.logger.warn(`[Updates] Could not refresh the local storefront copy of ${project.name}: ${(error as Error).message}`);
            onCopy?.(project, { state: 'done', note: localCopyNote(undefined) });
        }
    }
}
