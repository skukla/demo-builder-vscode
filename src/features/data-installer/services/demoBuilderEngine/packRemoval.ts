/**
 * Take a whole pack back out, from its install record (DI-5; installing one is `runPack.ts`).
 *
 * It walks the record in reverse, dropping each object from it as it goes, so a removal that stops
 * part way can be run again; the record goes once it is empty. Store configuration is put back first.
 *
 * @module features/data-installer/services/demoBuilderEngine/packRemoval
 */

import { type KeptRootStep, PREPARING_UNINSTALL } from '../../types';
import type { AlsoLeaving } from '../importRequest';
import { adoptedCounts, type CountsByKind, isAdopted, leaveAdopted, madeByEngine } from './adoptedObjects';
import { type DetachedFrom, detachFromCatalogs, detachedSaid, planDetach } from './catalogDetach';
import { type CreatedObject, type InstallRecord, type InstallRecorder, type RecordFiles, forgetInstallRecord, openInstallRecord, readInstallRecord, removalOrder } from './installRecord';
import { jobClock } from './jobClock';
import { type SettingsDone, newCatalogSession } from './kindContext';
import { keptRootStep } from './packRootStep';
import { settlePending } from './pendingFinders';
import { productLookups } from './productLookups';
import { removalCounter } from './removalProgress';
import { type RefusedRemoval, takeBackAll } from './removalRuns';
import { type KeptContainer, type RemovalAccess, decideRemovals } from './removers';
import { INSTALLABLE_KINDS } from './runPack';
import { STORE_CONFIG_KIND, putBackSettings } from './storeConfigKind';
import { READABLE_KINDS, packKindOf, readCopies } from './storeCopies';
import type { DatapackId } from '@/types/datapack';

/** What a removal did. */
export interface RemovalResult {
    /** Objects taken back. */
    removed: number;
    /** True when the pack had no record: this engine never installed it here. */
    noRecord: boolean;
    /**
     * Containers the pack made that were kept because they hold what the engine did not make
     * (step 05). They stay on the record, so a later removal takes them once they are empty.
     */
    kept: KeptContainer[];
    /** What putting the pack's store configuration back did (step 09), when it had any. */
    settings?: SettingsDone;
    /** The kept root's Admin step, when a store shows the pack's root (step 12). */
    keptRoot?: KeptRootStep;
    /** What Commerce would not take back: still in the store and on the record. */
    refused: RefusedRemoval[];
    /** What the store had before the datapack, left there, by data type (DI-20); absent when none. */
    leftAsFound?: CountsByKind;
    /** What the pack did not make, taken out of its shared catalogs and left in the store (DI-25); absent when none. */
    detached?: DetachedFrom[];
}

/**
 * What a removal of this record takes, by pack kind in install order: what it lists, and what it is
 * waiting to hear about, since a create that landed unanswered goes too. Read by the confirm and by
 * the removal's own job, so a removal says what it does whatever an install was asked for.
 */
export function kindsOnRecord(record: Pick<InstallRecord, 'created' | 'pending'>): string[] {
    const kinds = new Set([...record.created, ...(record.pending ?? [])].map((object) => packKindOf(object.kind)));
    return [...INSTALLABLE_KINDS.filter((kind) => kinds.has(kind)), ...[...kinds].filter((kind) => !INSTALLABLE_KINDS.includes(kind))];
}

/**
 * What the store had before the datapack and has still (DI-43): one deleted since is not left by this
 * removal, so its line does not count it. A kind that cannot be read back, or a read that fails, counts
 * as there: unread is not proof it went.
 */
async function stillInStore(commerce: RemovalAccess, recorder: InstallRecorder, log: (line: string) => void): Promise<CreatedObject[]> {
    const adopted = recorder.created.filter(isAdopted);
    const ctx = { ...commerce, recorder, session: newCatalogSession(), log };
    const lookups = productLookups(ctx);
    const kept: CreatedObject[] = [];
    for (const kind of new Set(adopted.map((o) => o.kind))) {
        const ofKind = adopted.filter((o) => o.kind === kind);
        const copies = READABLE_KINDS.includes(kind) ? await readCopies(ctx, lookups, kind, ofKind).catch(() => undefined) : undefined;
        kept.push(...(copies ? ofKind.filter((o) => copies.has(o.id)) : ofKind));
    }
    return kept;
}

/**
 * Take back everything the record lists, newest first, dropping each from the record as it
 * goes; keep a container that holds what the engine did not make, and what stays with it
 * (`decideRemovals`, which decides all of it before the first write); delete the record once it
 * is empty. What is kept stays on the record, so the project still names the pack
 * (`leftInStore`, `importJobWatch.ts`).
 *
 * @param target.clearing - a wipe runs right after (Clear Demo Data, Clear Commerce Instance)
 * @param target.replacing - another datapack installs right after, and says nothing of what was left
 * @param target.leaveCatalogs - take nothing of the SC's out of its shared catalogs first: one that holds
 *   their things stays (another version of the same datapack installs next, `engineRemoval.ts`)
 * @throws Error naming the object when Commerce refuses one; what was taken back stays off the
 *   record, so running it again carries on from there
 */
export async function removePack(
    commerce: RemovalAccess,
    files: RecordFiles,
    target: { projectPath: string; pack: DatapackId; log?: (line: string) => void; progress?: (line: string) => void; alsoLeaving?: AlsoLeaving; clearing?: true; leaveCatalogs?: true; replacing?: boolean },
): Promise<RemovalResult> {
    const record = await readInstallRecord(files, target.projectPath, target.pack);
    if (!record) return { removed: 0, noRecord: true, kept: [], refused: [] };
    const recorder = await openInstallRecord(files, target.projectPath, target.pack, () => record.startedAt);
    const took = jobClock(target.log ?? (() => undefined), `Removal of ${target.pack.name}`);
    // Walk F161: the first stretch reads Commerce, and says so, before anything is taken back.
    target.progress?.(PREPARING_UNINSTALL);
    // Step 14 item 1: a create that landed unanswered is taken back too; one that never did costs nothing.
    await settlePending(commerce.get, recorder, () => undefined);
    took('settled what an earlier run left half made');
    // What the store had before stays there (walk F187), counted for the SC (DI-20). It stays on the record while
    // part of the pack does, or a later question would offer it as the SC's (DI-40); not before a clearing's
    // wipe, which deletes it.
    // DI-43: what of it was deleted since is not counted. Before a wipe, which deletes it, or a replacing install, which
    // says nothing of it, it is counted from the record as before, with no reads.
    const unsaid = target.clearing || target.replacing === true;
    const leftAsFound = adoptedCounts(unsaid ? recorder.created : await stillInStore(commerce, recorder, target.log ?? (() => undefined)));
    const created = target.clearing ? await leaveAdopted(recorder, [...recorder.created]) : madeByEngine(recorder.created);
    // Settings first: they went in last. Each leaves the record once put back or kept.
    const settingObjects = created.filter((o) => o.kind === STORE_CONFIG_KIND);
    const settings = settingObjects.length > 0 ? await putBackSettings(commerce, settingObjects, (o) => recorder.drop(o)) : undefined;
    const leaving = target.alsoLeaving ? { alsoLeaving: target.alsoLeaving } : {};
    // DI-25: what the pack did not make leaves a shared catalog first, but only one that then goes; it stays.
    const ordered = removalOrder({ ...record, created: [...created] }).filter((o) => o.kind !== STORE_CONFIG_KIND);
    const logged = target.log ?? (() => undefined);
    const plans = target.leaveCatalogs ? [] : await planDetach(commerce.get, ordered, target.alsoLeaving, logged);
    const outs = await detachFromCatalogs(commerce, plans, logged);
    const { take, kept } = await decideRemovals(commerce.get, ordered, leaving);
    // rejected-words: not on screen (a log line)
    took(`decided what to take back: ${take.length} objects, ${kept.length} kept`);
    // In the record's order, with as few calls as Commerce allows (`removalRuns.ts`).
    let taken = 0;
    // How far it has got, by data type (walk F161): "1,200 of 2,046 products".
    const counter = removalCounter(take, target.progress);
    counter.begin();
    const said = (objects: readonly CreatedObject[]) => {
        taken += objects.length;
        counter.said(objects);
    };
    const refused = await takeBackAll({ ...commerce, log: target.log, deleted: counter.deleted }, recorder, take, said);
    // DI-25: what the line says, from what stayed: a pack category or product kept or refused stays too.
    const detached = detachedSaid(outs, (kind, id) => recorder.created.some((o) => o.kind === kind && o.id === id));
    // DI-20: "everything" only when nothing was refused.
    // rejected-words: not on screen (a log line)
    took(refused.length === 0 ? 'took everything back' : `took back ${taken}, Commerce refused ${refused.length}`);
    if (kept.length === 0 && refused.length === 0) await forgetInstallRecord(files, target.projectPath, target.pack);
    const keptRoot = await keptRootStep(commerce.get, kept, record.rootStep?.storeRootId);
    const removed = taken + settingObjects.length;
    return {
        removed, noRecord: false, kept, refused, ...(detached.length > 0 ? { detached } : {}),
        ...(settings ? { settings } : {}), ...(keptRoot ? { keptRoot } : {}), ...(leftAsFound ? { leftAsFound } : {}),
    };
}
