/**
 * Can a project's recorded pack be read, and what is installed when it cannot (datapack-engine
 * step 07)?
 *
 * A project file or a copy names a pack by reference. By the time someone creates a project
 * from it, the pack may have gone (its owner deleted it) or never have been readable to them
 * (a library pack only its owner can read). Project creation does not stop: it carries on with
 * the same datapack's newest save (Phase 2: only two saves are kept), else the pack the recorded
 * one was made from, or that pack's newest version, or no sample data,
 * and says which. The Datapacks step shows the same sentence before creation, from the same
 * answer.
 *
 * "Not there" is a 404 from the store holding the pack; the library answers one for a pack it
 * holds no copy of that the caller may see (`get-datapack-metadata`). Any other failure means
 * the store could not be asked, so the pack is left as recorded and the install says what
 * happened.
 *
 * @module features/data-installer/services/recordedPack
 */

import type { DatapackSummary } from '../types';
import type { DataInstallerClient } from './dataInstallerClient';
import { DataInstallerApiError } from './dataInstallerErrors';
import { groupDatapacks, pickDefaultVersion } from './datapackCatalog';
import { PlainError, plain } from '@/core/utils/plainText';
import {
    type DatapackId,
    type DatapackLocation,
    type DatapackStoreName,
    type DatapackWhereabouts,
    type ProjectDatapack,
    type RecordedPackCheck,
    storeOf,
} from '@/types/datapack';

/** HTTP status a store answers for a pack it holds no copy of. */
const NOT_FOUND = 404;

/**
 * A store that cannot be opened, or datapacks that cannot be used here: an old failed-install record
 * can hold these as its reason, so that read keeps them word for word (`installFailure.ts`).
 */
export const LIBRARY_UNAVAILABLE = plain("Demo Builder's datapacks aren't available right now.");
export const INSTALLER_UNREACHABLE = plain('The Data Installer is not reachable.');
export const LIBRARY_UNREACHABLE = plain('The datapack library is not reachable.');
export const LIBRARY_UNREADABLE_HERE = plain('The datapack library cannot be read from here.');
export const DATAPACKS_UNAVAILABLE = plain('Datapacks are not available for this project.');

/** The two reads the check makes, of either store. */
export interface PackReads {
    /** One version's catalog entry. Throws a 404 `DataInstallerApiError` when the store has none. */
    detail(id: DatapackId, store: DatapackStoreName): Promise<DatapackSummary>;
    /** Every version the store lists under a name. */
    versions(name: string, store: DatapackStoreName): Promise<DatapackSummary[]>;
}

/** One store's catalog reads, or a refusal (the handlers' access guard answers this shape). */
export type StoreAccess =
    | { ok: true; client: Pick<DataInstallerClient, 'getDatapackDetail' | 'findDatapacks'> }
    | { ok: false };

/**
 * Both stores' reads over an access guard. A store the guard refuses throws, which every reader
 * of {@link PackReads} takes as "could not ask".
 *
 * @param open - the guard, per store
 */
export function packReadsVia(open: (store: DatapackStoreName) => Promise<StoreAccess>): PackReads {
    const clientOf = async (store: DatapackStoreName) => {
        const access = await open(store);
        if (!access.ok) throw new PlainError(store === 'library' ? LIBRARY_UNAVAILABLE : INSTALLER_UNREACHABLE);
        return access.client;
    };
    return {
        detail: async (id, store) => (await clientOf(store)).getDatapackDetail(id),
        versions: async (name, store) => (await (await clientOf(store)).findDatapacks({ datapackName: name })).items,
    };
}

/** The detail, or `null` when the store says it has none; anything else throws. */
async function find(reads: PackReads, pack: DatapackLocation): Promise<DatapackSummary | null> {
    try {
        return await reads.detail({ name: pack.name, version: pack.version }, storeOf(pack));
    } catch (error) {
        if (error instanceof DataInstallerApiError && error.status === NOT_FOUND) return null;
        throw error;
    }
}

const located = (summary: DatapackSummary, store: DatapackStoreName): ProjectDatapack => ({ ...summary.id, store });

/** The newest version the store lists of a name, or none. */
async function newest(reads: PackReads, origin: DatapackLocation): Promise<DatapackSummary | undefined> {
    const store = storeOf(origin);
    const listed = (await reads.versions(origin.name, store)).filter((row) => row.id.name === origin.name);
    const [group] = groupDatapacks(listed.map((row) => ({ ...row, store })));
    const version = group ? pickDefaultVersion(group) : undefined;
    return group?.versions.find((row) => row.id.version === version);
}

/**
 * The recorded pack and the store that has it. A pack recorded with no store is asked of the Data
 * Installer, as before, then of the library: projects saved before the store was recorded name
 * library versions too (rule 3, no migration), and the answer names the store it was found in.
 */
async function locate(reads: PackReads, recorded: ProjectDatapack): Promise<{ pack: ProjectDatapack; found: DatapackSummary } | null> {
    if (storeOf(recorded) !== 'library') {
        // The datapack store's copy wins, and answers when the Data Installer will not.
        const inLibrary = await find(reads, { ...recorded, store: 'library' }).catch(() => null);
        if (inLibrary) return { pack: { ...recorded, store: 'library' }, found: inLibrary };
    }
    const found = await find(reads, recorded);
    return found ? { pack: recorded, found } : null;
}

/** The same datapack's newest save in the library, readable to the caller, or none. */
async function newestSave(reads: PackReads, recorded: ProjectDatapack): Promise<RecordedPackCheck | undefined> {
    const inLibrary: DatapackLocation = { name: recorded.name, version: recorded.version, store: 'library' };
    const latest = await newest(reads, inLibrary).catch(() => undefined);
    if (!latest) return undefined;
    return { verdict: 'readable', pack: located(latest, 'library'), displayName: latest.displayName, mine: latest.mine === true, shared: latest.shared };
}

/**
 * What the SC reads when the recorded pack is not available to them (walk F237, owner: simple,
 * readable, like an application): the pack never by its code, since the project records no
 * display name for it, and never a version (overview Phase 7).
 */
const UNAVAILABLE = "This project's datapack isn't available to you";
const WITHOUT_DATA = 'The project will be created without sample data.';

/** The pack it was made from, its newest version, or nothing: what a fallback can install. */
async function fallbackFor(reads: PackReads, recorded: ProjectDatapack): Promise<RecordedPackCheck> {
    const origin = recorded.origin;
    if (!origin) return { verdict: 'none', note: `${UNAVAILABLE}. ${WITHOUT_DATA}` };
    const same = await find(reads, origin);
    if (same) {
        return {
            verdict: 'fallback',
            pack: located(same, storeOf(origin)),
            displayName: same.displayName,
            note: `${UNAVAILABLE}. You can use ${same.displayName}, the datapack it was made from, without the changes made to it.`,
        };
    }
    const latest = await newest(reads, origin);
    if (!latest) {
        return { verdict: 'none', note: `${UNAVAILABLE}, and neither is the one it was made from. ${WITHOUT_DATA}` };
    }
    return {
        verdict: 'fallback',
        pack: located(latest, storeOf(origin)),
        displayName: latest.displayName,
        note: `${UNAVAILABLE}. You can use the newest ${latest.displayName}, the datapack it was made from, without the changes made to it.`,
    };
}

/**
 * Check a recorded pack, and say what creation installs.
 *
 * @param reads - the two stores' reads
 * @param recorded - the pack the project records
 */
export async function checkRecordedPack(reads: PackReads, recorded: ProjectDatapack): Promise<RecordedPackCheck> {
    try {
        const located = await locate(reads, recorded);
        if (located) {
            return {
                verdict: 'readable',
                pack: located.pack,
                displayName: located.found.displayName,
                mine: located.found.mine === true,
                shared: located.found.shared,
            };
        }
        // A datapack is always its latest save (D3) and only two are kept (Phase 2), so a save that
        // has gone is the same datapack's newest save: the changes are in it.
        const latest = await newestSave(reads, recorded);
        if (latest) return latest;
        return await fallbackFor(reads, recorded);
    } catch {
        return { verdict: 'unknown' };
    }
}


/**
 * Ask both stores for a pack by name AND version: the store it records first, then the other,
 * since a pack saved before the store was recorded may be a library version.
 *
 * @returns where it is, with the store's name for it when found, or undefined when a store could
 *   not be asked and none had it
 */
export async function availabilityOf(reads: PackReads, pack: DatapackLocation): Promise<DatapackWhereabouts | undefined> {
    const first = storeOf(pack);
    const stores: DatapackStoreName[] = [first, first === 'library' ? 'installer' : 'library'];
    let unasked = false;
    for (const store of stores) {
        try {
            const found = await find(reads, { name: pack.name, version: pack.version, store });
            if (!found) continue;
            const { displayName } = found;
            if (store === 'installer') return { where: 'installer', displayName };
            return { where: found.shared ? 'library-shared' : 'library-yours-only', displayName };
        } catch {
            unasked = true;
        }
    }
    return unasked ? undefined : { where: 'missing' };
}
