/**
 * Move a whole pack between a store and a datapack file.
 *
 * Reading uses the catalog client the panel already uses (`get-datapack-metadata`,
 * then `get-data-item` per type); writing uses {@link DatapackStoreWriter}. Both
 * work against either store, so this module never asks which one it is talking to.
 * The file itself is {@link buildDatapackZip} / {@link readDatapackZip}.
 *
 * @module features/data-installer/services/datapackTransfer
 */

import { nounsOf } from '../plainFailure';
import type { DataInstallerClient } from './dataInstallerClient';
import { DataInstallerApiError } from './dataInstallerErrors';
import type { DatapackStoreWriter } from './datapackStoreWriter';
import type { DatapackFile } from './datapackZip';
import { withoutCredentials } from './packCredentials';
import { plain, PlainError, plainLine, plainName, type PlainText } from '@/core/utils/plainText';
import type { DatapackId, DatapackStoreName } from '@/types/datapack';

/** A pack that cannot be saved as it stands, in words an SC can act on. */
export class DatapackTransferError extends PlainError {
    /**
     * @param exists - the pack is already in the store: a caller that can offer Keep Both says so
     * @param raw - raw text behind it, for the log
     */
    constructor(said: PlainText, readonly exists = false, raw?: string) {
        super(said, raw);
        this.name = 'DatapackTransferError';
    }
}

/** Data types as an SC reads them: "products, categories", never their codes. */
const typeNames = (dataTypes: readonly string[]): PlainText =>
    nounsOf(dataTypes);

/** How to read a pack: all of it unless some data types are named. */
export interface ReadPackOptions {
    /** Read only these data types, in this order. Each must be one the pack holds. */
    dataTypes?: string[];
    /** When it was read (injected for tests). */
    now?: () => Date;
}

/**
 * Read a pack and every data type it holds, or only the ones named.
 *
 * Naming types is how a pack with one item the store cannot return (the Data Installer answers 400
 * for an item too large to send) can still be saved without it.
 *
 * @param client - A catalog client on the store to read from
 * @param id - The pack
 * @param source - Which store that is, recorded in the file
 * @param opts - Which data types to read, and the clock
 * @throws DatapackTransferError when the pack holds nothing, a named type is not in it, or a type's
 *   rows do not parse
 */
export async function readPackFromStore(
    client: Pick<DataInstallerClient, 'getDatapackDetail' | 'getDataItem'>,
    id: DatapackId,
    source: DatapackStoreName,
    opts: ReadPackOptions = {},
): Promise<DatapackFile> {
    const detail = await client.getDatapackDetail(id);
    if (detail.dataTypes.length === 0) {
        throw new DatapackTransferError(
            plainLine`${plainName(id.name)}@${plainName(id.version)} holds no data yet, so there is nothing to save.`,
        );
    }
    const wanted = typesToRead(id, detail.dataTypes, opts.dataTypes);
    const items: DatapackFile['items'] = [];
    for (const dataType of wanted) {
        const item = await client.getDataItem(id, dataType);
        if (item.records === undefined) {
            throw new DatapackTransferError(
                plainLine`The stored ${typeNames([dataType])} rows of ${plainName(id.name)}@${plainName(id.version)} are not valid JSON, so the datapack cannot be saved.`,
                false,
                `The stored ${dataType} rows of ${id.name}@${id.version} are not valid JSON, so the datapack cannot be saved.`,
            );
        }
        items.push({ dataType, records: item.records });
    }
    return {
        id: detail.id,
        displayName: detail.displayName,
        ...(detail.description ? { description: detail.description } : {}),
        items,
        source,
        exportedAt: (opts.now ?? (() => new Date()))().toISOString(),
    };
}

/** The named types, refused when one is not in the pack; every type when none are named. */
function typesToRead(id: DatapackId, held: string[], named: string[] | undefined): string[] {
    if (named === undefined) return held;
    if (named.length === 0) {
        throw new DatapackTransferError(plain('Name at least one data type to save, or leave dataTypes out to save them all.'));
    }
    const missing = named.filter((dataType) => !held.includes(dataType));
    if (missing.length > 0) {
        throw new DatapackTransferError(
            plainLine`${plainName(id.name)}@${plainName(id.version)} holds no ${typeNames(missing)}. It holds ${typeNames(held)}.`,
            false,
            `${id.name}@${id.version} holds no ${missing.join(', ')}. It holds ${held.join(', ')}.`,
        );
    }
    return named;
}

/** What a write into a store did. */
export interface PackWriteOutcome {
    /** `created` a new pack, or `updated` one that was there. */
    pack: 'created' | 'updated';
    stored: string[];
    /**
     * Each type the store refused: `reason` in the store's words; `shown` when Demo Builder can say why
     * plainly; `unsure` when the answer does not prove the type did not land.
     */
    failed: Array<{ dataType: string; reason: string; shown?: PlainText; unsure?: true }>;
}

/** A store's answer to a list too large for one request (HTTP 413), in plain words. */
const TOO_LARGE_FOR_ONE_REQUEST = plain("It's too large to send in one request.");
const PAYLOAD_TOO_LARGE = 413;

/**
 * An answer from in front of the store, not from it: a request timeout, or a gateway that gave up
 * waiting. The write behind it can still finish.
 */
const REQUEST_TIMEOUT = 408;
const BAD_GATEWAY = 502;
const mayStillLand = (status: number): boolean => status === REQUEST_TIMEOUT || status >= BAD_GATEWAY;

/**
 * Whether an error that ended a write can leave the pack in the store: a dropped connection, or an
 * answer from in front of it. Not the store's own refusal, which ends a write only at the create.
 */
export const packMayBeLeft = (error: unknown): boolean =>
    !(error instanceof DataInstallerApiError) || mayStillLand(error.status);

/**
 * Write a pack into a store.
 *
 * An existing pack with the same name and version is refused unless `update` is set; `shared`
 * creates it shared, as a save into a shared pack must be (Phase 2);
 * then the types this file carries replace the stored ones and the rest are left as
 * they are. Each type is its own request: one the store refuses is reported by name, and the
 * others still land.
 *
 * @throws DatapackTransferError when the pack exists and `update` is not set, or a type is too large
 *   for that store (`DatapackStoreWriter.oversized`), before anything is written
 */
export async function writePackToStore(
    writer: Pick<DatapackStoreWriter, 'createDatapack' | 'addDataItem'> & Partial<Pick<DatapackStoreWriter, 'oversized'>>,
    pack: DatapackFile,
    opts: { update?: boolean; shared?: boolean } = {},
): Promise<PackWriteOutcome> {
    // Before anything is written: a type the store cannot take would leave half a pack behind.
    const tooLarge = writer.oversized?.(pack.items) ?? [];
    if (tooLarge.length > 0) {
        const verb = tooLarge.length === 1 ? plain('is') : plain('are');
        throw new DatapackTransferError(
            plainLine`${typeNames(tooLarge)} ${verb} too large to send to that store, so nothing was written. Demo Builder's datapack store takes large data types in parts; the Data Installer does not.`,
            false,
            `${tooLarge.join(', ')} ${tooLarge.length === 1 ? 'is' : 'are'} too large to send to that store, so nothing was written.`,
        );
    }
    const created = await writer.createDatapack({
        id: pack.id,
        displayName: pack.displayName,
        ...(pack.description ? { description: pack.description } : {}),
        ...(opts.shared ? { shared: true } : {}),
    });
    if (created === 'exists' && !opts.update) {
        throw new DatapackTransferError(
            plainLine`${plainName(pack.id.name)}@${plainName(pack.id.version)} already exists in that store. Load it with update to replace the data types this file carries, or change the version.`,
            true,
        );
    }
    const outcome: PackWriteOutcome = {
        pack: created === 'created' ? 'created' : 'updated',
        stored: [],
        failed: [],
    };
    for (const item of pack.items) {
        try {
            // Never a customer password into a store, whichever store (step 08).
            await writer.addDataItem(pack.id, item.dataType, withoutCredentials(item.dataType, item.records));
            outcome.stored.push(item.dataType);
        } catch (error) {
            if (!(error instanceof DataInstallerApiError)) throw error;
            const shown = error.status === PAYLOAD_TOO_LARGE ? { shown: TOO_LARGE_FOR_ONE_REQUEST } : {};
            const unsure = mayStillLand(error.status) ? { unsure: true as const } : {};
            outcome.failed.push({ dataType: item.dataType, reason: error.message, ...shown, ...unsure });
        }
    }
    return outcome;
}
