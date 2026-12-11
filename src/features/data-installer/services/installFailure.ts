/**
 * The failed install: the rules for `project.datapackInstallFailure` (step-04 S7).
 *
 * A creation install that did not end in success was recorded nowhere: `project.datapack` stayed
 * set and the card wore the installed check. The record lives on the project, never on
 * `ProjectDatapack` (which travels in project files), and it holds while the project names the
 * same datapack:
 *
 * - **recorded** when a creation install does not end in success. A run that ends partly installed
 *   counts as failed, with the run's reason (P4-Q11). A skipped run does not: nothing was written,
 *   and a Retry would skip again;
 * - **cleared** by a later successful install of that datapack, and by the project naming another
 *   datapack or none (uninstall, switch, a save into another pack, an Edit);
 * - **bumped** (`retries`) by a later install of it that fails too, which is what Fix with AI
 *   counts (P4-Q5).
 *
 * Old projects have no record and show nothing (property 3). Everything but the writer is pure and
 * mutates the project it is handed, as the other project-record writers in this feature do.
 *
 * @module features/data-installer/services/installFailure
 */

import { NO_TARGET } from '../installTarget';
import { knownFailure, plainFailure } from '../plainFailure';
import type { SampleDataResult } from './projectDatapackInstall';
import { DATAPACKS_UNAVAILABLE, INSTALLER_UNREACHABLE, LIBRARY_UNAVAILABLE, LIBRARY_UNREACHABLE, LIBRARY_UNREADABLE_HERE } from './recordedPack';
import { retryOf } from '@/core/utils/fixWithAi';
import { plain, type PlainText } from '@/core/utils/plainText';
import type { Project } from '@/types/base';
import type { DatapackId, DatapackInstallFailed, DatapackInstallFailure } from '@/types/datapack';
import type { StateManager } from '@/types/state';

/** Said when a run that started ended without success and without saying why. */
const DID_NOT_FINISH = plain('The install did not finish.');
/** Said when a run that never started gave no reason. */
const DID_NOT_START = plain('The install did not start.');

const samePack = (a: DatapackId | undefined, b: DatapackId | undefined): boolean =>
    a !== undefined && b !== undefined && a.name === b.name && a.version === b.version;

/** The record, when it names the project's datapack. */
function liveFailure(project: Project): DatapackInstallFailure | undefined {
    const record = project.datapackInstallFailure;
    return samePack(record, project.datapack) ? record : undefined;
}

/**
 * Why an install failed, both ways (PL-124, DI-27): `shown` for screens, `reason` for agents and
 * the log (the run's own words, or the sentence itself when the run gave none).
 */
export interface InstallFailed {
    shown: PlainText;
    reason: string;
}

/**
 * A failure's words from what a run said: its own sentence when Demo Builder wrote one (`said`),
 * else its raw reason translated when its meaning is known, else this place's own sentence for
 * what failed (PL-124 decision 13); the raw reason kept for agents.
 *
 * @param raw - the run's own words, if any
 * @param said - Demo Builder's sentence for it, if any
 * @param fallback - said when the run gave neither
 */
function failureFrom(
    raw: string | undefined,
    said: PlainText | undefined,
    fallback: PlainText,
): InstallFailed {
    // A blank reason is no reason, for both fields.
    const words = raw?.trim() ? raw : undefined;
    const shown = said ?? knownFailure(words) ?? fallback;
    return { shown, reason: words ?? shown };
}

/**
 * Why a creation run failed, or nothing when it did not (P4-Q11: partly installed is failed).
 *
 * @param result - what the creation install reported
 * @returns the failure to record, or undefined for a success or a skip
 */
export function creationFailure(result: SampleDataResult): InstallFailed | undefined {
    if (result.skipped) return undefined;
    if (!result.ran) return failureFrom(result.reason, result.said, DID_NOT_START);
    if (result.outcome === 'success') return undefined;
    return failureFrom(result.reason, result.said, DID_NOT_FINISH);
}

/** One more failed try of the recorded pack, or a first record when `starts`. */
function failed(
    project: Project,
    pack: DatapackId,
    failure: InstallFailed,
    at: Date,
    starts: boolean,
): boolean {
    const previous = samePack(project.datapackInstallFailure, pack)
        ? project.datapackInstallFailure
        : undefined;
    if (!previous && !starts) return false;
    const retries = previous ? previous.retries + 1 : 0;
    project.datapackInstallFailure = {
        name: pack.name,
        version: pack.version,
        reason: failure.reason,
        shown: failure.shown,
        at: at.toISOString(),
        retries,
    };
    return true;
}

/** A success of the recorded pack takes the record away. */
function succeeded(project: Project, pack: DatapackId): boolean {
    if (!samePack(project.datapackInstallFailure, pack)) return false;
    project.datapackInstallFailure = undefined;
    return true;
}

/**
 * The end of a creation install (or an Edit's, which runs the same phase).
 *
 * @param project - the project being created; its record may change
 * @param pack - the datapack installed
 * @param failure - why it failed, from {@link creationFailure}; undefined for a success
 * @param at - when it ended
 * @returns whether the record changed, so the caller knows to save
 */
export function recordCreationInstall(
    project: Project,
    pack: DatapackId,
    failure: InstallFailed | undefined,
    at: Date,
): boolean {
    // Creation may have settled on another pack first (`settleArrivingPack`).
    const dropped = dropStaleFailure(project);
    const changed =
        failure === undefined ? succeeded(project, pack) : failed(project, pack, failure, at, true);
    return dropped || changed;
}

/**
 * The end of a later install (the Datapacks screen, an agent, a Retry): clears on success, bumps a
 * record on failure, and never starts one.
 *
 * @returns whether the record changed
 */
export function recordLaterInstall(
    project: Project,
    pack: DatapackId,
    failure: InstallFailed | undefined,
    at: Date,
): boolean {
    return failure === undefined
        ? succeeded(project, pack)
        : failed(project, pack, failure, at, false);
}

/**
 * Drop a record the project no longer applies to. Called by every writer of `project.datapack`.
 *
 * @returns whether the record was dropped
 */
export function dropStaleFailure(project: Project): boolean {
    if (project.datapackInstallFailure === undefined || liveFailure(project)) return false;
    project.datapackInstallFailure = undefined;
    return true;
}

/**
 * The sentences of ours an older writer could have stored as a record's `reason`, before `shown`
 * (owner decision 14, 2026-12-01): the two this file writes when a run gives no reason, the
 * engine's stop when there is no target, a store that could not be opened, and datapacks that are
 * not available for the project. Matched word for
 * word against the constants themselves. The engine's other stops (a target with no website, one
 * per data type) are written where they are thrown and are not kept: such a record reads the fallback.
 */
const OURS_IN_OLD_RECORDS: readonly PlainText[] = [
    DID_NOT_FINISH,
    DID_NOT_START,
    NO_TARGET,
    LIBRARY_UNAVAILABLE,
    INSTALLER_UNREACHABLE,
    LIBRARY_UNREACHABLE,
    LIBRARY_UNREADABLE_HERE,
    DATAPACKS_UNAVAILABLE,
];

/**
 * An old record's reason on screen: a sentence of ours as it is, else translated (Commerce's words),
 * else the fixed sentence. Never the raw words: a Node path or a library's message stays in
 * `agentDetail` (PL-124 slice 5).
 */
function oldReason(reason: string): PlainText {
    return OURS_IN_OLD_RECORDS.find((ours) => ours === reason) ?? plainFailure(reason);
}

/**
 * Whether a retry can help a failure recorded with only a sentence of ours, so no raw words to read
 * (owner, 2026-12-11). Something unreachable or unavailable now can come back, so Retry; a library
 * this machine cannot read, datapacks the project cannot take and a store with nothing to install
 * into stay the same however often the SC retries, so Fix with AI. The two that say only that the
 * install did not start or finish are unknown: Retry until two retries have not helped.
 */
const OURS_RETRYABLE: ReadonlyMap<PlainText, boolean> = new Map([
    [LIBRARY_UNAVAILABLE, true],
    [INSTALLER_UNREACHABLE, true],
    [LIBRARY_UNREACHABLE, true],
    [LIBRARY_UNREADABLE_HERE, false],
    [DATAPACKS_UNAVAILABLE, false],
    [NO_TARGET, false],
]);

/** A failure's `retryable`: off its raw words when it has them, else off our own sentence. */
function retryOfRecord(shown: PlainText, agentDetail: string | undefined): { retryable?: boolean } {
    if (agentDetail !== undefined) return retryOf(agentDetail);
    const ours = OURS_RETRYABLE.get(shown);
    return ours === undefined ? {} : { retryable: ours };
}

/**
 * What `get-datapack-import-target` adds: the failure of the project's datapack, if any. A record
 * from before `shown` existed is read through {@link oldReason}.
 *
 * @param project - the open project, if any
 */
export function installFailedOf(project: Project | undefined): DatapackInstallFailed | undefined {
    const record = project ? liveFailure(project) : undefined;
    if (!record) return undefined;
    const shown = record.shown ?? oldReason(record.reason);
    const raw = record.reason !== shown ? { agentDetail: record.reason } : {};
    // Read here, since no webview reads the raw words: can a Retry help? (PL-106)
    return { shown, retries: record.retries, ...raw, ...retryOfRecord(shown, raw.agentDetail) };
}

/**
 * Record the end of a later install on the project it started from. Throws what the state manager
 * throws; the caller decides whether that is fatal.
 *
 * @param stateManager - reads and saves the open project
 * @param projectPath - the project the install started from; another open project is left alone
 * @param pack - the datapack installed
 * @param failure - why it failed; undefined for a success
 * @param at - when it ended
 */
export async function recordInstallEnd(
    stateManager: Pick<StateManager, 'getCurrentProject' | 'saveProject'>,
    projectPath: string,
    pack: DatapackId,
    failure: InstallFailed | undefined,
    at: Date,
): Promise<void> {
    const project = await stateManager.getCurrentProject();
    if (!project || projectPath === '' || project.path !== projectPath) return;
    if (recordLaterInstall(project, pack, failure, at)) await stateManager.saveProject(project);
}
