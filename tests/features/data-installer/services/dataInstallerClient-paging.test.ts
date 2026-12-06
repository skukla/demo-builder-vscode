/**
 * Reading one data item a page at a time (2026-11-05): Demo Builder's store answers a large item
 * in pages under App Builder's 1 MB result, each naming the row the next starts at (`next_row`).
 * The Data Installer, and the store before that change, answer the whole item with no `next_row`.
 *
 * The first three tests moved here from `dataInstallerClient.test.ts` (2026-12-06); the rest pin
 * the answers that are not a clean run of pages.
 */

import { callArgs, jsonFetch, load, makeClient } from './dataInstallerClient.testUtils';
import { resetDriftReported } from '@/features/data-installer/services/dataInstallerTransport';

/** One page of an item, as the store answers it. */
function pageOf(records: unknown, next: unknown) {
    return {
        ok: true,
        status: 200,
        statusText: 'OK',
        text: async () => JSON.stringify({ count: 1, data: JSON.stringify(records), next_row: next }),
    };
}

/** A fetch answering each call with the next page given. */
function pages(...answers: Array<ReturnType<typeof pageOf>>): jest.Mock {
    const f = jest.fn();
    for (const answer of answers) f.mockResolvedValueOnce(answer);
    return f;
}

const LUMA = { name: 'luma', version: 'main' };

beforeEach(() => {
    resetDriftReported();
});

describe('DataInstallerClient.getDataItem, a page at a time', () => {
    it('reads an item a page at a time from a store that pages it, joining the pages in order', async () => {
        const f = pages(pageOf([1, 2], 2), pageOf([3], null));

        const item = await makeClient(f).getDataItem(LUMA, 'products');

        expect(item.records).toEqual([1, 2, 3]);
        expect(callArgs(f, 0).url).toContain('rows_from=0');
        expect(callArgs(f, 1).url).toContain('rows_from=2');
    });

    it("joins an Import API body's pages into one body, its items in order", async () => {
        const body = (items: string[]) => ({ source: { entity: 'catalog_product', items } });
        const f = pages(pageOf(body(['a', 'b']), 2), pageOf(body(['c']), null));

        const item = await makeClient(f).getDataItem({ name: 'luma', version: 'import-form' }, 'product_export');

        expect(item.records).toEqual(body(['a', 'b', 'c']));
    });

    it('takes a whole answer in one call from a store that does not page, and never pages backwards', async () => {
        const whole = jsonFetch(load('get-data-item.json'));
        const backwards = jsonFetch({ count: 1, data: '[1]', next_row: 0 });

        await makeClient(whole).getDataItem({ name: 'citisignal_new', version: 'main' }, 'categories');
        const item = await makeClient(backwards).getDataItem(LUMA, 'products');

        expect(whole).toHaveBeenCalledTimes(1);
        expect(backwards).toHaveBeenCalledTimes(1);
        expect(item.records).toEqual([1]);
    });

    // A row number that is not a number is not a page to ask for: asking would send `rows_from=5`
    // on the strength of a field the store does not promise.
    it('asks no further page when next_row is not a number', async () => {
        const f = jsonFetch({ count: 1, data: '[1]', next_row: '5' });

        const item = await makeClient(f).getDataItem(LUMA, 'products');

        expect(f).toHaveBeenCalledTimes(1);
        expect(item.records).toEqual([1]);
    });

    // Only a list or an Import API body can be joined; anything else is answered as it came.
    it('answers an item that is not rows as it came, though the store names a next row', async () => {
        const f = pages(pageOf({ setting: 'grid_per_page' }, 1));

        const item = await makeClient(f).getDataItem(LUMA, 'store_config');

        expect(f).toHaveBeenCalledTimes(1);
        expect(item).toEqual({ dataType: 'store_config', count: 1, records: { setting: 'grid_per_page' } });
    });

    it('answers a later page that is not rows as that page, rather than failing the read', async () => {
        const f = pages(pageOf([1, 2], 2), pageOf({ moved: true }, null));

        const item = await makeClient(f).getDataItem(LUMA, 'products');

        expect(item).toEqual({ dataType: 'products', count: 1, records: { moved: true } });
    });

    // A drifted body is reported by the transport; the read still answers.
    it('answers an empty item when the store answers JSON null', async () => {
        const item = await makeClient(jsonFetch(null)).getDataItem(LUMA, 'products');

        expect(item).toEqual({ dataType: 'products' });
    });
});
