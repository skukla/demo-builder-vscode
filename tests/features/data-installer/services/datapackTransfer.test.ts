/**
 * Moving a whole pack between a store and a file: what is read, what is written,
 * and what happens when one type is refused.
 */

import { DataInstallerApiError } from '@/features/data-installer/services/dataInstallerErrors';
import {
    DatapackTransferError,
    readPackFromStore,
    writePackToStore,
} from '@/features/data-installer/services/datapackTransfer';
import type { DatapackFile } from '@/features/data-installer/services/datapackZip';
import { BODEA_CUSTOMER_ROWS, TEST_PASSWORD } from '../../../helpers/commerceB2bFixtures';
import type { DataItem, DatapackDetail } from '@/features/data-installer/types';

const ID = { name: 'tailspin', version: 'v1' };
const DETAIL: DatapackDetail = {
    id: ID,
    displayName: 'Tailspin B2B',
    description: 'Signs',
    shared: true,
    dataTypes: ['categories', 'customer_groups'],
    art: {},
};
const ROWS: Record<string, unknown> = {
    categories: [{ category: { name: 'Signs' } }],
    customer_groups: [{ customer_group: { code: 'Northgate' } }],
};

function client(detail: DatapackDetail = DETAIL, items: Record<string, DataItem> = {}) {
    return {
        getDatapackDetail: jest.fn().mockResolvedValue(detail),
        getDataItem: jest.fn(
            async (_id: unknown, dataType: string) =>
                items[dataType] ?? { dataType, records: ROWS[dataType] }
        ),
    };
}

describe('readPackFromStore', () => {
    it('reads the detail, then each type the pack lists, and records where it came from', async () => {
        const c = client();

        const pack = await readPackFromStore(c, ID, 'library', {
            now: () => new Date('2026-10-01T12:00:00Z'),
        });

        expect(c.getDatapackDetail).toHaveBeenCalledWith(ID);
        expect(c.getDataItem.mock.calls).toEqual([
            [ID, 'categories'],
            [ID, 'customer_groups'],
        ]);
        expect(pack).toEqual({
            id: ID,
            displayName: 'Tailspin B2B',
            description: 'Signs',
            items: [
                { dataType: 'categories', records: ROWS.categories },
                { dataType: 'customer_groups', records: ROWS.customer_groups },
            ],
            source: 'library',
            exportedAt: '2026-10-01T12:00:00.000Z',
        });
    });

    it('refuses a pack that holds no data yet', async () => {
        await expect(
            readPackFromStore(client({ ...DETAIL, dataTypes: [] }), ID, 'installer')
        ).rejects.toThrow(/holds no data yet/);
    });

    it('reads only the named types, leaving the rest unasked', async () => {
        const c = client();

        const pack = await readPackFromStore(c, ID, 'installer', { dataTypes: ['customer_groups'] });

        expect(c.getDataItem.mock.calls).toEqual([[ID, 'customer_groups']]);
        expect(pack.items.map((i) => i.dataType)).toStrictEqual(['customer_groups']);
    });

    it('refuses a named type the pack does not hold, naming what it does hold', async () => {
        const c = client();

        await expect(
            readPackFromStore(c, ID, 'installer', { dataTypes: ['customer_groups', 'product_export'] })
        ).rejects.toThrow('holds no product_export. It holds categories, customer_groups.');
        expect(c.getDataItem).not.toHaveBeenCalled();
    });

    it('refuses an empty list of types rather than saving an empty pack', async () => {
        await expect(
            readPackFromStore(client(), ID, 'installer', { dataTypes: [] })
        ).rejects.toThrow(/Name at least one data type/);
    });

    it('refuses a pack whose stored rows do not parse, naming the type', async () => {
        const c = client(DETAIL, {
            customer_groups: { dataType: 'customer_groups', rawData: '{bad' },
        });

        await expect(readPackFromStore(c, ID, 'installer')).rejects.toThrow(DatapackTransferError);
        await expect(readPackFromStore(c, ID, 'installer')).rejects.toThrow(/customer_groups rows/);
    });
});

describe('writePackToStore', () => {
    const PACK: DatapackFile = {
        id: ID,
        displayName: 'Tailspin B2B',
        description: 'Signs',
        items: [
            { dataType: 'categories', records: ROWS.categories },
            { dataType: 'products', records: [] },
            { dataType: 'customer_groups', records: ROWS.customer_groups },
        ],
    };

    function writer(created: 'created' | 'exists' = 'created') {
        return {
            createDatapack: jest.fn().mockResolvedValue(created),
            addDataItem: jest.fn().mockResolvedValue(undefined),
        };
    }

    it('writes nothing when the store cannot take a type, naming it', async () => {
        const writer = { createDatapack: jest.fn(), addDataItem: jest.fn(), oversized: jest.fn(() => ['products']) };

        await expect(writePackToStore(writer, PACK)).rejects.toThrow(/products is too large to send to that store, so nothing was written/);

        expect(writer.createDatapack).not.toHaveBeenCalled();
        expect(writer.addDataItem).not.toHaveBeenCalled();
    });

    // Phase 2, step-02 slice 1: a save of a shared pack is written shared.
    it('creates the pack shared when asked, and private otherwise', async () => {
        const shared = writer();
        await writePackToStore(shared, PACK, { shared: true });
        expect(shared.createDatapack).toHaveBeenCalledWith(expect.objectContaining({ shared: true }));

        const plain = writer();
        await writePackToStore(plain, PACK);
        expect(plain.createDatapack.mock.calls[0][0]).not.toHaveProperty('shared');
    });

    it('creates the pack, then adds every type with its rows', async () => {
        const w = writer();

        const outcome = await writePackToStore(w, PACK);

        expect(w.createDatapack).toHaveBeenCalledWith({
            id: ID,
            displayName: 'Tailspin B2B',
            description: 'Signs',
        });
        expect(w.addDataItem.mock.calls).toEqual([
            [ID, 'categories', ROWS.categories],
            [ID, 'products', []],
            [ID, 'customer_groups', ROWS.customer_groups],
        ]);
        expect(outcome).toEqual({
            pack: 'created',
            stored: ['categories', 'products', 'customer_groups'],
            failed: [],
        });
    });

    // Step 08: a save into a store, or a copy between stores, never carries a customer password.
    it("writes customers without the password a pack's rows carry", async () => {
        const w = writer();

        await writePackToStore(w, { ...PACK, items: [{ dataType: 'customers', records: BODEA_CUSTOMER_ROWS }] });

        expect(w.addDataItem).toHaveBeenCalledWith(ID, 'customers', BODEA_CUSTOMER_ROWS.map(({ customer }) => ({ customer })));
        expect(JSON.stringify(w.addDataItem.mock.calls)).not.toContain(TEST_PASSWORD);
    });

    it('refuses an existing pack without update, and writes nothing into it', async () => {
        const w = writer('exists');

        await expect(writePackToStore(w, PACK)).rejects.toThrow(/already exists in that store/);
        expect(w.addDataItem).not.toHaveBeenCalled();
    });

    it('with update, replaces the types the file carries in the existing pack', async () => {
        const w = writer('exists');

        const outcome = await writePackToStore(w, PACK, { update: true });

        expect(outcome.pack).toBe('updated');
        expect(w.addDataItem).toHaveBeenCalledTimes(3);
    });

    it('reports a refused type by name and still writes the others', async () => {
        const w = writer();
        w.addDataItem.mockImplementation(async (_id: unknown, dataType: string) => {
            if (dataType === 'products') {
                throw new DataInstallerApiError(
                    'products: too large to send in one request',
                    413,
                    'add-data-item'
                );
            }
        });

        const outcome = await writePackToStore(w, PACK);

        expect(outcome).toEqual({
            pack: 'created',
            stored: ['categories', 'customer_groups'],
            failed: [
                // A 413 also says why in plain words (PL-124 slice 5).
                { dataType: 'products', reason: 'products: too large to send in one request', shown: "It's too large to send in one request." },
            ],
        });
    });

    // DI-30: a gateway's answer does not prove the type did not land; the store's own refusal does.
    it.each([
        [400, false],
        [413, false],
        [500, false],
        [408, true],
        [502, true],
        [504, true],
    ])('a type refused with HTTP %i is unsure: %s', async (status, unsure) => {
        const w = writer();
        w.addDataItem.mockRejectedValue(new DataInstallerApiError('refused', status, 'add-data-item'));

        const outcome = await writePackToStore(w, PACK);

        expect(outcome.failed.map((f) => f.unsure === true)).toEqual(PACK.items.map(() => unsure));
    });

    it('lets an unexpected error through rather than filing it as a refused type', async () => {
        const w = writer();
        w.addDataItem.mockRejectedValue(new TypeError('network down'));

        await expect(writePackToStore(w, PACK)).rejects.toThrow('network down');
    });
});
