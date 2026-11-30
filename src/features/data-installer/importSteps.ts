/**
 * An import's run as steps, each named for what it does, in the order it runs (owner, 2026-11-09,
 * `.rptc/research/replace-flow-steps/`): Save Your Changes, Uninstall <the datapack replaced>,
 * Install, Verify the Import. Only the steps that apply show: a first install is Install and Verify. The
 * data types are Install's own rows, under it. It was a row per data type between Preparing Import
 * and Finishing Import, with saving and removing as rows beside the data types, which read as the
 * same work twice and named nothing the SC recognised (walk F112, F113).
 *
 * Preparing and Finishing are gone as rows: reading the new version is the first line of the step
 * it serves (Uninstall, which only starts once the new version is known to install; Install, when
 * nothing is replaced), and recording what went in is Verify's first line.
 *
 * Pure, like `runRows.ts`, whose per-type rows Install reuses so a data type stands the same in
 * both windows. Read by the webview only: the job record carries what it needs.
 *
 * @module features/data-installer/importSteps
 */

import { UNINSTALL } from './datapackWords';
import { packLine } from './packVersions';
import { REPLACING, SAVING, FINISHING, runRows, type RunSource } from './runRows';
import { STORE_CONFIG_KIND } from './services/datapackCatalog';
import { ENGINE_PHASES, FINISHING_STOP, type InstallCheck, type JobStanding, LINKING_OPTIONS, PREPARING_UNINSTALL, REPLACE_STOP, SAVE_STOP } from './types';
import { dataTypeLabel } from './ui/dataTypeLabel';
import { andList } from '@/core/utils/andList';
import { notYetPlain, plain, plainJoin, plainLine, plainName, type PlainText } from '@/core/utils/plainText';
import type { OperationRow } from '@/types/webviewPayloads';

/** One step: a row, and Install's data types under it (`OperationRow.types`). */
export type ImportStep = OperationRow;

/** What the steps are drawn from: the rows' source, and what names the steps. */
export interface StepSource extends RunSource, Pick<JobStanding, 'replacing'> {
    /** The pack the import replaces (walk F97): Uninstall shows only then. */
    replaces?: string;
    /** While the job has not started: the stage of saving the SC's changes first. */
    savingStage?: string;
    /** Where the SC's changes were saved before the job began: "Nov 9, 1:56 PM" (walk F105). */
    savedAs?: string;
    /**
     * The pack installed, as the SC knows it, and its version: "Install My Luma", "Install Luma, main".
     */
    installing: { name: string; version: string };
    /** The install check, once the job ended: Verify's last line. */
    check?: InstallCheck;
}

/** The engine's phases (`ENGINE_PHASES`, which the engine sets), as each step words them. */
const { reading: READING, comparing: COMPARING, recording: RECORDING, settings: SETTINGS, checking: CHECKING } =
    ENGINE_PHASES;
const VERIFY_PHASES = new Set<string>([RECORDING, CHECKING]);

const STEP_LINES: Record<string, string> = {
    [READING]: 'Reading the new version',
    // What Commerce holds already, read so the install updates rather than duplicates: the house's
    // own words for a read (owner, 2026-11-09, walk F121; "Commerce", never "the store", 2026-11-03).
    [COMPARING]: 'Reading from Commerce',
    [RECORDING]: 'Recording installed items',
    [SETTINGS]: 'Applying store configuration',
};

const waiting = (running: boolean | undefined): Pick<OperationRow, 'status' | 'line'> =>
    running ? { status: 'pending', line: 'Waiting' } : { status: 'pending', line: 'Not run' };
const failed = (reason: string | undefined): Pick<OperationRow, 'status' | 'problem'> => ({
    status: 'error',
    problem: { text: reason ? notYetPlain(reason) : plain('Stopped'), failed: true },
});

/**
 * Save Your Changes: only when the SC chose to save before the import replaced them. A save that
 * failed keeps its step, red with why, and nothing after it ran (review, 2026-11-10: the step went
 * and its failure sat on Uninstall).
 */
function saveStep(
    source: Pick<StepSource, 'stoppedAt' | 'reason' | 'savedAs' | 'savingStage' | 'replaces'>,
): ImportStep[] {
    const row = { kind: SAVING, label: 'Save Your Changes' };
    if (source.stoppedAt === SAVE_STOP) return [{ ...row, ...failed(source.reason) }];
    if (source.savedAs) return [{ ...row, status: 'success', line: `Saved to ${source.savedAs}` }];
    if (source.savingStage && source.replaces)
        return [{ ...row, status: 'checking', line: source.savingStage }];
    return [];
}

/** Uninstall <the datapack replaced>: only when the import replaces the demo's pack (step 03, S2). */
function removeStep(source: StepSource): ImportStep[] {
    if (!source.replaces) return [];
    // The datapack's name, never when a save was made (Phase 2, owner 2026-11-12).
    const what = source.replaces;
    const row = { kind: REPLACING, label: `${UNINSTALL} ${what}` };
    const state = source.replacing ?? 'pending';
    // The row names the datapack; its line says only where it stands (rule 3: a fact once). A switch
    // that stopped after it says the old one is out, and only that: Retry installs the new datapack
    // alone (owner walk Q10; words 2026-11-14, rules 5 and 6).
    if (state === 'success' && !source.running && source.stoppedAt)
        return [{ ...row, status: 'success', line: `${what} was uninstalled.` }];
    if (state === 'success') return [{ ...row, status: 'success', line: 'Uninstalled' }];
    if (source.stoppedAt === REPLACE_STOP || state === 'error')
        return [{ ...row, ...failed(source.reason) }];
    if (state === 'processing')
        return [
            {
                ...row,
                status: 'checking',
                // The count alone once there is one: the step's title says what (kept short, review 2026-11-10).
                line: removalLine(source.detail, `Uninstalling ${what}`),
            },
        ];
    if (source.running && source.phase === READING)
        return [{ ...row, status: 'checking', line: STEP_LINES[READING] }];
    // A stop before the removal began: the new version could not be read or checked.
    if (!source.running && source.reason && !source.stoppedAt)
        return [{ ...row, ...failed(source.reason) }];
    return [{ ...row, ...waiting(source.running) }];
}

/** The count at the head of the engine's detail: "1,200 of 2,046" of "1,200 of 2,046 products". */
const countIn = (detail: string | undefined): string | undefined => detail?.match(/^[\d,]+ of [\d,]+/u)?.[0];

/**
 * An uninstall's working line (walk F161, owner 2026-11-16): what it does now, and how far.
 * "Preparing to uninstall" first (owner 2026-11-16: words real software uses), then the type in hand and its count, "Uninstalling Products, 1,200 of
 * 2,046"; before the engine says anything, `fallback`.
 */
export function removalLine(detail: string | undefined, fallback: string): string {
    if (detail === PREPARING_UNINSTALL) return PREPARING_UNINSTALL;
    const counted = detail?.match(/^([\d,]+ of [\d,]+) (\w+)$/u);
    if (counted) return `Uninstalling ${dataTypeLabel(counted[2])}, ${counted[1]}`;
    const count = countIn(detail);
    return count ? `Uninstalling ${count}` : fallback;
}

/**
 * The working data type's second line, the word first and then the count (owner, 2026-11-10, walk
 * F133): "Installing 1,200 of 2,046", or "Linking product options 2,044 of 2,046" while configurable
 * products go in. The engine's detail is "1,200 of 2,046 products", with `LINKING_OPTIONS` after it
 * during the slow part; before it gives a count, the word alone.
 */
export function doingLine(detail: string | undefined): string {
    const word = detail?.endsWith(LINKING_OPTIONS) ? 'Linking product options' : 'Installing';
    const count = countIn(detail);
    return count ? `${word} ${count}` : word;
}

/** The data types' rows, as the run's rows draw them, the working one saying what it does. */
function typeRows(source: StepSource): OperationRow[] {
    return runRows(source).map((row) =>
        row.status === 'checking' ? { ...row, line: doingLine(source.detail) } : row,
    );
}

const isDone = (row: OperationRow): boolean => row.status === 'success' || row.status === 'warning';

/**
 * Where the engine is before the first data type, as a step's line; before it says, the words an
 * installer uses (owner walk, 2026-11-16: "Starting" alone read oddly).
 */
function phaseWords(phase: string | undefined): string {
    if (!phase) return 'Preparing to install';
    return STEP_LINES[phase] ?? phase;
}

/** Install: its data types under it, and where they have got as its line. */
function installStep(source: StepSource, types: OperationRow[]): ImportStep {
    // A save is named by its datapack, never by when it was saved (Phase 2, owner 2026-11-12).
    // A newer version installs too (owner walk, 2026-11-16: "Update" is the save from Commerce).
    const verb = 'Install';
    const label = `${verb} ${packLine(source.installing.name, source.installing.version)}`;
    const row = { kind: 'install', label, types };
    // The reason is the data type's own red line, under this step: said once (review, 2026-11-10).
    if (types.some((t) => t.status === 'error' && t.kind !== STORE_CONFIG_KIND))
        return { ...row, status: 'error', line: 'Stopped' };
    const done = types.filter(isDone).length;
    // DI-22: rows not added end it orange; how many, and of what, are on the data types' own rows.
    if (types.length > 0 && done === types.length && types.some((t) => t.status === 'warning'))
        return {
            ...row,
            status: 'warning',
            problem: { text: plain("Installed. Some rows weren't added."), failed: false },
        };
    if (types.length > 0 && done === types.length)
        return { ...row, status: 'success', line: 'Installed' };
    const replaced = !source.replaces || source.replacing === 'success';
    const begun = types.some((t) => t.status !== 'pending');
    // Install is the step in hand once nothing comes before it: a first install from the first frame
    // (it spun as Preparing Import's "Starting" before steps), a replace once the old data is out.
    if (source.running && replaced) {
        const phaseLine = begun ? undefined : phaseWords(source.phase);
        return {
            ...row,
            status: 'checking',
            line:
                source.phase === SETTINGS
                    ? STEP_LINES[SETTINGS]
                    : (phaseLine ?? `${done} of ${types.length} data types`),
        };
    }
    // Nothing replaced and nothing begun: a stop while reading or checking the version.
    if (!source.running && !source.replaces && source.reason && !source.stoppedAt)
        return { ...row, ...failed(source.reason) };
    return { ...row, ...waiting(source.running) };
}

/** Verify's line once it has ended: what the check found. */
function checkedLine(
    check: InstallCheck | undefined,
): Pick<OperationRow, 'status' | 'line' | 'problem'> {
    if (!check) return { status: 'success', line: 'Done' };
    const count = check.checked.toLocaleString('en-US');
    // DI-19: what the store had before is said apart, never as a difference.
    const unchecked = uncheckedNote(check.alreadyThere ?? 0);
    // Nothing checked because the store had every product: that alone, never "0 products match".
    const there = check.alreadyThere ?? 0;
    if (check.verdict === 'matches' && check.checked === 0 && there > 0)
        return { status: 'success', line: `${there.toLocaleString('en-US')} ${there === 1 ? "product already in your store wasn't" : "products already in your store weren't"} checked` };
    if (check.verdict === 'matches')
        return {
            status: 'success',
            line: unchecked ? `${count} products match the datapack. ${unchecked}` : `${count} products match the datapack`,
        };
    const differ = check.productsDiffer ?? plain('some');
    const names = differingNames(check);
    const text = names
        ? plainLine`${differ} of ${check.checked} products differ from the datapack: ${names}. Check them in the Commerce Admin.`
        : plainLine`${differ} of ${check.checked} products differ from the datapack`;
    return { status: 'warning', problem: { text: unchecked ? plainJoin([text, plainLine`${unchecked}.`]) : text, failed: false } };
}

/** "3 already in your store weren't checked": what the check left out because the store had it first (DI-19). */
function uncheckedNote(n: number): PlainText | undefined {
    if (n === 0) return undefined;
    return n === 1 ? plainLine`${n} already in your store wasn't checked` : plainLine`${n} already in your store weren't checked`;
}

/**
 * Which products differ and how, each once, in the check's order: the first three, then how many
 * more. "GONE (missing), RACK (size, price) and 2 more" (DI-19: the SC asked which, and how).
 */
function differingNames(check: InstallCheck): PlainText | undefined {
    const how = new Map<string, string[]>();
    const add = (sku: string, why: string): void => {
        const said = how.get(sku) ?? [];
        if (!said.includes(why)) how.set(sku, [...said, why]);
    };
    check.missing.examples.forEach((sku) => add(sku, 'missing'));
    check.configurablesWithoutOptions.examples.forEach((sku) => add(sku, 'no options'));
    check.configurablesDiffer.examples.forEach((d) => add(d.sku, 'options'));
    check.valuesDiffer.examples.forEach((d) => add(d.sku, d.attribute));
    check.pricesDiffer.examples.forEach((d) => add(d.sku, 'price'));
    if (how.size === 0) return undefined;
    const shown = [...how].slice(0, 3).map(([sku, whys]) => `${sku} (${whys.join(', ')})`);
    const more = (check.productsDiffer ?? how.size) - shown.length;
    return plainName(more > 0 ? `${shown.join(', ')} and ${more} more` : andList(shown));
}

/** Verify the Import: recording what went in, then the check. */
function verifyStep(source: StepSource, install: ImportStep): ImportStep {
    const row = { kind: FINISHING, label: 'Verify Installation' };
    if (source.stoppedAt === FINISHING_STOP) return { ...row, ...failed(source.reason) };
    if (source.running) {
        return isDone(install) && source.phase && VERIFY_PHASES.has(source.phase)
            ? { ...row, status: 'checking', line: STEP_LINES[source.phase] ?? source.phase }
            : { ...row, ...waiting(true) };
    }
    // An install with rows not added (orange) is still in, so Verify ran (DI-22).
    return isDone(install)
        ? { ...row, ...checkedLine(source.check) }
        : { ...row, ...waiting(false) };
}

/** The steps that apply, in the order they run. */
export function importSteps(source: StepSource): ImportStep[] {
    const types = typeRows(source);
    const install = installStep(source, types);
    return [...saveStep(source), ...removeStep(source), install, verifyStep(source, install)];
}

/** What an uninstall's steps are drawn from (step 03, S7). */
export interface UninstallSource extends Pick<StepSource, 'savingStage' | 'savedAs' | 'detail' | 'stoppedAt' | 'reason'> {
    /** The datapack uninstalled, as the SC knows it: "My Luma". */
    name: string;
    running: boolean;
    /** Once it ended: done, or stopped. */
    ended?: 'done' | 'stopped';
}

/** The Uninstall row's state: where the uninstall stands, its datapack named by the row. */
function uninstallState(source: UninstallSource): Pick<OperationRow, 'status' | 'line' | 'problem'> {
    if (source.stoppedAt === SAVE_STOP) return waiting(false);
    if (source.ended === 'stopped') return failed(source.reason);
    if (source.ended === 'done') return { status: 'success', line: 'Uninstalled' };
    // Saving first, before the job: the uninstall waits on the save.
    if (source.savingStage && !source.savedAs) return waiting(true);
    // Before the engine says anything, what it does first (owner, 2026-11-16: the window said
    // "Uninstalling from Commerce", then "Preparing to uninstall", then the first again).
    return { status: 'checking', line: removalLine(source.detail, PREPARING_UNINSTALL) };
}

/**
 * An uninstall as steps, like Install (decisions J5-2): Save Your Changes when the SC saves first,
 * then "Uninstall My Luma", the row a switch uninstalls with, so the same job reads the same in both.
 */
export function uninstallSteps(source: UninstallSource): ImportStep[] {
    const row = { kind: 'uninstall', label: `${UNINSTALL} ${source.name}` };
    return [...saveStep({ ...source, replaces: source.name }), { ...row, ...uninstallState(source) }];
}
