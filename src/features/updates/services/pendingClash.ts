/**
 * Keep a stopped storefront update's clash in the project's local copy, for the SC's AI
 * to fix (EDS-57 step 2).
 *
 * A template or Adobe boilerplate update applies in a throwaway clone; on a clash that
 * clone is wiped and nothing is left to fix. Here the SAME change (the source's two
 * commits, the same files left out) is applied again in the local storefront copy, the
 * one AGENTS.md sends agents to, after bringing it up to GitHub. The clean files are
 * staged and the clashing ones carry git's markers. The clash is then recorded on the
 * storefront (`pendingClash`) so it survives a reload, and the next check offers to
 * finish it (step 05).
 *
 * Nothing local is lost: the copy must refresh cleanly first (`refreshLocalStorefront`
 * refuses a copy holding anything GitHub lacks), so undoing a mismatched apply with
 * `git reset --hard` only discards what this module just applied. Nothing here pushes.
 *
 * An Adobe boilerplate change is prepared here exactly as the throwaway clone prepared it
 * (`adobeChangePrep.ts`): Demo Builder's repairs written in, its own pieces set aside. Without
 * that the copy clashes on our pieces where the clone did not, and the clash is never kept.
 * The pieces go back into every file but the clashing ones at once; those get theirs back
 * when the fix is finished (`pendingClashFinish.ts`), recorded here as `aside`.
 *
 * @module features/updates/services/pendingClash
 */

import * as fsPromises from 'fs/promises';
import * as os from 'os';
import * as path from 'path';
import { COMPONENT_IDS } from '@/core/constants';
import { FULL_COMMIT_SHA } from '@/core/utils/commitSha';
import { plain, plainLine, plainName, type PlainText } from '@/core/utils/plainText';
import { TIMEOUTS } from '@/core/utils/timeoutConfig';
import { resolveByomOverlayConfig } from '@/features/eds/handlers/byomOverlay';
import { getGitHubServices } from '@/features/eds/handlers/edsServiceCache';
import { injectTokenIntoUrl } from '@/features/eds/services/github/githubHelpers';
import { markKeptClash } from '@/features/eds/services/storefront/keptClashMark';
import { prepareForAdobeChange } from '@/features/updates/services/adobeChangePrep';
import { recordedEntriesReader, type RecordedEntriesReader } from '@/features/updates/services/authoringFileDeletion';
import { openLocalCopy, refreshLocalStorefront, type LocalCopy } from '@/features/updates/services/localStorefrontRefresh';
import { filesSetAside, NOTHING_ASIDE, putBackOwnPieces, type SetAside } from '@/features/updates/services/setAsidePieces';
import { applyChangeKeepingConflicts } from '@/features/updates/services/templateMergeBase';
import type { TemplateClash } from '@/features/updates/services/templateSyncTypes';
import type { UpdateContext } from '@/features/updates/services/updateCore';
import type { Project } from '@/types/base';

/** Which update the clash belongs to: the template's (colleague's) or Adobe's boilerplate. */
export type ClashTrack = 'template' | 'boilerplate';

/** A clash kept in the local copy, recorded on the storefront until it is finished or left. */
export interface PendingClash {
    track: ClashTrack;
    /** The source repository the change comes from. */
    source: { owner: string; repo: string };
    /** The commit the change starts from. */
    base: string;
    /** The commit it brings the storefront to. */
    target: string;
    /** The clashing files, repository-relative. */
    files: string[];
    /** Whether Demo Builder's fixes ride in the finishing commit (a thin-layer storefront). */
    fixes: boolean;
    /** When it was kept (ISO). */
    keptAt: string;
    /**
     * Demo Builder's own pieces set aside around the change and not yet back in a clashing
     * file: the patch ids, and whether Quick Edit's wiring was one. Put back at finishing.
     */
    aside?: { patches: string[]; quickEdit: boolean };
}

/** The recorded set-aside, when the field holds a well-formed one. */
function isAsideRecord(value: unknown): value is NonNullable<PendingClash['aside']> {
    if (typeof value !== 'object' || value === null) return false;
    const aside = value as { patches?: unknown; quickEdit?: unknown };
    return Array.isArray(aside.patches) && aside.patches.every((id) => typeof id === 'string') && typeof aside.quickEdit === 'boolean';
}

export type KeepClashOutcome =
    | { kind: 'kept'; storefrontPath: string; files: string[] }
    | NotKept;

/** Why a clash could not be kept: for the SC, and with the file or git's reason for an agent. */
interface NotKept {
    kind: 'not-kept';
    reason: PlainText;
    agentDetail?: string;
}

function notKept(reason: PlainText, agentDetail?: string): NotKept {
    return { kind: 'not-kept', reason, ...(agentDetail && agentDetail !== reason ? { agentDetail } : {}) };
}

const FIELD = 'pendingClash';

function storefrontMetadata(project: Project): Record<string, unknown> | undefined {
    return project.componentInstances?.[COMPONENT_IDS.EDS_STOREFRONT]?.metadata as Record<string, unknown> | undefined;
}

/** The recorded clash, when the field holds one; anything malformed reads as none. */
export function readPendingClash(project: Project): PendingClash | undefined {
    const value = storefrontMetadata(project)?.[FIELD];
    if (typeof value !== 'object' || value === null) return undefined;
    const clash = value as Partial<PendingClash>;
    const ok =
        (clash.track === 'template' || clash.track === 'boilerplate') &&
        typeof clash.source?.owner === 'string' &&
        typeof clash.source?.repo === 'string' &&
        typeof clash.base === 'string' &&
        FULL_COMMIT_SHA.test(clash.base) &&
        typeof clash.target === 'string' &&
        FULL_COMMIT_SHA.test(clash.target) &&
        Array.isArray(clash.files) &&
        clash.files.length > 0 &&
        typeof clash.fixes === 'boolean' &&
        typeof clash.keptAt === 'string' &&
        (clash.aside === undefined || isAsideRecord(clash.aside));
    return ok ? (clash as PendingClash) : undefined;
}

/** Record the clash (the caller saves the project); `undefined` removes it. */
export function writePendingClash(project: Project, clash: PendingClash | undefined): void {
    const instance = project.componentInstances?.[COMPONENT_IDS.EDS_STOREFRONT];
    if (!instance) return;
    const metadata = { ...(instance.metadata ?? {}) };
    if (clash) metadata[FIELD] = clash;
    else delete metadata[FIELD];
    instance.metadata = metadata;
}

/** What a stopped update hands over: its change, its clashing files and its track. */
export interface KeepClashRequest {
    track: ClashTrack;
    clash: TemplateClash;
    /** The files the throwaway clone reported. */
    conflicts: string[];
    fixes: boolean;
}

const sameFiles = (a: string[], b: string[]) =>
    a.length === b.length && [...a].sort().every((file, i) => file === [...b].sort()[i]);

/**
 * For Adobe's change, prepare the refreshed copy as the clone was prepared; for any other,
 * nothing. Staged, so the 3-way apply can run on it.
 */
async function prepareCopy(copy: LocalCopy, project: Project, request: KeepClashRequest, ctx: UpdateContext): Promise<SetAside> {
    if (!request.clash.ownPiecesAside) return NOTHING_ASIDE;
    const prepared = await prepareForAdobeChange({
        dir: copy.storefrontPath,
        git: copy.git,
        project,
        logger: ctx.logger,
        resolveOverlay: resolveByomOverlayConfig,
    });
    return prepared.aside;
}

/** Put the set-aside pieces back in every file but the clashing ones, staged; what is left for finishing. */
async function putBackAroundClash(copy: LocalCopy, aside: SetAside, conflicts: string[]): Promise<PendingClash['aside']> {
    const touched = filesSetAside(aside);
    if (touched.length === 0) return undefined;
    await putBackOwnPieces(copy.storefrontPath, aside, conflicts);
    const clean = touched.filter((file) => !conflicts.includes(file));
    if (clean.length > 0) await copy.git(`git add -- ${clean.map((file) => `"${file}"`).join(' ')}`, TIMEOUTS.QUICK);
    return { patches: aside.patches.map((patch) => patch.id), quickEdit: aside.quickEdit };
}

/**
 * Apply the change in the refreshed copy; the reason when it is not the clone's clash.
 * `recordedEntries` lets a deleted Universal Editor file go as it does on GitHub (EDS-71).
 */
async function applyInCopy(
    copy: LocalCopy,
    request: KeepClashRequest,
    token: string,
    recordedEntries: RecordedEntriesReader,
): Promise<NotKept | undefined> {
    const { source, base, target, preserveFiles } = request.clash;
    const sourceUrl = injectTokenIntoUrl(`https://github.com/${source.owner}/${source.repo}.git`, token);
    const fetched = await copy.git(`git fetch --quiet "${sourceUrl}" ${base} ${target}`, TIMEOUTS.LONG);
    if (fetched.code !== 0) return notKept(plainLine`the ${plainName(`${source.owner}/${source.repo}`)} versions could not be fetched`);

    // The patch is written outside the copy, so it never shows up as a local change.
    const patchDir = await fsPromises.mkdtemp(path.join(os.tmpdir(), 'kept-clash-'));
    try {
        const patchFile = path.join(patchDir, 'change.patch');
        const outcome = await applyChangeKeepingConflicts(copy.git, { base, target, preserveFiles, patchFile, recordedEntries });
        if (outcome.kind === 'kept' && sameFiles(outcome.conflicts, request.conflicts)) return undefined;
        // The copy holds only what was just applied (it refreshed clean), so this loses nothing.
        await copy.git('git reset --hard --quiet HEAD', TIMEOUTS.QUICK);
        return outcome.kind === 'failed'
            ? notKept(plain('the change could not be applied there'), `the change could not be applied there (${outcome.reason})`)
            : notKept(plain('the change did not clash there the way it did on GitHub'));
    } finally {
        await fsPromises.rm(patchDir, { recursive: true, force: true });
    }
}

/**
 * Each staged path and its full git object id (null for a deletion): what the update
 * changed outside the clash, as `git diff --cached --raw` reports it in one call. Full,
 * because git shortens ids to whatever length it needs that day (see `sameObject`).
 *
 * @param since - the commit to measure from: the copy's latest by default, or the one
 *   the clash was kept on, so what was committed since still counts
 */
export async function stagedChange(copy: LocalCopy, since = 'HEAD'): Promise<Record<string, string | null> | undefined> {
    if (since !== 'HEAD' && !FULL_COMMIT_SHA.test(since)) return undefined;
    const raw = await copy.git(`git diff --cached --raw -z --no-abbrev --no-renames --diff-filter=ADM ${since}`, TIMEOUTS.NORMAL);
    if (raw.code !== 0) return undefined;
    return parseRawDiff(raw.stdout);
}

/** `--raw -z` output: ":<mode> <mode> <old> <new> <status>\0<path>\0" per entry. */
export function parseRawDiff(output: string): Record<string, string | null> {
    const parts = output.split('\0').filter(Boolean);
    const change: Record<string, string | null> = {};
    for (let i = 0; i + 1 < parts.length; i += 2) {
        const [, , , next, status] = parts[i].split(' ');
        change[parts[i + 1]] = status === 'D' ? null : next;
    }
    return change;
}

/** Files in the copy git does not track (none is ignored here: `--untracked-files=all` lists each). */
async function newFilesIn(copy: LocalCopy): Promise<string[]> {
    const status = await copy.git('git status --porcelain=v1 -z --untracked-files=all', TIMEOUTS.QUICK);
    return status.stdout.split('\0').filter((entry) => entry.startsWith('?? ')).map((entry) => entry.slice(3));
}

/**
 * Apply a stopped update's change in the project's local copy, keeping the clash, and
 * record it. The caller saves the project when the outcome is `kept`.
 */
export async function keepClash(project: Project, request: KeepClashRequest, ctx: UpdateContext): Promise<KeepClashOutcome> {
    const github = getGitHubServices(ctx.secrets);
    const token = (await github.tokenService.getToken())?.token;
    if (!token) return notKept(plain('GitHub is not signed in'));
    const copy = await openLocalCopy(project, ctx, token);
    if (!copy) return notKept(plain('this project has no local copy of its storefront'));

    const refreshed = await refreshLocalStorefront(copy.git, copy);
    if (refreshed.kind === 'left') {
        return notKept(plainLine`its local copy was left as it is: ${refreshed.plain}`, `its local copy was left as it is: ${refreshed.reason}`);
    }
    // A refresh goes round a new file GitHub does not have (EDS-130); a kept clash needs nothing but the
    // update in the copy, since its finish refuses any other change.
    const extra = await newFilesIn(copy);
    if (extra.length > 0) {
        const said = plain('it has a local change GitHub does not have');
        return notKept(plainLine`its local copy was left as it is: ${said}`, `its local copy was left as it is: ${said} (${extra.join(', ')})`);
    }
    let prepared: SetAside;
    try {
        prepared = await prepareCopy(copy, project, request, ctx);
    } catch (error) {
        // The raw reason (git's output, for a failed step: its `message`, what `rawBehind` reads) goes
        // to the Debug Logs through the logger's sanitizer; the outcome stays the same.
        ctx.logger.error(`[Updates] Could not prepare the local copy of ${project.name} for the update`, error as Error);
        await copy.git('git reset --hard --quiet HEAD', TIMEOUTS.QUICK);
        return notKept(plain('its local copy could not be prepared for the update'));
    }
    const problem = await applyInCopy(copy, request, token, recordedEntriesReader(project, github.fileOperations, ctx.logger));
    if (problem) {
        // The copy refreshed clean, so this drops only what was just prepared and applied.
        await copy.git('git reset --hard --quiet HEAD', TIMEOUTS.QUICK);
        return problem;
    }

    const { track, clash, conflicts, fixes } = request;
    const aside = await putBackAroundClash(copy, prepared, conflicts);
    const applied = await stagedChange(copy);
    if (!applied) {
        await copy.git('git reset --hard --quiet HEAD', TIMEOUTS.QUICK);
        return notKept(plain('what the update changed could not be read back'));
    }
    const note = `${track} update ${clash.base.slice(0, 7)}..${clash.target.slice(0, 7)}: ${conflicts.join(', ')}`;
    const head = (await copy.git('git rev-parse HEAD', TIMEOUTS.QUICK)).stdout.trim();
    await markKeptClash(copy.storefrontPath, { note, applied, ...(FULL_COMMIT_SHA.test(head) ? { head } : {}) });
    writePendingClash(project, {
        track,
        source: clash.source,
        base: clash.base,
        target: clash.target,
        files: conflicts,
        fixes,
        keptAt: new Date().toISOString(),
        ...(aside ? { aside } : {}),
    });
    ctx.logger.info(`[Updates] Kept the ${track} clash for ${project.name} in its local copy (${conflicts.join(', ')})`);
    return { kind: 'kept', storefrontPath: copy.storefrontPath, files: conflicts };
}
