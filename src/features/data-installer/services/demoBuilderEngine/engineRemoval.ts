/**
 * Removing a pack by its install record, as the engine's one removal path: a removal job
 * (`startDelete`) and an import that replaces the demo's pack (walk F97) both run it, so the two
 * cannot remove differently. Moved out of `engine.ts`, which was at its size limit.
 *
 * @module features/data-installer/services/demoBuilderEngine/engineRemoval
 */

import { plainRefusedRemovals } from '../../plainRows';
import type { DataTypeStatus, KeptRootStep } from '../../types';
import type { AlsoLeaving } from '../importRequest';
import { installedOnAnotherInstanceLine, onAnotherInstance } from '../instanceKey';
import { leftAsFoundLine } from './adoptedObjects';
import { type RecordFiles, openInstallRecord, readInstallRecord } from './installRecord';
import { type SettingsDone, newCatalogSession } from './kindContext';
import { rehashAfterRemoval } from './recordFingerprints';
import { refusedRemovalsLine } from './removalRuns';
import { containersLine } from './removers';
import { removePack } from './runPack';
import { settingsLine } from './storeConfigKind';
import { PlainError, type PlainText, plain, plainJoin, plainLine } from '@/core/utils/plainText';
import type { DatapackId } from '@/types/datapack';

/**
 * A removal of a pack this engine has no record of (step 14 item 20, owner 2026-10-30): refused,
 * with nothing matched by name, and the SC pointed at "Clear demo data" (`demoDataWipe/wipePlan.ts`),
 * which clears what Demo Builder did not install. Agents reach it as `check_demo_data` and `clear_demo_data`.
 */
export const NO_RECORD = plainJoin([
    plain('Demo Builder did not install this datapack in this project, so it has no record of what the datapack made and uninstalls nothing by name.'),
    plain('To clear what an earlier install left in Commerce, use Clear Demo Data on the Data Installer screen.'),
]);

/** What a removal did, as the job reports it. */
export interface RecordedRemoval {
    /** What it kept, refused or put back, in one line, in Commerce's words; absent when there is nothing to say. */
    note?: string;
    /** The same for the SC, a line each, in plain words (walk F221). */
    scLines: PlainText[];
    /** It kept containers holding the SC's things, or Commerce refused some, so part is still in the store. */
    leftInStore: boolean;
    /** Commerce refused to take some of it out: still in the store and on the record, and named in the note. */
    refused: boolean;
    /** The kept root's Admin step (step 12). */
    keptRoot?: KeptRootStep;
}

/** Hash again what the removal left on the record (`rehashAfterRemoval`). Never fails the removal: it is done. */
async function settleWhatStayed(commerce: Parameters<typeof removePack>[0], files: RecordFiles, target: { projectPath: string; pack: DatapackId; log: (line: string) => void }): Promise<void> {
    try {
        const recorder = await openInstallRecord(files, target.projectPath, target.pack, () => new Date().toISOString());
        await rehashAfterRemoval({ ...commerce, recorder, session: newCatalogSession(), log: target.log });
    } catch (error) {
        target.log(`[Data Installer] What stayed could not be read back after the uninstall: ${error instanceof Error ? error.message : String(error)}`);
    }
}

/**
 * Remove `pack` by its install record, throwing {@link NO_RECORD} when it has none.
 *
 * @param commerce - the project's signed Commerce access
 * @param target.progress - told how far it has got ("450 of 2,046 products removed")
 */
export async function removeRecordedPack(
    commerce: Parameters<typeof removePack>[0],
    files: RecordFiles,
    target: {
        projectPath: string;
        pack: DatapackId;
        log: (line: string) => void;
        progress: (line: string) => void;
        /** What a clearing deletes right after (Clear Demo Data, Clear Commerce Instance): what holds only that counts as going. */
        alsoLeaving?: AlsoLeaving;
        /** The Commerce instance the engine reaches: a record from another one is refused (step-07 D6). */
        instance?: string;
        /** The pack's name as the SC knows it, for the refusal; absent, its id's name. */
        name?: string;
        /** An install replacing the pack: what the store had first is not an uninstall's to report (DI-20 review F7). */
        replacing?: true;
    },
): Promise<RecordedRemoval> {
    // Its ids are another instance's: deleting them here would take unrelated objects (step-07 D6).
    const record = await readInstallRecord(files, target.projectPath, target.pack);
    if (onAnotherInstance(record?.instance, target.instance)) throw new PlainError(installedOnAnotherInstanceLine(target.pack, target.name));
    const result = await removePack(commerce, files, target);
    if (result.noRecord) throw new PlainError(NO_RECORD);
    if (result.kept.length + result.refused.length > 0) await settleWhatStayed(commerce, files, target);
    const kept = containersLine(result.kept);
    const putBack = settingsLine(result.settings, 'Put back');
    const asFound = target.replacing ? undefined : leftAsFoundLine(result.leftAsFound);
    const lines = [kept, refusedRemovalsLine(result.refused, 'Uninstalling'), putBack, asFound];
    // A clearing (only a clearing hands over `alsoLeaving`) words its own next step: its retry is Clear
    // again, its wipe deletes what the store had first, and its result says what became of the
    // settings put back (`settingsSetBack`). Uninstall, Reset and Delete say all of it (DI-24).
    const clearing = target.alsoLeaving !== undefined;
    const putBackWords = clearing ? undefined : settingsPutBackWords(result.settings);
    const scLines = [
        ...(kept ? [kept] : []),
        ...plainRefusedRemovals(result.refused, clearing ? 'Clearing' : 'Uninstalling'),
        ...(putBackWords ? [putBackWords] : []),
        ...(asFound && !clearing ? [asFound] : []),
    ];
    return {
        note: lines.filter(Boolean).join(' ') || undefined,
        scLines,
        leftInStore: result.kept.length > 0 || result.refused.length > 0,
        refused: result.refused.length > 0,
        ...(result.keptRoot ? { keptRoot: result.keptRoot } : {}),
    };
}

/**
 * The SC's line for the settings a removal put back, or nothing: how many, and that the ones changed
 * since were kept. `settingsLine` names each setting by its Commerce path, which is the note's (for
 * agents and Debug Logs), not a screen's.
 */
export function settingsPutBackWords(done: SettingsDone | undefined): PlainText | undefined {
    if (!done) return undefined;
    const count = done.changes.length;
    const lines = [
        ...(count === 1 ? [plain('Put back 1 setting.')] : []),
        ...(count > 1 ? [plainLine`Put back ${count} settings.`] : []),
        ...(done.notes.length > 0 ? [plain('Settings changed since the install were kept as they are.')] : []),
    ];
    return lines.length > 0 ? plainJoin(lines) : undefined;
}

/** The part of a job removing the pack an import replaces moves: its row's state and line. */
interface ReplacingJob {
    phase?: string;
    detail?: string;
    replacing?: DataTypeStatus;
}

/**
 * Remove the pack an import replaces (walk F97), its row moving as it runs: in progress with the
 * removal's count as its line, then done. A removal that throws, or that Commerce refused part of,
 * stops the import before anything is installed: the row is left in progress for the job's failure
 * to mark where it stopped, and the project keeps naming the old pack, whose record still lists what
 * stayed, so removing it again tries that again. Containers kept because they hold the SC's things
 * do not stop it: the note says which.
 *
 * @returns what the removal kept, refused or put back: in one line for the install's note, and a
 *   plain line each for the SC
 */
export async function removeReplacedPack(
    job: ReplacingJob,
    commerce: Parameters<typeof removePack>[0],
    files: RecordFiles,
    target: { projectPath: string; pack: DatapackId; log: (line: string) => void; instance?: string; nameOf?: (id: DatapackId) => string },
): Promise<Pick<RecordedRemoval, 'note' | 'scLines'>> {
    job.phase = undefined;
    job.replacing = 'processing';
    const progress = (line: string): void => void (job.detail = line);
    const removal = await removeRecordedPack(commerce, files, {
        projectPath: target.projectPath, pack: target.pack, log: target.log, progress,
        instance: target.instance, name: target.nameOf?.(target.pack), replacing: true,
    });
    job.detail = undefined;
    if (removal.refused) {
        // Debug Logs keep Commerce's words; the stop says it plainly, as the step's row shows it (walk F221).
        target.log(`[Data Installer] Removing the replaced datapack: ${removal.note ?? 'Commerce refused part of the uninstall.'}`);
        throw new PlainError(plainJoin([...removal.scLines, plain('Nothing was installed.')]));
    }
    job.replacing = 'success';
    return { note: removal.note, scLines: removal.scLines };
}
