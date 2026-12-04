/**
 * The empty datapack a copy into the Data Installer, or a file loaded into it, leaves when nothing
 * landed (DI-30, DI-31).
 *
 * Both create the datapack first and send its data types after. When every type is refused, the empty
 * datapack would stay in a catalog other teams share, and the next try would be refused because one by
 * that name is there. "Copy" below is either of the two.
 *
 * This is the ONLY place Demo Builder deletes from the Data Installer, which has no ownership check, no
 * undo, and a delete that takes the data with it. Owner, 2026-12-03: yes for the copy, "in that case
 * only", and yes for a file load, "same rules". So every one of these has to hold, and anything that
 * can't be told leaves the datapack alone:
 *
 * - THIS copy created it: the store answered `created`, never that it was there.
 * - Nothing landed, and every refusal was the store's own. An answer from in front of it (408, 502 and
 *   up) can come while the write is still going (`unsure`).
 * - The store is asked again, and says it holds none of the types sent and no other.
 *
 * @module features/data-installer/services/emptyInstallerCopy
 */

import type { DataInstallerClient } from './dataInstallerClient';
import type { DatapackStoreWriter } from './datapackStoreWriter';
import type { PackWriteOutcome } from './datapackTransfer';
import type { DatapackId } from '@/types/datapack';

/** The Data Installer, as this reads and writes it, and where the raw reasons go. */
export interface EmptyCopyDeps {
    client: Pick<DataInstallerClient, 'getDatapackDetail' | 'batchGetDataItems'>;
    writer: Pick<DatapackStoreWriter, 'deleteDatapack'>;
    log: (line: string) => void;
}

/** `kept`: the copy put something in it. `removed`: it was empty and is gone. `left`: it may still be there. */
export type EmptyCopyResult = 'kept' | 'removed' | 'left';

/** Whether the store itself says the datapack holds nothing: none of the types sent, and no other. */
async function storeSaysEmpty(
    client: EmptyCopyDeps['client'],
    id: DatapackId,
    sent: string[],
): Promise<boolean> {
    const detail = await client.getDatapackDetail(id);
    if (
        detail.id.name !== id.name ||
        detail.id.version !== id.version ||
        detail.dataTypes.length > 0
    )
        return false;
    // Asked by name as well: an answer that left its list out reads as an empty list.
    const held = await client.batchGetDataItems(id, sent);
    return (
        held.present.length === 0 &&
        held.presentCount === 0 &&
        sent.every((type) => held.missing.includes(type))
    );
}

/**
 * Remove the datapack a copy created in the Data Installer, when the copy put nothing in it.
 *
 * @param deps - the Data Installer's client and writer
 * @param id - the datapack the copy was writing
 * @param outcome - what the copy did (`writePackToStore`)
 * @returns what became of it; never throws
 */
export async function removeEmptyInstallerCopy(
    deps: EmptyCopyDeps,
    id: DatapackId,
    outcome: PackWriteOutcome,
): Promise<EmptyCopyResult> {
    if (outcome.pack !== 'created' || outcome.stored.length > 0) return 'kept';
    const label = `${id.name}@${id.version}`;
    const sent = outcome.failed.map((f) => f.dataType);
    if (sent.length === 0 || outcome.failed.some((f) => f.unsure)) {
        deps.log(
            `${label} was left in the Data Installer: a data type may still have landed in it`,
        );
        return 'left';
    }
    try {
        if (!(await storeSaysEmpty(deps.client, id, sent))) {
            deps.log(
                `${label} was left in the Data Installer: it does not say the datapack is empty`,
            );
            return 'left';
        }
        // It was there a moment ago, so "not found" is no proof that it is gone.
        if ((await deps.writer.deleteDatapack(id)) !== 'deleted') {
            deps.log(`${label} may still be in the Data Installer, empty: the delete did not find it`);
            return 'left';
        }
        deps.log(`Deleted the empty ${label}, just created, from the Data Installer`);
        return 'removed';
    } catch (error) {
        deps.log(
            `${label} may still be in the Data Installer, empty: ${error instanceof Error ? error.message : String(error)}`,
        );
        return 'left';
    }
}
