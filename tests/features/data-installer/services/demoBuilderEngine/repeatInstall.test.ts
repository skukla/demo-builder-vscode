/**
 * Installing a pack again (step 05): what this engine made is brought up to the pack where the
 * pack changed, what the pack no longer has is taken out, what is new is added, and anything
 * the SC changed in the Admin is kept, never overwritten, and said in one line.
 *
 * Each case drives `installPack` over a fake store whose record already lists what an earlier
 * install made, with the two hashes that install left: the store's copy (`fingerprint`) and the
 * pack's row (`wrote`). The product answers are trimmed `GET products` items in the captured
 * Bodea shape (`CommerceProduct`).
 */

import type { CreatedObject } from '@/features/data-installer/services/demoBuilderEngine/installRecord';
import { sha256 } from '@/core/utils/sha256';
import { canonicalJson, fingerprintRow } from '@/features/data-installer/services/demoBuilderEngine/fingerprint';
import { attributePackForm } from '@/features/data-installer/services/demoBuilderEngine/packForm';
import { keptLine, tookOutLine } from '@/features/data-installer/services/demoBuilderEngine/repeatInstall';
import { installPack } from '@/features/data-installer/services/demoBuilderEngine/runPack';
import { packedFingerprint } from '@/features/data-installer/services/demoBuilderEngine/storeCopies';
import { CommerceReadError } from '@/features/app-builder/services/erpFillReaders';
import type { CommerceProduct } from '@/types/commerceWire';
import { type SentCall, fakeContext, page } from './demoBuilderEngine.testUtils';

const skuIn = (skus: string) =>
    page('products', `&searchCriteria[filterGroups][0][filters][0][field]=sku&searchCriteria[filterGroups][0][filters][0][value]=${encodeURIComponent(skus)}&searchCriteria[filterGroups][0][filters][0][conditionType]=in`);

const SETS = { [page('products/attribute-sets/sets/list')]: { items: [{ attribute_set_id: 4, attribute_set_name: 'Default' }], total_count: 1 } };

/** The store's product as installed: what `GET products` answers for it. */
const AS_INSTALLED: CommerceProduct = { id: 11, sku: 'vrrack', name: 'VR Rack', price: 7500, attribute_set_id: 4, type_id: 'simple' };
/** The same product in pack form, which is what its fingerprint is made from. */
const AS_INSTALLED_ROW = { product: { sku: 'vrrack', name: 'VR Rack', price: 7500, attribute_set_id: 'Default', type_id: 'simple' } };
/** The datapack's row as it was installed. */
const PACK_ROW = { product: { sku: 'vrrack', name: 'VR Rack', price: 7500, attribute_set_id: 'Default', type_id: 'simple' } };

const recorded = (extra: Partial<CreatedObject> = {}): CreatedObject => ({
    kind: 'products',
    id: 'vrrack',
    key: 'vrrack',
    fingerprint: fingerprintRow(AS_INSTALLED_ROW),
    wrote: packedFingerprint('products', PACK_ROW),
    ...extra,
});

async function store(product: CommerceProduct | undefined, objects: CreatedObject[] = [recorded()]) {
    const ctx = await fakeContext({ ...SETS, [skuIn('vrrack')]: { items: product ? [product] : [], total_count: product ? 1 : 0 } });
    for (const object of objects) await ctx.recorder.record(object);
    ctx.session.websiteId = 1;
    return ctx;
}

const writes = (sent: SentCall[]) => sent.map((c) => `${c.method} ${c.path}`);

describe('installing a pack again', () => {
    it('brings a product up to the pack when the pack changed and the store is as it was left', async () => {
        const ctx = await store(AS_INSTALLED);
        const changed = { product: { ...PACK_ROW.product, price: 6900 } };

        const outcome = await installPack(ctx, { products: [changed] });

        expect(writes(ctx.sent)).toEqual(['PUT products/vrrack']);
        expect((ctx.sent[0].body as { product: { price: number; attribute_set_id: number } }).product).toMatchObject({ price: 6900, attribute_set_id: 4 });
        expect(ctx.recorder.byKey('products', 'vrrack')?.wrote).toBe(packedFingerprint('products', changed));
        expect(outcome.kept).toStrictEqual([]);
    });

    it('never sends the pack\'s stock block on an update, so a product\'s quantities are not reset', async () => {
        const ctx = await store(AS_INSTALLED);
        const changed = { product: { ...PACK_ROW.product, price: 6900, extension_attributes: { stock_item: { is_in_stock: true } } } };

        await installPack(ctx, { products: [changed] });

        expect((ctx.sent[0].body as { product: { extension_attributes: object } }).product.extension_attributes).not.toHaveProperty('stock_item');
    });

    it('keeps a product the SC changed in the Admin, even when the pack changed it too', async () => {
        const ctx = await store({ ...AS_INSTALLED, price: 5000 });

        const outcome = await installPack(ctx, { products: [{ product: { ...PACK_ROW.product, price: 6900 } }] });

        expect(ctx.sent).toStrictEqual([]);
        expect(outcome.kept).toEqual([{ kind: 'products', key: 'vrrack' }]);
        expect(ctx.recorder.byKey('products', 'vrrack')?.fingerprint).toBe(fingerprintRow(AS_INSTALLED_ROW));
    });

    it('writes nothing when neither the pack nor the store changed', async () => {
        const ctx = await store(AS_INSTALLED);

        const outcome = await installPack(ctx, { products: [PACK_ROW] });

        expect(ctx.sent).toStrictEqual([]);
        expect(outcome.kept).toStrictEqual([]);
    });

    // DI-22 (review, 2026-12-04): before a save wrote "ALL GROUPS", a row naming it was hashed by the name
    // and the store's copy by 32000. An install over such a record sends nothing, whichever the row holds.
    it.each<[string, string | number]>([
        ['names every group', 'ALL GROUPS'],
        ['has its id, from a save before', 32000],
    ])('writes nothing for an earlier record when the tier price row %s', async (_what, group) => {
        const tier = (id: string | number) => ({ tier_prices: [{ customer_group_id: id, qty: 5, value: 450 }] });
        const row = { product: { ...PACK_ROW.product, ...tier(group) } };
        /** A row's hash as it was made until 2026-12-04: its group as the row has it. */
        const before = (product: object, id: string | number) => sha256(canonicalJson({ product: { ...product, ...tier('WAS') } }).replace('"WAS"', JSON.stringify(id)));
        // As in a real store, its copy says more than the datapack's row.
        const earlier = recorded({ fingerprint: before({ ...AS_INSTALLED_ROW.product, status: 1 }, 32000), wrote: before(PACK_ROW.product, group) });
        const ctx = await store({ ...AS_INSTALLED, status: 1, ...tier(32000) } as CommerceProduct, [earlier]);

        const outcome = await installPack(ctx, { products: [row] });

        expect(ctx.sent).toStrictEqual([]);
        expect(outcome.kept).toStrictEqual([]);
        // The control: a price that changed in the datapack still goes out.
        await installPack(ctx, { products: [{ product: { ...row.product, price: 6900 } }] });
        expect(writes(ctx.sent)).toEqual(['PUT products/vrrack']);
    });

    it('takes out a product the pack no longer has, when it is as it was left', async () => {
        const ctx = await store(AS_INSTALLED);

        await installPack(ctx, { products: [] });

        expect(writes(ctx.sent)).toEqual(['DELETE products/vrrack']);
        expect(ctx.recorder.has('products', 'vrrack')).toBe(false);
    });

    // Walk F187 (owner, 2026-11-16): the store had it before the datapack, so no install takes it out.
    it('leaves a product the store had before in the store when the pack no longer has it, off the record', async () => {
        const ctx = await store(AS_INSTALLED, [recorded({ adopted: true })]);

        await installPack(ctx, { products: [] });

        expect(ctx.sent).toStrictEqual([]);
        expect(ctx.recorder.byKey('products', 'vrrack')).toBeUndefined();
    });

    it('CONTROL: installing again sends nothing for a product the store had before, and keeps it on the record', async () => {
        const ctx = await store(AS_INSTALLED, [recorded({ adopted: true })]);

        await installPack(ctx, { products: [PACK_ROW] });

        expect(ctx.sent).toStrictEqual([]);
        expect(ctx.recorder.byKey('products', 'vrrack')?.adopted).toBe(true);
    });

    it('keeps a product the pack no longer has when the SC changed it', async () => {
        const ctx = await store({ ...AS_INSTALLED, name: 'VR Rack (demo)' });

        const outcome = await installPack(ctx, { products: [] });

        expect(ctx.sent).toStrictEqual([]);
        expect(outcome.kept).toEqual([{ kind: 'products', key: 'vrrack' }]);
    });

    it('keeps a product the SC deleted deleted, and keeps it on the record so the next install does too', async () => {
        const ctx = await store(undefined);

        const outcome = await installPack(ctx, { products: [PACK_ROW] });

        expect(ctx.sent).toStrictEqual([]);
        expect(outcome.kept).toEqual([{ kind: 'products', key: 'vrrack', deleted: true }]);
        expect(ctx.recorder.has('products', 'vrrack')).toBe(true);
    });

    it('leaves a kind the request did not ask for alone', async () => {
        const ctx = await store(AS_INSTALLED);

        await installPack(ctx, { attribute_sets: [] });

        expect(ctx.sent).toStrictEqual([]);
        expect(ctx.recorder.has('products', 'vrrack')).toBe(true);
    });

    it('changes nothing it made before it kept hashes, and keeps them from now on', async () => {
        const ctx = await store(AS_INSTALLED, [{ kind: 'products', id: 'vrrack' }]);

        await installPack(ctx, { products: [{ product: { ...PACK_ROW.product, price: 6900 } }] });

        expect(ctx.sent).toStrictEqual([]);
        expect(ctx.recorder.byKey('products', 'vrrack')).toEqual({
            kind: 'products',
            id: 'vrrack',
            key: 'vrrack',
            fingerprint: fingerprintRow(AS_INSTALLED_ROW),
            wrote: packedFingerprint('products', { product: { ...PACK_ROW.product, price: 6900 } }),
        });
    });

    it('records both hashes for a product it makes, read back after the write', async () => {
        const ctx = await store(AS_INSTALLED, []);

        await installPack(ctx, { products: [PACK_ROW] });

        expect(writes(ctx.sent)).toEqual(['POST products']);
        expect(ctx.recorder.byKey('products', 'vrrack')).toMatchObject({
            key: 'vrrack',
            fingerprint: fingerprintRow(AS_INSTALLED_ROW),
            wrote: packedFingerprint('products', PACK_ROW),
        });
    });
});

describe('quantities when installing again', () => {
    const CABLE = { product: { sku: 'cable', name: 'Cable', price: 10, attribute_set_id: 'Default', type_id: 'simple' } };
    const quantity = (sku: string) => ({ sku, source_code: 'default', quantity: 5, status: 1 });

    it('sets them only for products made in this install, never over the SC\'s own stock changes', async () => {
        const ctx = await store(AS_INSTALLED);

        await installPack(ctx, { products: [PACK_ROW, CABLE], source_items: { sourceItems: [quantity('vrrack'), quantity('cable')] } });

        const sentQuantities = ctx.sent.filter((c) => c.path === 'inventory/source-items').map((c) => c.body);
        expect(sentQuantities).toEqual([{ sourceItems: [quantity('cable')] }]);
    });

    it('still sets them for a product an install that stopped part-way made, so a re-run finishes it', async () => {
        const ctx = await store(AS_INSTALLED, [{ kind: 'products', id: 'vrrack' }]);

        await installPack(ctx, { products: [PACK_ROW], source_items: { sourceItems: [quantity('vrrack')] } });

        expect(ctx.sent).toEqual([{ method: 'POST', path: 'inventory/source-items', body: { sourceItems: [quantity('vrrack')] } }]);
    });

    it('sends none for a product the SC deleted, which Commerce would refuse', async () => {
        const ctx = await store(undefined);

        await installPack(ctx, { products: [PACK_ROW], source_items: { sourceItems: [quantity('vrrack')] } });

        expect(ctx.sent).toStrictEqual([]);
    });
});

describe('a category the pack no longer has', () => {
    const CATEGORY = { id: 41, name: 'Racks', path: '1/2/41', is_active: true, children: '', custom_attributes: [] };
    const ROW = { category: { name: 'Racks', path: 'Default Category', is_active: true, custom_attributes: [] } };
    const ROOT = { id: 2, name: 'Default Category', path: '1/2' };

    async function categoryStore(children: string) {
        const ctx = await fakeContext({ 'categories/41': { ...CATEGORY, children }, 'categories/2': ROOT });
        await ctx.recorder.record({
            kind: 'categories',
            id: '41',
            key: 'Racks',
            fingerprint: fingerprintRow({ category: { name: 'Racks', path: 'Default Category', is_active: true, custom_attributes: [] } }),
            wrote: packedFingerprint('categories', ROW),
        });
        return ctx;
    }

    it('is taken out when nothing else is in it', async () => {
        const ctx = await categoryStore('');

        await installPack(ctx, { categories: { categories: [] } });

        expect(writes(ctx.sent)).toEqual(['DELETE categories/41']);
    });

    it('is kept when the SC has put a category of their own in it, since Commerce would take that too', async () => {
        const ctx = await categoryStore('77');

        const outcome = await installPack(ctx, { categories: { categories: [] } });

        expect(ctx.sent).toStrictEqual([]);
        // Said the way a whole-pack removal says it, not as an edit of the SC's.
        expect(outcome.kept).toStrictEqual([]);
        expect(outcome.containers).toEqual([expect.objectContaining({ kind: 'category', name: 'Racks', count: 1, holds: 'category' })]);
    });
});

describe('things the SC renamed or deleted in the Admin', () => {
    const RACKS = { category: { name: 'Racks', path: 'Default Category', is_active: true, custom_attributes: [] } };
    const CHILD = { category: { name: 'Wall Racks', path: 'Default Category/Racks', is_active: true, custom_attributes: [] } };

    it('does not make a second category when the SC renamed the one this engine made', async () => {
        const ctx = await fakeContext({
            'categories/41': { id: 41, name: 'Server Racks', path: '1/2/41', is_active: true, children: '42', custom_attributes: [] },
            'categories/42': { id: 42, name: 'Wall Racks', path: '1/2/41/42', is_active: true, children: '', custom_attributes: [] },
            'categories/2': { id: 2, name: 'Default Category', path: '1/2' },
        });
        await ctx.recorder.record({ kind: 'categories', id: '41', key: 'Racks', fingerprint: fingerprintRow(RACKS), wrote: packedFingerprint('categories', RACKS) });
        await ctx.recorder.record({
            kind: 'categories',
            id: '42',
            key: 'Racks/Wall Racks',
            fingerprint: fingerprintRow({ category: { ...CHILD.category, path: 'Default Category/Server Racks' } }),
            wrote: packedFingerprint('categories', CHILD),
        });

        const outcome = await installPack(ctx, { categories: { categories: [RACKS, CHILD] } });

        expect(ctx.sent).toStrictEqual([]);
        expect(outcome.kept).toEqual([{ kind: 'categories', key: 'Racks' }]);
    });

    it('leaves a category the SC deleted deleted, and what the pack hangs under it', async () => {
        const ctx = await fakeContext({ 'categories/2': { id: 2, name: 'Default Category', path: '1/2' } });
        await ctx.recorder.record({ kind: 'categories', id: '41', key: 'Racks', fingerprint: fingerprintRow(RACKS), wrote: packedFingerprint('categories', RACKS) });

        const outcome = await installPack(ctx, { categories: { categories: [RACKS, CHILD] } });

        expect(ctx.sent).toStrictEqual([]);
        // Kept deleted: told apart from a change, for its own line (owner, 2026-11-14).
        expect(outcome.kept).toEqual([{ kind: 'categories', key: 'Racks', deleted: true }]);
    });

    it('does not make again an attribute the SC deleted', async () => {
        const ROW = { attribute: { attribute_code: 'bodea_fabric', frontend_input: 'select', options: [{ label: 'Wool' }] } };
        const ctx = await fakeContext();
        await ctx.recorder.record({ kind: 'product_attributes', id: 'bodea_fabric', key: 'bodea_fabric', fingerprint: 'as-made', wrote: packedFingerprint('product_attributes', ROW) });

        const outcome = await installPack(ctx, { product_attributes: [ROW] });

        expect(ctx.sent).toStrictEqual([]);
        expect(outcome.kept).toEqual([{ kind: 'product_attributes', key: 'bodea_fabric', deleted: true }]);
    });

    it('adds an option the pack gained to a swatch it made, with its swatch', async () => {
        const before = { attribute: { attribute_code: 'cs_color', frontend_input: 'swatch_visual', options: [{ label: 'Black', value: '#1d1d1d' }] } };
        const after = { attribute: { ...before.attribute, options: [...before.attribute.options, { label: 'Blue', value: '#286785' }] } };
        const stored = { attribute_code: 'cs_color', frontend_input: 'swatch_visual', is_user_defined: true, options: [{ label: 'Black', value: '60' }] };
        let options = stored.options;
        const ctx = await fakeContext(
            { 'products/attributes/cs_color': () => ({ ...stored, options }), 'products/attributes/cs_color/options': () => options },
            (call) => {
                if (call.path.endsWith('/options')) options = [...options, { label: 'Blue', value: '61' }];
                return '61';
            },
        );
        await ctx.recorder.record({
            kind: 'product_attributes',
            id: 'cs_color',
            key: 'cs_color',
            fingerprint: fingerprintRow(attributePackForm(stored)),
            wrote: packedFingerprint('product_attributes', before),
        });

        await installPack(ctx, { product_attributes: [after] });

        expect(ctx.sent).toEqual<SentCall[]>([
            { method: 'POST', path: 'products/attributes/cs_color/options', body: { option: { label: 'Blue', value: '#286785', sort_order: 0, is_default: false } } },
        ]);
    });

    // DI-32 review: skipping it must not record the attribute as brought up to the pack.
    async function notKeepingNylon(start: string[]) {
        const row = (...labels: string[]) => ({ attribute: { attribute_code: 'bodea_fabric', frontend_input: 'select', options: labels.map((label) => ({ label })) } });
        const stored = { attribute_code: 'bodea_fabric', frontend_input: 'select', is_user_defined: true };
        let options = start.map((label, i) => ({ label, value: String(50 + i) }));
        let next = 60;
        let keepsNylon = false;
        const ctx = await fakeContext(
            { 'products/attributes/bodea_fabric': () => ({ ...stored, options }), 'products/attributes/bodea_fabric/options': () => options },
            (call) => {
                if (call.method === 'DELETE') {
                    options = options.filter((o) => !call.path.endsWith(`/${o.value}`));
                    return true;
                }
                const { label } = (call.body as { option: { label: string } }).option;
                if (label !== 'Nylon' || keepsNylon) options = [...options, { label, value: String((next += 1)) }];
                return true;
            },
        );
        await ctx.recorder.record({
            kind: 'product_attributes',
            id: 'bodea_fabric',
            key: 'bodea_fabric',
            fingerprint: fingerprintRow(attributePackForm({ ...stored, options })),
            wrote: packedFingerprint('product_attributes', row(...start)),
        });
        /** Install the pack with these options: each option sent, or the route of one taken out. */
        const install = async (...labels: string[]) => {
            ctx.sent.length = 0;
            ctx.session.skipped = undefined;
            const outcome = await installPack(ctx, { product_attributes: [row(...labels)] });
            return { sent: ctx.sent.map((c) => (c.method === 'DELETE' ? c.path : (c.body as { option: { label: string } }).option.label)), kept: outcome.kept };
        };
        return { ctx, install, keepNylon: () => void (keepsNylon = true) };
    }

    it('sends an option Commerce did not keep again on the next install, and only that one', async () => {
        const { install, keepNylon } = await notKeepingNylon(['Canvas']);

        await expect(install('Canvas', 'Wool', 'Nylon')).resolves.toEqual({ sent: ['Wool', 'Nylon'], kept: [] });
        keepNylon();
        await expect(install('Canvas', 'Wool', 'Nylon')).resolves.toEqual({ sent: ['Nylon'], kept: [] });
        await expect(install('Canvas', 'Wool', 'Nylon')).resolves.toEqual({ sent: [], kept: [] });
    });

    // The install's own removal changed the attribute after it was hashed, and read as the SC's edit.
    it('sends it again when the same install took another option out, calling nothing an edit', async () => {
        const { ctx, install, keepNylon } = await notKeepingNylon(['Canvas', 'Wool']);
        const wool = { attribute_code: 'bodea_fabric', label: 'Wool' };
        await ctx.recorder.record({
            kind: 'attribute_options',
            id: 'bodea_fabric/51',
            key: 'bodea_fabric/Wool',
            fingerprint: fingerprintRow(wool),
            wrote: packedFingerprint('attribute_options', wool),
        });

        const first = await install('Canvas', 'Nylon');
        expect(first.sent).toEqual(['Nylon', 'products/attributes/bodea_fabric/options/51']);
        keepNylon();
        await expect(install('Canvas', 'Nylon')).resolves.toEqual({ sent: ['Nylon'], kept: [] });
    });
});

// 2026-11-06, live: a Luma reinstall took 40 attributes out of their sets, saying the pack no
// longer had them, and Commerce blanked 271 product values with them. Each was recorded by the
// set's id ("155/size") and the pack names it by the set's name ("Top/size"), so no row matched.
describe('an attribute this engine put in a set, installed again', () => {
    const ROW = { attributeSetId: 'Default', attributeCode: 'bodea_fabric', sortOrder: 10 };
    const COPY = { attributeSetId: 'Default', attributeCode: 'bodea_fabric' };
    const GROUPS = page(
        'products/attribute-sets/groups/list',
        '&searchCriteria[filter_groups][0][filters][0][field]=attribute_set_id&searchCriteria[filter_groups][0][filters][0][value]=4',
    );

    async function assigned(key: string) {
        const ctx = await fakeContext({
            ...SETS,
            'products/attribute-sets/4/attributes': [{ attribute_code: 'bodea_fabric' }],
            [GROUPS]: { items: [{ attribute_group_id: 7, attribute_group_name: 'General' }] },
        });
        await ctx.recorder.record({
            kind: 'attribute_assign_to_set',
            id: '4/bodea_fabric',
            key,
            fingerprint: fingerprintRow(COPY),
            wrote: packedFingerprint('attribute_assign_to_set', ROW),
        });
        return ctx;
    }

    it('is left in its set while the pack still has it', async () => {
        const ctx = await assigned('Default/bodea_fabric');

        await installPack(ctx, { attribute_assign_to_set: [ROW] });

        expect(ctx.sent).toStrictEqual([]);
        expect(ctx.recorder.has('attribute_assign_to_set', '4/bodea_fabric')).toBe(true);
    });

    it('is left in its set when an earlier version recorded it by the set\'s id', async () => {
        const ctx = await assigned('4/bodea_fabric');

        await installPack(ctx, { attribute_assign_to_set: [ROW] });

        expect(ctx.sent).toStrictEqual([]);
        expect(ctx.recorder.has('attribute_assign_to_set', '4/bodea_fabric')).toBe(true);
    });

    it('is taken out once the pack no longer has it, and the outcome says so', async () => {
        const ctx = await assigned('4/bodea_fabric');

        const outcome = await installPack(ctx, { attribute_assign_to_set: [] });

        expect(writes(ctx.sent)).toEqual(['DELETE products/attribute-sets/4/attributes/bodea_fabric']);
        expect(tookOutLine(outcome.tookOut)).toBe('Took out 1 item the datapack no longer has: attribute assign to set (1).');
    });

    it('is left in its set, and on the record, when Commerce will not take it out; the install carries on', async () => {
        const ctx = await assigned('Default/bodea_fabric');
        const refuse = ctx.send;
        ctx.send = async (method, path, body) => {
            if (method === 'DELETE') throw new CommerceReadError(`Commerce answered 400 for ${path}: {"message":"Attribute is locked."}`, 400);
            return refuse(method, path, body);
        };

        const outcome = await installPack(ctx, { attribute_assign_to_set: [] });

        expect(outcome.notTakenOut).toEqual([{ kind: 'attribute_assign_to_set', key: 'Default/bodea_fabric', reason: 'Attribute is locked.' }]);
        expect(outcome.tookOut).toStrictEqual([]);
        expect(ctx.recorder.has('attribute_assign_to_set', '4/bodea_fabric')).toBe(true);
    });
});

// The same mismatch, found by the audit after it (2026-11-06): a link was recorded by the stock's
// id ("7/east") and the pack names it by the stock's name ("Bodea Stock/east").
describe('a source this engine linked to a stock, installed again', () => {
    const ROW = { stockSourceLink: { stock_id: 'Bodea Stock', source_code: 'east', priority: 1 } };
    const INVENTORY = {
        'inventory/stocks?searchCriteria[pageSize]=200': { items: [{ stock_id: 7, name: 'Bodea Stock' }] },
        'inventory/sources?searchCriteria[pageSize]=200': { items: [{ source_code: 'east', enabled: true }] },
        'inventory/stock-source-links?searchCriteria[pageSize]=200': { items: [{ stock_id: 7, source_code: 'east', priority: 1 }] },
    };

    async function linked(key: string) {
        const ctx = await fakeContext(INVENTORY);
        await ctx.recorder.record({
            kind: 'stock_source_links',
            id: '7/east',
            key,
            fingerprint: fingerprintRow(ROW),
            wrote: packedFingerprint('stock_source_links', ROW),
        });
        return ctx;
    }

    it.each(['Bodea Stock/east', '7/east'])('stays linked while the pack still has it (recorded as %s)', async (key) => {
        const ctx = await linked(key);

        await installPack(ctx, { stock_source_links: { stockSourceLinks: [ROW] } });

        expect(ctx.sent).toStrictEqual([]);
        expect(ctx.recorder.has('stock_source_links', '7/east')).toBe(true);
    });
});

describe('tookOutLine', () => {
    it('counts what was taken out by kind, and says nothing when nothing was', () => {
        expect(tookOutLine([])).toBeUndefined();
        expect(tookOutLine([{ kind: 'products', id: 'a' }, { kind: 'products', id: 'b' }, { kind: 'categories', id: '9' }])).toBe(
            'Took out 3 items the datapack no longer has: products (2) and categories (1).',
        );
    });
});

describe('keptLine', () => {
    it('says what was kept in one plain line', () => {
        expect(keptLine([])).toBeUndefined();
        expect(keptLine([{ kind: 'products', key: 'vrrack' }])).toBe('Kept 1 item changed in the Admin.');
        expect(keptLine([{ kind: 'products', key: 'a' }, { kind: 'categories', key: 'b' }])).toBe('Kept 2 items changed in the Admin.');
    });

    // Owner, 2026-11-14: deletions are counted on their own line, each line only when it applies.
    it('counts what the SC deleted on its own line', () => {
        expect(keptLine([{ kind: 'products', key: 'a', deleted: true }])).toBe('Left out 1 item deleted in the Admin.');
        expect(keptLine([{ kind: 'products', key: 'a', deleted: true }, { kind: 'categories', key: 'b', deleted: true }])).toBe(
            'Left out 2 items deleted in the Admin.',
        );
    });

    it('says both, changes first, when the SC changed some and deleted others', () => {
        const kept = [
            { kind: 'products', key: 'a' },
            { kind: 'products', key: 'b' },
            { kind: 'categories', key: 'c' },
            { kind: 'products', key: 'd', deleted: true as const },
        ];

        expect(keptLine(kept)).toBe('Kept 3 items changed in the Admin. Left out 1 item deleted in the Admin.');
    });
});
