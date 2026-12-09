/**
 * What moving to another version of a datapack does to its install record (step-07 U1, J9): an update
 * carries it over whole and notes the data types it left on the older version; an uninstall followed
 * by another version's install hands over what stayed in the store. And what an earlier, different datapack
 * left in the store joins the record the next uninstall goes by (DI-40). Beside `installRecord.ts`, which owns
 * the record's shape and its file.
 *
 * @module features/data-installer/services/demoBuilderEngine/installRecordUpdate
 */

import { deriveImportInstance } from '../importInstance';
import { onAnotherInstance } from '../instanceKey';
import { isAdopted, madeByEngine } from './adoptedObjects';
import { type CreatedObject, type InstallRecord, InstallRecordError, type RecordFiles, forgetInstallRecord, readInstallRecord, readProjectRecords, writeInstallRecord } from './installRecord';
import { plainLine, plainName } from '@/core/utils/plainText';
import type { Project } from '@/types/base';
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
 * An older record's lines taken onto another: what the older one lists was there first, so it comes first,
 * and is the older one's where both list it. Everything else is the newer one's, and so is what it made itself
 * though the older one found it in the store: that one went, and this is another (DI-40).
 */
function withOlder(older: InstallRecord, own: InstallRecord): InstallRecord {
    const listed = (created: readonly CreatedObject[], object: CreatedObject): boolean => created.some((o) => o.kind === object.kind && o.id === object.id);
    const made = madeByEngine(own.created);
    const first = older.created.filter((object) => !isAdopted(object) || !listed(made, object));
    const pending = [...(older.pending ?? []), ...(own.pending ?? [])];
    return { ...own, created: [...first, ...own.created.filter((object) => !listed(first, object))], ...(pending.length > 0 ? { pending } : {}) };
}

/** Which of the project's other records an uninstall of this pack takes with it. */
export interface Leftovers {
    /** The Commerce instance the project is on: a record from another one is left alone. */
    instance?: string;
    /** The datapack the project names now: never left over, whichever of its records is uninstalled by name. */
    current?: DatapackId;
    /** The datapack that installs next, whose own record (an install that stopped part way) is not a leftover. */
    next?: DatapackId;
    /** Only records on these websites, or on none said (Clear Commerce Instance clears no others). */
    websites?: readonly string[];
}

/** The same for a project as it stands. */
export function leftoversOf({ componentConfigs, datapack }: Pick<Project, 'componentConfigs' | 'datapack'>, next?: DatapackId): Leftovers {
    const instance = deriveImportInstance(componentConfigs);
    const current = datapack && { name: datapack.name, version: datapack.version };
    return { ...(instance ? { instance } : {}), ...(current ? { current } : {}), ...(next ? { next } : {}) };
}

/**
 * The records earlier datapacks left in this project, newest first (DI-40): a switch to a different datapack
 * keeps what holds the SC's things on the old one's record, and no project names that record any more. One
 * that cannot be read stops none of this: the uninstall goes by its own record, as before.
 */
export async function leftoverRecords(files: RecordFiles, projectPath: string, pack: DatapackId, { instance, current, next, websites }: Leftovers = {}): Promise<InstallRecord[]> {
    const isOne = (record: InstallRecord, id: DatapackId | undefined): boolean => record.pack.name === id?.name && record.pack.version === id.version;
    const here = ({ target }: InstallRecord): boolean => !websites || !target || websites.includes(target.websiteCode);
    const all = await readProjectRecords(files, projectPath).catch((): InstallRecord[] => []);
    return all
        .filter((record) => ![pack, current, next].some((id) => isOne(record, id)) && !onAnotherInstance(record.instance, instance) && here(record))
        .sort((a, b) => b.startedAt.localeCompare(a.startedAt));
}

/** The websites these records are on, each once; `own` for one from before that was kept. */
export const removalWebsites = (records: readonly InstallRecord[], own: string | undefined): string[] => [...new Set(records.flatMap((r) => r.target?.websiteCode ?? own ?? []))];

/** What an uninstall of this pack goes by: its record, with what earlier datapacks left in the store. Writes nothing. */
export async function readRemovalRecord(files: RecordFiles, projectPath: string, pack: DatapackId, which?: Leftovers): Promise<InstallRecord | undefined> {
    const own = await readInstallRecord(files, projectPath, pack);
    if (!own) return undefined;
    return (await leftoverRecords(files, projectPath, pack, which)).reduce((record, older) => withOlder(older, record), own);
}

/**
 * The same, on disk: the pack's record takes in the leftovers and theirs are forgotten, so this uninstall
 * finishes them, and what still stays is on the one record the project names.
 */
export async function takeInLeftovers(files: RecordFiles, projectPath: string, pack: DatapackId, which?: Leftovers): Promise<InstallRecord[]> {
    const leftovers = await leftoverRecords(files, projectPath, pack, which);
    const record = leftovers.length > 0 ? await readRemovalRecord(files, projectPath, pack, which) : undefined;
    if (!record) return [];
    await writeInstallRecord(files, projectPath, record);
    for (const older of leftovers) await forgetInstallRecord(files, projectPath, older.pack);
    return leftovers;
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
    const pack = { name: to.name, version: to.version };
    const next = { ...rest, startedAt: new Date().toISOString(), created: [], pending: undefined, ...own, pack };
    await writeInstallRecord(files, projectPath, withOlder(older, next));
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
