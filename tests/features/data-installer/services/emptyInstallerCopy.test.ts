/**
 * The one delete Demo Builder sends to the Data Installer (DI-30): the empty datapack a copy created,
 * when nothing landed in it. The catalog is shared and a delete takes the data with it and cannot be
 * undone, so most of these hold that it is NOT sent: for a datapack that was there before, one that
 * holds anything, and one nobody can tell about.
 */

import { DataInstallerApiError } from '@/features/data-installer/services/dataInstallerErrors';
import type { PackWriteOutcome } from '@/features/data-installer/services/datapackTransfer';
import {
    removeEmptyInstallerCopy,
    type EmptyCopyDeps,
} from '@/features/data-installer/services/emptyInstallerCopy';
import type { DataItemInventory, DatapackDetail } from '@/features/data-installer/types';

const ID = { name: 'tailspin', version: 'v1' };
const EMPTY: DatapackDetail = {
    id: ID,
    displayName: 'Tailspin B2B',
    shared: false,
    dataTypes: [],
    art: {},
};
const HOLDS_NONE: DataItemInventory = {
    present: [],
    missing: ['categories', 'products'],
    presentCount: 0,
    missingCount: 2,
    requestedCount: 2,
};
const NOTHING_LANDED: PackWriteOutcome = {
    pack: 'created',
    stored: [],
    failed: [
        { dataType: 'categories', reason: 'categories: the library refused it (HTTP 400)' },
        { dataType: 'products', reason: 'products: the library refused it (HTTP 500)' },
    ],
};

const getDatapackDetail = jest.fn<Promise<DatapackDetail>, [typeof ID]>();
const batchGetDataItems = jest.fn<Promise<DataItemInventory>, [typeof ID, string[], boolean?]>();
const deleteDatapack = jest.fn<Promise<'deleted' | 'not-found'>, [typeof ID]>();
const deps: EmptyCopyDeps = {
    client: { getDatapackDetail, batchGetDataItems },
    writer: { deleteDatapack },
    log: jest.fn(),
};

beforeEach(() => {
    jest.resetAllMocks();
    getDatapackDetail.mockResolvedValue(EMPTY);
    batchGetDataItems.mockResolvedValue(HOLDS_NONE);
    deleteDatapack.mockResolvedValue('deleted');
});

it('deletes the datapack this copy created when the store says it holds nothing, and only that one', async () => {
    expect(await removeEmptyInstallerCopy(deps, ID, NOTHING_LANDED)).toBe('removed');

    expect(getDatapackDetail).toHaveBeenCalledWith(ID);
    expect(batchGetDataItems).toHaveBeenCalledWith(ID, ['categories', 'products']);
    expect(deleteDatapack.mock.calls).toEqual([[ID]]);
});

describe('deletes nothing that was there before', () => {
    it('a datapack this copy did not create, whatever the store says it holds', async () => {
        expect(
            await removeEmptyInstallerCopy(deps, ID, { ...NOTHING_LANDED, pack: 'updated' })
        ).toBe('kept');

        expect(getDatapackDetail).not.toHaveBeenCalled();
        expect(deleteDatapack).not.toHaveBeenCalled();
    });
});

describe('deletes nothing that holds data', () => {
    it('a datapack something landed in', async () => {
        expect(
            await removeEmptyInstallerCopy(deps, ID, {
                ...NOTHING_LANDED,
                stored: ['customer_groups'],
            })
        ).toBe('kept');

        expect(getDatapackDetail).not.toHaveBeenCalled();
        expect(deleteDatapack).not.toHaveBeenCalled();
    });

    it('a datapack the store says holds a type this copy did not send', async () => {
        getDatapackDetail.mockResolvedValue({ ...EMPTY, dataTypes: ['coupons'] });

        expect(await removeEmptyInstallerCopy(deps, ID, NOTHING_LANDED)).toBe('left');
        expect(deleteDatapack).not.toHaveBeenCalled();
    });

    it('a datapack holding a type the store said it refused', async () => {
        batchGetDataItems.mockResolvedValue({
            present: ['products'],
            missing: ['categories'],
            presentCount: 1,
            missingCount: 1,
            requestedCount: 2,
        });

        expect(await removeEmptyInstallerCopy(deps, ID, NOTHING_LANDED)).toBe('left');
        expect(deleteDatapack).not.toHaveBeenCalled();
    });
});

describe('deletes nothing when it cannot tell', () => {
    it.each<[string, () => void]>([
        [
            'the datapack cannot be read',
            () =>
                getDatapackDetail.mockRejectedValue(
                    new DataInstallerApiError('HTTP 500', 500, 'get-datapack-metadata')
                ),
        ],
        [
            'what it holds cannot be read',
            () => batchGetDataItems.mockRejectedValue(new TypeError('network down')),
        ],
        [
            'the store answers for another datapack',
            () =>
                getDatapackDetail.mockResolvedValue({
                    ...EMPTY,
                    id: { name: 'tailspin', version: 'v2' },
                }),
        ],
        [
            'the answer names none of the types asked about',
            () =>
                batchGetDataItems.mockResolvedValue({
                    present: [],
                    missing: [],
                    presentCount: 0,
                    missingCount: 0,
                    requestedCount: 0,
                }),
        ],
        [
            'the answer leaves one type out',
            () =>
                batchGetDataItems.mockResolvedValue({
                    ...HOLDS_NONE,
                    missing: ['categories'],
                    missingCount: 1,
                }),
        ],
        [
            'the count says something is there',
            () => batchGetDataItems.mockResolvedValue({ ...HOLDS_NONE, presentCount: 1 }),
        ],
    ])('%s', async (_why, arrange) => {
        arrange();

        expect(await removeEmptyInstallerCopy(deps, ID, NOTHING_LANDED)).toBe('left');
        expect(deleteDatapack).not.toHaveBeenCalled();
    });

    it('one type may still land, though the store reads empty now', async () => {
        const outcome: PackWriteOutcome = {
            ...NOTHING_LANDED,
            failed: [
                NOTHING_LANDED.failed[0],
                { dataType: 'products', reason: 'products: HTTP 504', unsure: true },
            ],
        };

        expect(await removeEmptyInstallerCopy(deps, ID, outcome)).toBe('left');
        expect(deleteDatapack).not.toHaveBeenCalled();
    });

    it('nothing was sent, so nothing can be asked about', async () => {
        expect(await removeEmptyInstallerCopy(deps, ID, { ...NOTHING_LANDED, failed: [] })).toBe(
            'left'
        );
        expect(deleteDatapack).not.toHaveBeenCalled();
    });
});

it('a delete that did not find it is no proof it is gone', async () => {
    deleteDatapack.mockResolvedValue('not-found');

    expect(await removeEmptyInstallerCopy(deps, ID, NOTHING_LANDED)).toBe('left');
});

it('a delete that fails leaves the copy answered, and says the datapack may still be there', async () => {
    deleteDatapack.mockRejectedValue(new DataInstallerApiError('HTTP 403', 403, 'delete-datapack'));

    expect(await removeEmptyInstallerCopy(deps, ID, NOTHING_LANDED)).toBe('left');
});
