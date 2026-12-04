/**
 * What moving to another version of a datapack does to its install record (step-07 U1, J9): an update
 * carries it over whole and notes the data types it left on the older version; an uninstall followed
 * by another version's install hands over what stayed in the store. Beside `installRecord.ts`, which owns the
 * record's shape and its file.
 *
 * @module features/data-installer/services/demoBuilderEngine/installRecordUpdate
 */

import { type CreatedObject, InstallRecordError, type RecordFiles, forgetInstallRecord, readInstallRecord, writeInstallRecord } from './installRecord';
import { plainLine, plainName } from '@/core/utils/plainText';
import type { DatapackId } from '@/types/datapack';

const packLabel = (pack: DatapackId): string => `${pack.name}@${pack.version}`;

/**
 * Copy a pack's record onto a newer version of the same pack (step-07 U1, Update): what the older
 * version made, and the fingerprints that say what the SC edited since, become the newer version's,
 * so installing it compares against them. The older record stays: the caller forgets it once the
 * project names the newer version, so the record and the project never disagree. A newer version
 * that already has a record (an update that stopped part way) is not overwritten.
 *
 * @param created - the objects as the newer version's record holds them, when a comparison against it
 *   hashed some afresh from the store (`ChangePreview.rebased`, walk F223); the older record's otherwise
 * @returns whether a record was copied
 */
export async function copyInstallRecord(files: RecordFiles, projectPath: string, from: DatapackId, to: DatapackId, created?: readonly CreatedObject[]): Promise<boolean> {
    if (from.name !== to.name) throw new InstallRecordError(plainLine`${plainName(packLabel(from))} cannot be updated to ${plainName(packLabel(to))}: they are different datapacks.`);
    if ((await readInstallRecord(files, projectPath, to)) !== undefined) return false;
    const record = await readInstallRecord(files, projectPath, from);
    if (!record) return false;
    await writeInstallRecord(files, projectPath, { ...record, pack: { name: to.name, version: to.version }, ...(created ? { created: [...created] } : {}) });
    return true;
}

/**
 * Move a pack's record onto a newer version: copy it (`copyInstallRecord`), then forget the older one.
 * The engine's own carry for an update (`ImportRequest.updates`); the update handler copies first, so
 * here it finds the newer record there and moves nothing.
 *
 * @returns whether a record was moved
 */
export async function carryInstallRecord(files: RecordFiles, projectPath: string, from: DatapackId, to: DatapackId): Promise<boolean> {
    if (!(await copyInstallRecord(files, projectPath, from, to))) return false;
    await forgetInstallRecord(files, projectPath, from);
    return true;
}

/**
 * Hand what a removal left in the store to the version installed next: it is the same datapack's, so
 * that version's install brings it up to date and its removal takes it. Left under the version that
 * went, no project would name the record that lists it, and it would stay in Commerce for good (DI-25).
 *
 * The next version's record starts now, with nothing on an older version. One it already has (an
 * install that stopped part way) keeps its own lines, after what is handed over: that was there first.
 */
export async function carryWhatStayed(files: RecordFiles, projectPath: string, from: DatapackId, to: DatapackId): Promise<void> {
    if (from.name === to.name && from.version === to.version) return;
    const older = await readInstallRecord(files, projectPath, from);
    if (!older) return;
    const own = await readInstallRecord(files, projectPath, to);
    const { behind: _behind, ...rest } = older;
    const handed = (object: CreatedObject): boolean => older.created.some((o) => o.kind === object.kind && o.id === object.id);
    const record = { ...rest, ...own, pack: { name: to.name, version: to.version } };
    await writeInstallRecord(files, projectPath, {
        ...record,
        startedAt: own?.startedAt ?? new Date().toISOString(),
        created: [...older.created, ...(own?.created ?? []).filter((object) => !handed(object))],
    });
    await forgetInstallRecord(files, projectPath, from);
}

/**
 * Add data types to a pack's update note (`behind`): an update job that did not end in success leaves
 * the types it asked for on the note, so the dot stays and Update offers them again.
 */
export async function addUpdateBehind(files: RecordFiles, projectPath: string, pack: DatapackId, types: readonly string[]): Promise<void> {
    const record = await readInstallRecord(files, projectPath, pack);
    if (!record) return;
    const behind = [...new Set([...(record.behind ?? []), ...types])];
    await writeInstallRecord(files, projectPath, { ...record, behind });
}

/**
 * Note on a pack's record the data types an update leaves on the older version (step-07 U1), or
 * clear the note with none. Nothing for a pack with no record.
 */
export async function markUpdateBehind(files: RecordFiles, projectPath: string, pack: DatapackId, types: readonly string[]): Promise<void> {
    const record = await readInstallRecord(files, projectPath, pack);
    if (!record) return;
    const { behind: _was, ...rest } = record;
    await writeInstallRecord(files, projectPath, types.length > 0 ? { ...rest, behind: [...types] } : rest);
}
