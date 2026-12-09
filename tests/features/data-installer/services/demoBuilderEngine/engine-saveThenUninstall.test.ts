/**
 * DI-43 (owner, 2026-12-09, option B): what an SC added by hand and then saved into their own datapack stays
 * theirs when that save is installed again. The reinstall does not call it "already in your store", and the
 * uninstall asks about it through DI-40's question when it keeps part of the datapack in the store; agreed to,
 * the website is back at its start. What the store truly had before the datapack is still left (walk F187),
 * and the uninstall's line counts only what of that is still there.
 *
 * The engine's own jobs over `memoryStore`, and the save's own code (`saveStoreChanges`).
 */

import { PROJECT } from './demoBuilderEngine.testUtils';
import { engineDemo, holdings } from './engineDemo.testUtils';
import { B2B_ROWS } from './packCycle.testUtils';
import { writeInstallRecord } from '@/features/data-installer/services/demoBuilderEngine/installRecord';

const rack = (sku: string, categoryId: number) => ({
    product: {
        sku,
        name: `Name of ${sku}`,
        type_id: 'simple',
        attribute_set_id: 4,
        price: 9,
        extension_attributes: { category_links: [{ category_id: String(categoryId), position: 0 }] },
    },
});

/** An empty store with the B2B datapack installed, and what it held before. */
async function club() {
    const d = engineDemo({ club: B2B_ROWS });
    const before = holdings(d.store);
    expect((await d.install('club')).failed).toBeUndefined();
    return { d, before };
}

/** A category of the SC's under the datapack's, with a product of theirs in it, as the Admin makes them. */
async function addByHand(d: Awaited<ReturnType<typeof club>>['d']): Promise<void> {
    await d.make('categories', {
        category: {
            name: 'Their Corner',
            parent_id: d.categoryId('Cycle Racks'),
            is_active: true,
            custom_attributes: [{ attribute_code: 'url_key', value: 'their-corner' }],
        },
    });
    await d.make('products', rack('sc-corner', d.categoryId('Their Corner')));
}

describe('added by hand, saved, installed again, uninstalled', () => {
    it('the reinstall does not say the store had them before', async () => {
        const { d } = await club();
        await addByHand(d);
        await d.save('club', 'mine');

        const again = await d.install('mine');

        expect(again.failed).toBeUndefined();
        expect(again.note ?? '').not.toMatch(/already in your store/u);
    });

    it('the uninstall asks about them, and agreed to, the website is back at its start', async () => {
        const { d, before } = await club();
        await addByHand(d);
        await d.save('club', 'mine');
        await d.install('mine');

        const { shown, agreed } = await d.ask('mine');
        expect(shown.map((s) => [s.kind, s.name])).toEqual([
            ['products', 'Name of sc-corner'],
            ['categories', 'Their Corner'],
        ]);
        const done = await d.uninstall('mine', { agreed });

        expect(done.failed).toBeUndefined();
        expect(done.note ?? '').not.toMatch(/had before the datapack/u);
        expect(holdings(d.store)).toEqual(before);
        expect(await d.record('mine')).toBeUndefined();
    });
});

describe('what the store had before the datapack (walk F187)', () => {
    /** The datapack's product, in the store before the datapack. */
    async function withJersey() {
        const d = engineDemo({ club: B2B_ROWS });
        await d.make('products', {
            product: { sku: 'cycle-jersey', name: 'Old Jersey', type_id: 'simple', attribute_set_id: 4, price: 1 },
        });
        const before = holdings(d.store);
        expect((await d.install('club')).failed).toBeUndefined();
        return { d, before };
    }

    it('is still left by an uninstall after a save and a reinstall, and said', async () => {
        const { d, before } = await withJersey();
        await d.save('club', 'mine');
        expect((await d.install('mine')).failed).toBeUndefined();

        const done = await d.uninstall('mine');

        expect(holdings(d.store)).toEqual(before);
        expect(done.note).toContain('Left 1 product your store had before the datapack.');
    });

    it("is still the store's when an install that stopped part way runs again", async () => {
        const d = engineDemo({ club: B2B_ROWS });
        expect((await d.install('club')).failed).toBeUndefined();
        const record = await d.record('club');
        if (!record) throw new Error('no record');
        // What an install that stopped after its categories leaves: those, unhashed (`recordFingerprints` never ran).
        const categories = record.created.filter((o) => o.kind === 'categories').map(({ fingerprint: _f, wrote: _w, ...o }) => o);
        await writeInstallRecord(d.files, PROJECT, { ...record, created: categories });
        d.store.products.delete('cycle-jersey');
        await d.make('products', {
            product: { sku: 'cycle-jersey', name: 'Old Jersey', type_id: 'simple', attribute_set_id: 4, price: 1 },
        });

        expect((await d.install('club')).failed).toBeUndefined();

        expect((await d.record('club'))?.created.find((o) => o.id === 'cycle-jersey')?.adopted).toBe(true);
    });

    it("is still the store's when an earlier install ran only other data types", async () => {
        const d = engineDemo({ club: B2B_ROWS });
        expect((await d.install('club', { dataTypes: ['customer_groups'] })).failed).toBeUndefined();
        // The control: that install left a hashed record, so the next one runs over a finished record.
        expect((await d.record('club'))?.created.some((o) => o.fingerprint !== undefined)).toBe(true);
        await d.make('products', {
            product: { sku: 'cycle-jersey', name: 'Old Jersey', type_id: 'simple', attribute_set_id: 4, price: 1 },
        });

        expect((await d.install('club')).failed).toBeUndefined();

        expect((await d.record('club'))?.created.find((o) => o.id === 'cycle-jersey')?.adopted).toBe(true);
    });

    it("is still the store's when it is new in a newer version installed as an update", async () => {
        const socks = { product: { sku: 'cycle-socks', name: 'Cycle Socks', type_id: 'simple', attribute_set_id: 'Default', price: 5 } };
        const v2 = { name: 'club', version: 'v2' };
        const d = engineDemo({ club: B2B_ROWS, 'club@v2': { ...B2B_ROWS, products: [...(B2B_ROWS.products as unknown[]), socks] } });
        expect((await d.install('club')).failed).toBeUndefined();
        await d.make('products', { product: { ...socks.product, name: 'Old Socks', attribute_set_id: 4 } });

        const updated = await d.install('club', { id: v2, updates: { name: 'club', version: 'v1' } });

        expect(updated.failed).toBeUndefined();
        expect(updated.note).toContain('1 product was already in your store');
        const done = await d.uninstall('club', { id: v2 });
        expect(holdings(d.store).products).toEqual(['cycle-socks']);
        expect(done.note).toContain('Left 1 product your store had before the datapack.');
    });

    it('once deleted by hand, is not counted as left', async () => {
        const { d } = await withJersey();
        d.store.products.delete('cycle-jersey');

        const done = await d.uninstall('club');

        expect(done.failed).toBeUndefined();
        expect(done.note ?? '').not.toMatch(/had before the datapack/u);
    });
});
