/**
 * Removing a pack by its install record, as the engine's one removal path: a removal job
 * (`startDelete`) and an import that replaces the demo's pack (walk F97) both run it, so the two
 * cannot remove differently. Moved out of `engine.ts`, which was at its size limit.
 *
 * @module features/data-installer/services/demoBuilderEngine/engineRemoval
 */

import { plainRefusedRemovals } from '../../plainRows';
import type { DataTypeStatus, KeptRootStep } from '../../types';
import { type HoldersRemoved, removeHolders } from '../demoDataWipe/removalHolders';
import { type AlsoLeaving, type HeldBy, type NextDatapack, takesOnWhatStays } from '../importRequest';
import { installedOnAnotherInstanceLine, onAnotherInstance } from '../instanceKey';
import { leftAsFoundLine, madeByEngine } from './adoptedObjects';
import { detachedLine } from './catalogDetach';
import { type InstallRecord, type RecordFiles, type TargetCodes, openInstallRecord, readInstallRecord } from './installRecord';
import { type Leftovers, carryWhatStayed, removalWebsites, takeInLeftovers } from './installRecordUpdate';
import { type SettingsDone, newCatalogSession } from './kindContext';
import { type RemovalResult, removePack } from './packRemoval';
import { rehashAfterRemoval } from './recordFingerprints';
import { refusedRemovalsLine } from './removalRuns';
import { type KeptContainer, containersLine } from './removers';
import { settingsLine } from './storeConfigKind';
import { UPDATED_WHOLE } from './storeCopies';
import { PlainError, type PlainText, plain, plainJoin, plainLine } from '@/core/utils/plainText';
import type { CommerceGet } from '@/types/commerceWire';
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
    /** What it took out of the pack's shared catalogs, which stays in the store: also in `scLines` (DI-25). */
    detached?: PlainText;
    /** It kept containers holding the SC's things, or Commerce refused some, so part is still in the store. */
    leftInStore: boolean;
    /** Commerce refused to take some of it out: still in the store and on the record, and named in the note. */
    refused: boolean;
    /** The kept root's Admin step (step 12). */
    keptRoot?: KeptRootStep;
}

/**
 * Hash again what the removal left on the record (`rehashAfterRemoval`). Never fails the removal: it is done.
 *
 * One whose hash moved is no longer the row it was made from (an SC's edit, dropped before the removal, or
 * what the rest going did to it), so it is recorded as made from none and the next install brings it to its
 * row. Read as unedited and made from that row, it would be left as it is for good (DI-25). Not what the store
 * had before the datapack: recorded as made from none, the next install would write over it.
 */
async function settleWhatStayed(commerce: Parameters<typeof removePack>[0], files: RecordFiles, target: { projectPath: string; pack: DatapackId; log: (line: string) => void }): Promise<void> {
    try {
        const recorder = await openInstallRecord(files, target.projectPath, target.pack, () => new Date().toISOString());
        const before = [...recorder.created];
        await rehashAfterRemoval({ ...commerce, recorder, session: newCatalogSession(), log: target.log });
        const moved = madeByEngine(recorder.created).filter((o) => UPDATED_WHOLE.has(o.kind) && before.some((b) => b.kind === o.kind && b.id === o.id && b.fingerprint !== o.fingerprint));
        if (moved.length > 0) await recorder.update(...moved.map(({ kind, id }) => ({ kind, id, wrote: undefined })));
    } catch (error) {
        target.log(`[Data Installer] What stayed could not be read back after the uninstall: ${error instanceof Error ? error.message : String(error)}`);
    }
}

/** Whether the next install goes where this one went; a record from before the place was kept says nothing against it. */
const samePlace = (was: TargetCodes | undefined, next: TargetCodes | undefined): boolean =>
    !was || !next || (was.websiteCode === next.websiteCode && was.storeCode === next.storeCode);

/** Hand what stayed to the next version's record, and say in the log what that was. */
async function carryStayed(files: RecordFiles, target: { projectPath: string; pack: DatapackId; log: (line: string) => void }, next: DatapackId, kept: readonly KeptContainer[]): Promise<void> {
    await carryWhatStayed(files, target.projectPath, target.pack, next);
    const line = containersLine(kept);
    if (line) target.log(`[Data Installer] What stayed is ${next.name}@${next.version}'s now: ${line}`);
}

/** What an uninstall also takes out: what the SC agreed to, and what earlier datapacks left. */
export interface AlsoRemoving extends Pick<Leftovers, 'websites' | 'current'> {
    /** What the SC was shown by name and agreed to lose (DI-40). */
    agreed?: readonly HeldBy[];
    /** The store read as it is now, not as the check left it: what is deleted is checked again against it. */
    fresh?: CommerceGet;
}

/** Delete what the SC agreed to, as far as it may still go (`removalHolders.ts`). */
async function removeAgreed(commerce: Parameters<typeof removePack>[0], record: InstallRecord, leftovers: readonly InstallRecord[], target: AlsoRemoving & { log: (line: string) => void; progress: (line: string) => void; website?: string }): Promise<HoldersRemoved> {
    const { agreed = [], fresh = commerce.get, log, progress } = target;
    const websites = removalWebsites([record, ...leftovers], target.website);
    if (agreed.length === 0 || websites.length === 0) return { refused: [], leaving: {} };
    return removeHolders(commerce, fresh, { record, websites, others: [], agreed, log }, progress);
}

/** Two lists of what is going, as one. */
const bothLeaving = (b: AlsoLeaving, a: AlsoLeaving = {}): AlsoLeaving => ({ ...a, skus: [...(a.skus ?? []), ...(b.skus ?? [])], coupons: [...(a.coupons ?? []), ...(b.coupons ?? [])] });

/**
 * Remove `pack` by its install record, throwing {@link NO_RECORD} when it has none.
 *
 * **What earlier datapacks left in the store goes with it** (`takeInLeftovers`, DI-40), and what the SC
 * agreed to lose goes first (`removeHolders`); what still holds something after that stays, and is said.
 *
 * **Before another version of the same datapack** (`next`; owner, 2026-12-04: "A newer version of the
 * same datapack leaves the catalog and your products in it alone"), nothing is taken out of its shared
 * catalogs, so one holding the SC's things stays, and what stays goes onto the next version's record:
 * still the datapack's own to bring up to date and, later, to remove. Before a different datapack it is
 * an uninstall like any other.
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
        /** The datapack that installs next, and where. Another version of this one changes what stays (below). */
        next?: NextDatapack;
        /** The website it goes from, for a record from before that was kept. */
        website?: string;
    } & AlsoRemoving,
): Promise<RecordedRemoval> {
    // Its ids are another instance's: deleting them here would take unrelated objects (step-07 D6).
    const record = await readInstallRecord(files, target.projectPath, target.pack);
    if (onAnotherInstance(record?.instance, target.instance)) throw new PlainError(installedOnAnotherInstanceLine(target.pack, target.name));
    // Another version of the same datapack installs next (owner, 2026-12-04): its shared catalogs are left alone.
    const next = takesOnWhatStays(target.pack, target.next) ? target.next : undefined;
    if (!record) throw new PlainError(NO_RECORD);
    // Another version takes on what stays, so nothing is finished off before it.
    const which: Leftovers = { instance: target.instance, current: target.current, ...(target.next ? { next: target.next.pack } : {}), ...(target.websites ? { websites: target.websites } : {}) };
    const leftovers = next ? [] : await takeInLeftovers(files, target.projectPath, target.pack, which);
    const whole = leftovers.length > 0 ? ((await readInstallRecord(files, target.projectPath, target.pack)) ?? record) : record;
    if (leftovers.length > 0) target.log(`[Data Installer] Also uninstalling what is left of ${leftovers.map((r) => `${r.pack.name}@${r.pack.version}`).join(', ')}`);
    const gone = next ? undefined : await removeAgreed(commerce, whole, leftovers, target);
    // Only a clearing hands over what it deletes next; what the SC agreed to lose joins it below.
    const clearing = target.alsoLeaving !== undefined;
    const left = gone?.leaving ?? {};
    const leaving = left.skus || left.coupons ? { alsoLeaving: bothLeaving(left, target.alsoLeaving) } : {};
    const result = await removePack(commerce, files, { ...target, ...leaving, ...(clearing ? { clearing } : {}), ...(next ? { leaveCatalogs: true as const } : {}) });
    if (result.kept.length + result.refused.length > 0) await settleWhatStayed(commerce, files, target);
    // What stayed goes on as the next version's own, so nothing of it was left behind to be said.
    const carried = next !== undefined && result.refused.length === 0 && samePlace(record.target, next.target);
    if (carried) await carryStayed(files, target, next.pack, result.kept);
    return whatItDid(result, { carried, clearing, replacing: target.replacing === true, notDeleted: gone?.refused ?? [] });
}

/** What a removal says and leaves, as the job reports it; what the next version took on is neither said nor left. */
function whatItDid(result: RemovalResult, { carried, clearing, replacing, notDeleted }: { carried: boolean; clearing: boolean; replacing: boolean; notDeleted: readonly PlainText[] }): RecordedRemoval {
    // A clearing (only a clearing hands over `alsoLeaving`) words its own next step: its retry is Clear
    // again, its wipe deletes what the store had first, and its result says what became of the
    // settings put back (`settingsSetBack`). Uninstall, Reset and Delete say all of it (DI-24).
    const kept = carried ? undefined : containersLine(result.kept);
    // DI-25: what the pack did not make, taken out of its catalogs, is said; that it stays, only where nothing deletes it next.
    const detached = detachedLine(result.detached ?? [], clearing);
    const putBack = settingsLine(result.settings, 'Put back');
    const asFound = replacing ? undefined : leftAsFoundLine(result.leftAsFound);
    const lines = [...notDeleted, detached, kept, refusedRemovalsLine(result.refused, 'Uninstalling'), putBack, asFound];
    const putBackWords = clearing ? undefined : settingsPutBackWords(result.settings);
    const scLines = [
        // What the SC agreed to lose and Commerce would not delete (DI-40): the kept line says what stayed for it.
        ...notDeleted,
        ...(detached ? [detached] : []),
        ...(kept ? [kept] : []),
        ...plainRefusedRemovals(result.refused, clearing ? 'Clearing' : 'Uninstalling'),
        ...(putBackWords ? [putBackWords] : []),
        ...(asFound && !clearing ? [asFound] : []),
    ];
    return {
        note: lines.filter(Boolean).join(' ') || undefined,
        scLines,
        ...(detached ? { detached } : {}),
        leftInStore: (result.kept.length > 0 && !carried) || result.refused.length > 0,
        refused: result.refused.length > 0,
        ...(result.keptRoot && !carried ? { keptRoot: result.keptRoot } : {}),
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
 * do not stop it: the note says which, or the next version of the same datapack takes them on.
 *
 * @returns what the removal kept, refused or put back: in one line for the install's note, and a
 *   plain line each for the SC
 */
export async function removeReplacedPack(
    job: ReplacingJob,
    commerce: Parameters<typeof removePack>[0],
    files: RecordFiles,
    target: { projectPath: string; pack: DatapackId; next: NextDatapack; log: (line: string) => void; instance?: string; nameOf?: (id: DatapackId) => string } & AlsoRemoving,
): Promise<Pick<RecordedRemoval, 'note' | 'scLines'>> {
    job.phase = undefined;
    job.replacing = 'processing';
    const progress = (line: string): void => void (job.detail = line);
    const removal = await removeRecordedPack(commerce, files, {
        projectPath: target.projectPath, pack: target.pack, log: target.log, progress,
        instance: target.instance, name: target.nameOf?.(target.pack), replacing: true, next: target.next,
        ...(target.agreed ? { agreed: target.agreed } : {}), ...(target.fresh ? { fresh: target.fresh } : {}),
        ...(target.next.target ? { website: target.next.target.websiteCode } : {}),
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
