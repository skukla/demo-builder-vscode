/**
 * The full cycle, for every data type at once: install a pack into a store, install the same pack again
 * (nothing may be sent), then remove it (the store is back as it was, and the record is gone).
 *
 * Why it exists (2026-11-06, DI-8): a reinstall of an unchanged Luma took 40 attributes out of their
 * sets, saying the pack no longer had them, and Commerce blanked 271 product values with them. Each was
 * recorded by the set's id ("155/size") while the pack names it by the set's name ("Top/size"); a
 * stock's source links had the same mismatch. Both shipped on 2026-10-30 behind unit tests that asserted
 * what the code recorded, and "install again, nothing sent" was proven for 3 of the 22 data types. A
 * second install here sends a DELETE for either mismatch, so this fails for both.
 *
 * The store is `memoryStore`, whose reads show its writes, with `configStore` beside it for settings,
 * as the engine's own harness composes them (`buildDatapackEngine-ticks.testUtils.ts`). The context is
 * built as the engine builds it: `resolveEngineTarget`, then `sessionFor`. The pack and both of those
 * live in `packCycle.testUtils.ts`, shared with `recordReuse.test.ts`.
 *
 * The preview before the second install is part of the cycle: it must say nothing would change. Until
 * 2026-12-04 neither was true of companies (DI-37): they were left to `runPack-b2b.test.ts`, whose pack
 * lists its company's admin among its customers, so nothing here saw a reinstall ask Commerce to delete
 * an admin the pack names only with its company. `B2B_ROWS` names them so.
 *
 * A new data type in no pack the cycle runs fails the build.
 */

import { GRID, configStore } from './storeConfig.testUtils';
import { PACK, PROJECT, memoryFiles } from './demoBuilderEngine.testUtils';
import { type MemoryStore, memoryStore } from './memoryStore.testUtils';
import { B2B_ROWS, CLUB_ADMIN, PACK_ROWS, SHOP_ADMIN, TARGET, commerce, companyRow, opened } from './packCycle.testUtils';
import { askedRows } from '@/features/data-installer/services/demoBuilderEngine/askedKinds';
import { previewChanges } from '@/features/data-installer/services/demoBuilderEngine/storeChanges';
import { alsoLeavingOf, planWipeFor } from '@/features/data-installer/services/demoDataWipe/wipePlan';
import { clearShown } from '@/features/data-installer/services/demoDataWipe/wipeRun';
import type { CommerceGet, CommerceSend } from '@/types/commerceWire';
import { type InstallRecord, installRecordPath, readInstallRecord } from '@/features/data-installer/services/demoBuilderEngine/installRecord';
import { removePack } from '@/features/data-installer/services/demoBuilderEngine/packRemoval';
import { INSTALLABLE_KINDS, type PackItems, installPack } from '@/features/data-installer/services/demoBuilderEngine/runPack';

/** The service's import-form kinds, each a pack of its own: a pack does not hold both forms of one thing. */
const IMPORT_FORM_PACKS: Record<string, PackItems> = {
    product_export: {
        product_export: {
            source: {
                entity: 'catalog_product',
                behavior: 'append',
                items: [
                    {
                        sku: 'cycle-cap',
                        product_type: 'simple',
                        attribute_set_code: 'Default',
                        name: 'Cycle Cap',
                        price: '12.000000',
                    },
                ],
            },
        },
    },
    customers_export: {
        customers_export: {
            source: {
                entity: 'customer_composite',
                behavior: 'add_update',
                items: [
                    {
                        email: 'coach@example.com',
                        _website: 'base',
                        _store: 'default',
                        firstname: 'Cy',
                        lastname: 'Coach',
                        group_id: 'General',
                    },
                ],
            },
        },
    },
};

/** What the store holds now, every part of it, comparable with a fresh store's. */
function holdings(store: MemoryStore, settings: ReturnType<typeof configStore>) {
    return {
        categories: [...store.categories.values()],
        products: [...store.products.values()],
        attributes: [...store.attributes.values()],
        sets: [...store.sets.values()].map((s) => ({ ...s, members: [...s.members].sort() })),
        stocks: [...store.stocks.values()],
        links: [...store.links],
        sourceItems: [...store.sourceItems],
        groups: [...store.groups.values()],
        customers: [...store.customers.values()],
        rules: [...store.rules.values()],
        coupons: [...store.coupons.values()],
        companies: [...store.companies.values()],
        catalogs: [...store.catalogs.values()],
        catalogHoldings: [...store.catalogHoldings],
        settings: { ...settings.state.default },
    };
}

/** What installing these rows now would change, kinds with nothing to say left out. */
async function previewed(access: { get: CommerceGet; send: CommerceSend }, files: ReturnType<typeof memoryFiles>, rows: PackItems) {
    const deps = { commerce: async () => access, readPack: async () => rows, describe: async () => ({ displayName: 'Cycle' }), projectPath: PROJECT, target: TARGET, files, log: () => undefined };
    const { kinds } = await previewChanges(deps, PACK, 'library');
    const changing = kinds.map((k) => ({ kind: k.kind, update: k.update.names, add: k.add.names, remove: k.remove.names, keep: k.keep.names }));
    return changing.filter((k) => k.update.length + k.add.length + k.remove.length + k.keep.length > 0);
}

/** Install, preview, install again, remove; what each step sent and left. */
async function cycle(rows: PackItems) {
    const store = memoryStore();
    const settings = configStore({ default: { [GRID]: '12' } });
    const before = holdings(memoryStore(), configStore({ default: { [GRID]: '12' } }));
    const access = commerce(store, settings);
    const files = memoryFiles();
    const logged: string[] = [];
    const first = await installPack(await opened(access, files, logged), rows);
    const made = (await readInstallRecord(files, PROJECT, PACK))?.created ?? [];
    store.sent.length = 0;
    const preview = await previewed(access, files, rows);
    const again = await installPack(await opened(access, files, logged), rows);
    const sentAgain = store.sent.map((c) => `${c.method} ${c.path}`);
    const removed = await removePack(access, files, { projectPath: PROJECT, pack: PACK });
    return { store, settings, before, first, made, preview, again, sentAgain, removed, files };
}

describe('a pack installed, installed again, and removed', () => {
    it.each([['every REST data type', PACK_ROWS], ['customers and companies', B2B_ROWS]])('previews no change to make after installing %s', async (_what, rows) => {
        const { preview } = await cycle(rows);

        expect(preview).toStrictEqual([]);
    });

    it('installs every REST data type into an empty store, skipping nothing', async () => {
        const { first, made } = await cycle(PACK_ROWS);

        expect(first.skipped).toStrictEqual([]);
        // The control: every kind the cycle exists for really made something, so "nothing sent" below means something.
        expect([...new Set(made.map((o) => o.kind))].sort()).toEqual(
            [
                'attribute_assign_to_set',
                'attribute_options',
                'attribute_sets',
                'cart_rules',
                'categories',
                'coupons',
                'customer_groups',
                'customers',
                'giftcards',
                'product_attributes',
                'products',
                'sources',
                'stock_source_links',
                'stocks',
                'store_config',
            ].sort()
        );
    });

    it('records each object under the name the pack gives its row', async () => {
        const { made } = await cycle(PACK_ROWS);

        const keyOf = (kind: string) =>
            made
                .filter((o) => o.kind === kind)
                .map((o) => o.key)
                .sort();
        expect(keyOf('attribute_assign_to_set')).toEqual([
            'Cycle Gear/cycle_material',
            'Default/color',
        ]);
        expect(keyOf('stock_source_links')).toEqual(['Cycle Stock/cycle_east']);
        expect(keyOf('attribute_options')).toEqual(['color/Blue']);
    });

    it('sends nothing when the same pack is installed again, and takes nothing out', async () => {
        const { again, sentAgain } = await cycle(PACK_ROWS);

        expect(sentAgain).toStrictEqual([]);
        expect(again).toMatchObject({
            kept: [],
            containers: [],
            skipped: [],
            tookOut: [],
            notTakenOut: [],
        });
    });

    it('then removes it all: the store is as it was, bar the source Commerce can only switch off', async () => {
        const { store, settings, before, removed, files } = await cycle(PACK_ROWS);

        expect(removed).toMatchObject({ noRecord: false, kept: [], refused: [] });
        expect(holdings(store, settings)).toEqual(before);
        expect(store.sources.get('cycle_east')?.enabled).toBe(false);
        await expect(readInstallRecord(files, PROJECT, PACK)).resolves.toBeUndefined();
    });

    // C3 review (2026-11-13): another demo's product carrying the pack's attribute, and one of the
    // values the pack added to color, keeps both: deleting them would blank its values (DI-8's damage).
    it("keeps the pack's attribute and option a product that stays carries, on the record, and takes the rest", async () => {
        const store = memoryStore();
        const settings = configStore({ default: { [GRID]: '12' } });
        const access = commerce(store, settings);
        const files = memoryFiles();
        await installPack(await opened(access, files, []), PACK_ROWS);
        const made = (await readInstallRecord(files, PROJECT, PACK))?.created ?? [];
        const blue = made.find((o) => o.kind === 'attribute_options' && o.key === 'color/Blue');
        const blueValue = blue?.id.split('/')[1] ?? '';
        store.products.set('theirs-scarf', {
            sku: 'theirs-scarf',
            name: 'Their Scarf',
            type_id: 'simple',
            attribute_set_id: 4,
            custom_attributes: [
                { attribute_code: 'cycle_material', value: 'Silk' },
                { attribute_code: 'color', value: blueValue },
            ],
        });

        const removed = await removePack(access, files, { projectPath: PROJECT, pack: PACK });

        expect(removed.kept.map((k) => [k.kind, k.object.kind])).toEqual(
            expect.arrayContaining([
                ['attribute', 'product_attributes'],
                ['attribute option', 'attribute_options'],
            ])
        );
        const left = (await readInstallRecord(files, PROJECT, PACK))?.created.map((o) => o.kind).sort();
        expect(left).toEqual(['attribute_options', 'product_attributes']);
        expect([...store.attributes.keys()]).toEqual(expect.arrayContaining(['cycle_material']));
        expect(store.products.has('cycle-tee')).toBe(false);
    });

    it('does the same for a pack of customers, companies and shared catalogs', async () => {
        const { first, made, again, sentAgain, store, settings, before, removed, files } = await cycle(B2B_ROWS);

        expect(first.skipped).toStrictEqual([]);
        // The control: both admins were made, neither from a customers row.
        expect(made.filter((o) => o.kind === 'customers').map((o) => o.key).sort()).toEqual([CLUB_ADMIN.email, 'member@example.com', SHOP_ADMIN.email]);
        expect(made.filter((o) => o.kind.startsWith('b2b_')).map((o) => o.kind).sort()).toEqual([
            'b2b_companies',
            'b2b_companies',
            'b2b_shared_catalog_categories',
            'b2b_shared_catalog_company_assignments',
            'b2b_shared_catalog_products',
            'b2b_shared_catalogs',
        ]);
        expect(sentAgain).toStrictEqual([]);
        expect(again).toMatchObject({ kept: [], containers: [], skipped: [], tookOut: [], notTakenOut: [] });
        expect(removed).toMatchObject({ kept: [], refused: [] });
        expect(holdings(store, settings)).toEqual(before);
        await expect(readInstallRecord(files, PROJECT, PACK)).resolves.toBeUndefined();
    });

    it.each(Object.keys(IMPORT_FORM_PACKS))('does the same for a %s pack', async (kind) => {
        const { first, made, again, sentAgain, store, settings, before, removed } = await cycle(
            IMPORT_FORM_PACKS[kind]
        );

        expect(first.skipped).toStrictEqual([]);
        expect(made).toHaveLength(1);
        expect(sentAgain).toStrictEqual([]);
        expect(again).toMatchObject({ tookOut: [], notTakenOut: [] });
        expect(removed).toMatchObject({ kept: [], refused: [] });
        expect(holdings(store, settings)).toEqual(before);
    });
});

/**
 * Walk F187/F190 (owner, 2026-11-16): a store that already holds everything the pack has, filled by
 * hand or by an install whose record is gone. Installing finds it all and records what a save follows
 * as the store's own (`adoptedObjects.ts`); installing again sends nothing; removing takes none of it.
 */
async function cycleOverAFilledStore(rows: PackItems) {
    const store = memoryStore();
    const settings = configStore({ default: { [GRID]: '12' } });
    const access = commerce(store, settings);
    const filling = memoryFiles();
    await installPack(await opened(access, filling, []), rows);
    const filled = holdings(store, settings);
    const files = memoryFiles();
    store.sent.length = 0;
    const first = await installPack(await opened(access, files, []), rows);
    const sentFirst = store.sent.map((c) => `${c.method} ${c.path}`);
    const made = (await readInstallRecord(files, PROJECT, PACK))?.created ?? [];
    store.sent.length = 0;
    await installPack(await opened(access, files, []), rows);
    const sentAgain = store.sent.map((c) => `${c.method} ${c.path}`);
    store.sent.length = 0;
    await removePack(access, files, { projectPath: PROJECT, pack: PACK });
    const sentRemoving = store.sent.filter((c) => c.method === 'DELETE').map((c) => c.path);
    return { store, settings, filled, first, sentFirst, made, sentAgain, sentRemoving, files };
}

describe('a pack installed into a store that already holds all of it', () => {
    /** The kinds a save follows by the record: what Create can pick, and the import forms of two of them. */
    const FOLLOWED = ['cart_rules', 'categories', 'coupons', 'customers', 'giftcards', 'products'];

    it('records what the store had of each followed kind as the store\'s own, and makes none of it', async () => {
        const { first, sentFirst, made } = await cycleOverAFilledStore(PACK_ROWS);

        expect(first.skipped).toStrictEqual([]);
        expect(sentFirst.filter((c) => c.startsWith('POST'))).toStrictEqual([]);
        const adopted = new Set(made.filter((o) => o.adopted).map((o) => o.kind));
        expect([...adopted].sort()).toEqual(FOLLOWED);
    });

    it('sends nothing when installed again', async () => {
        const { sentAgain } = await cycleOverAFilledStore(PACK_ROWS);

        expect(sentAgain).toStrictEqual([]);
    });

    it('deletes none of what the store had on removal, and forgets the record', async () => {
        const { store, settings, filled, sentRemoving, files } = await cycleOverAFilledStore(PACK_ROWS);

        expect(sentRemoving).toStrictEqual([]);
        expect(holdings(store, settings)).toEqual(filled);
        await expect(readInstallRecord(files, PROJECT, PACK)).resolves.toBeUndefined();
    });

    it.each(Object.keys(IMPORT_FORM_PACKS))('does the same for a %s pack', async (kind) => {
        const { made, sentAgain, sentRemoving, store, settings, filled } = await cycleOverAFilledStore(IMPORT_FORM_PACKS[kind]);

        expect(made.map((o) => o.adopted)).toEqual([true]);
        expect(sentAgain).toStrictEqual([]);
        expect(sentRemoving).toStrictEqual([]);
        expect(holdings(store, settings)).toEqual(filled);
    });
});

/**
 * DI-35 (live, 2026-12-04): an attribute the store had, the pack installed over it, then Clear Demo Data:
 * listed as if the pack were gone, uninstalled, cleared. The uninstall takes the product and the set, the
 * only things that led to the attribute, and the attribute was left in the store under "Done".
 */
describe('an attribute the store had, a pack installed over it, and the demo cleared', () => {
    const TIRE = 'winter_tire';
    const TIRE_PACK: PackItems = {
        attribute_sets: [{ attributeSet: { attribute_set_name: 'Tires' } }],
        product_attributes: [{ attribute: { attribute_code: TIRE, frontend_input: 'boolean' } }],
        attribute_assign_to_set: [{ attributeSetId: 'Tires', attributeCode: TIRE }],
        products: [{ product: { sku: 'cycle-tire', name: 'Cycle Tire', type_id: 'simple', attribute_set_id: 'Tires', price: 40 } }],
    };

    it('leaves nothing of it', async () => {
        const store = memoryStore();
        const access = commerce(store, configStore({ default: { [GRID]: '12' } }));
        const files = memoryFiles();
        await access.send('POST', 'products/attributes', { attribute: { attribute_code: TIRE, frontend_input: 'boolean' } });
        await installPack(await opened(access, files, []), TIRE_PACK);
        // The control: the store's own, so no record of the pack's lists it and its uninstall leaves it.
        expect((await readInstallRecord(files, PROJECT, PACK))?.created.map((o) => o.kind)).not.toContain('product_attributes');

        const shown = await planWipeFor(access.get, ['base'], { records: [] });
        expect(shown.check.records.product_attributes.removed).toEqual([TIRE]);
        await removePack(access, files, { projectPath: PROJECT, pack: PACK, alsoLeaving: alsoLeavingOf(shown) });
        expect([...store.attributes.keys()]).toContain(TIRE);
        const outcome = await clearShown(access, shown, { records: [] });

        expect([...store.attributes.keys()]).not.toContain(TIRE);
        expect(outcome).toMatchObject({ removed: { attributes: 1 }, failed: [] });
    });
});

/** DI-37: an admin the pack names only with its company is the pack's own, and follows its company. */
describe("a company's admin, in no customers row", () => {
    const { customers: _customers, ...NO_CUSTOMERS } = B2B_ROWS;

    /** The pack installed, then what the test does with it. */
    async function installedB2b(rows: PackItems = B2B_ROWS) {
        const store = memoryStore();
        const settings = configStore({ default: { [GRID]: '12' } });
        const access = commerce(store, settings);
        const files = memoryFiles();
        await installPack(await opened(access, files, []), rows);
        store.sent.length = 0;
        const adminOf = (email: string) => [...store.customers.values()].find((c) => c.email === email);
        const again = async (next: PackItems) => installPack(await opened(access, files, []), next);
        const sent = () => store.sent.map((c) => `${c.method} ${c.path}`);
        return { store, access, files, adminOf, again, sent };
    }

    it.each([['with customers', B2B_ROWS], ['without customers', NO_CUSTOMERS]])('goes after its company, when a pack %s no longer has that company', async (_what, rows) => {
        const { store, access, files, adminOf, again, sent } = await installedB2b(rows);
        const company = [...store.companies.values()].find((c) => c.company_name === 'Cycle Shop');
        const admin = adminOf(SHOP_ADMIN.email);
        const next = { ...rows, b2b_companies: [companyRow('Cycle Club', CLUB_ADMIN)] };

        expect((await previewed(access, files, next)).map((k) => [k.kind, k.remove])).toEqual([['customers', [SHOP_ADMIN.email]], ['b2b_companies', ['Cycle Shop']]]);
        const outcome = await again(next);

        expect(sent()).toEqual([`DELETE company/${company?.id}`, `DELETE customers/${admin?.id}`]);
        expect(outcome.notTakenOut).toStrictEqual([]);
        expect(adminOf(CLUB_ADMIN.email)).toBeDefined();
    });

    it('stays when the pack without customers is installed again, and goes with its company on uninstall', async () => {
        const { access, files, adminOf, again, sent } = await installedB2b(NO_CUSTOMERS);

        expect(await previewed(access, files, NO_CUSTOMERS)).toStrictEqual([]);
        await again(NO_CUSTOMERS);
        expect(sent()).toStrictEqual([]);
        await removePack(access, files, { projectPath: PROJECT, pack: PACK });

        expect(adminOf(CLUB_ADMIN.email)).toBeUndefined();
        expect(adminOf(SHOP_ADMIN.email)).toBeUndefined();
    });

    it('stays, and is not counted, when only the customers are installed again', async () => {
        const { access, files, again, sent } = await installedB2b();
        const onlyCustomers = { customer_groups: B2B_ROWS.customer_groups, customers: B2B_ROWS.customers };

        expect(await previewed(access, files, onlyCustomers)).toStrictEqual([]);
        await again(onlyCustomers);

        expect(sent()).toStrictEqual([]);
    });

    // Review F1: an update asks only for the types that changed, and this one changed companies alone.
    it('stays when the pack still has it as a customer and drops only its company, though only companies are asked for', async () => {
        const owner = { customer: { ...SHOP_ADMIN } };
        const held = { ...B2B_ROWS, customers: [...(B2B_ROWS.customers as unknown[]), owner] };
        const { store, adminOf, again, sent } = await installedB2b(held);
        const company = [...store.companies.values()].find((c) => c.company_name === 'Cycle Shop');
        const next = { ...held, b2b_companies: [companyRow('Cycle Club', CLUB_ADMIN)] };

        await again(askedRows(next, ['b2b_companies']));

        expect(sent()).toEqual([`DELETE company/${company?.id}`]);
        expect(adminOf(SHOP_ADMIN.email)).toBeDefined();
    });

    it('stays when the pack has it as a customer in the import form and drops its company', async () => {
        const exported = { customers_export: { source: { entity: 'customer_composite', items: [{ ...SHOP_ADMIN }] } } };
        const { adminOf, again } = await installedB2b({ ...NO_CUSTOMERS, ...exported });

        await again({ ...NO_CUSTOMERS, ...exported, b2b_companies: [companyRow('Cycle Club', CLUB_ADMIN)] });

        expect(adminOf(SHOP_ADMIN.email)).toBeDefined();
    });

    it('leaves the import form\'s customers alone in a pack that holds customers in both forms', async () => {
        const exported = { customers_export: { source: { entity: 'customer_composite', items: [{ email: 'coach@example.com', firstname: 'Cy', lastname: 'Coach' }] } } };
        const { adminOf, again, sent } = await installedB2b({ ...B2B_ROWS, ...exported });
        expect(adminOf('coach@example.com')).toBeDefined();

        await again(askedRows({ ...B2B_ROWS, ...exported }, ['b2b_companies']));

        expect(sent()).toStrictEqual([]);
    });

    it('stays when the SC changed its company and the pack no longer has it: Commerce would refuse it', async () => {
        const { store, again, sent } = await installedB2b();
        const shop = [...store.companies.values()].find((c) => c.company_name === 'Cycle Shop');
        if (shop) store.companies.set(Number(shop.id), { ...shop, city: 'Edited In Admin' });

        const outcome = await again({ ...B2B_ROWS, b2b_companies: [companyRow('Cycle Club', CLUB_ADMIN)] });

        expect(sent()).toStrictEqual([]);
        expect(outcome.kept).toEqual([{ kind: 'b2b_companies', key: 'Cycle Shop' }]);
    });

    it("is kept as the SC changed it, and counted as their change, as any customer is", async () => {
        const { store, access, files, adminOf, again, sent } = await installedB2b();
        const admin = adminOf(CLUB_ADMIN.email);
        if (admin) store.customers.set(Number(admin.id), { ...admin, firstname: 'Renamed' });

        // Its company too: a pack's company holds its admin's name, so the company reads as changed with it.
        const CHANGED = [['customers', CLUB_ADMIN.email], ['b2b_companies', 'Cycle Club']];
        expect((await previewed(access, files, B2B_ROWS)).map((k) => [k.kind, ...k.keep])).toEqual(CHANGED);
        const outcome = await again(B2B_ROWS);

        expect(sent()).toStrictEqual([]);
        expect(outcome.kept).toEqual(CHANGED.map(([kind, key]) => ({ kind, key })));
    });

    it.each([['with customers', B2B_ROWS], ['without customers', NO_CUSTOMERS]])('takes the name a newer pack %s gives it', async (_what, rows) => {
        const { store, adminOf, again, sent } = await installedB2b(rows);
        const id = adminOf(CLUB_ADMIN.email)?.id;
        const next = { ...rows, b2b_companies: [companyRow('Cycle Club', { ...CLUB_ADMIN, lastname: 'Newname' }), companyRow('Cycle Shop', SHOP_ADMIN)] };

        await again(next);

        expect(sent()).toContain(`PUT customers/${id}`);
        expect(adminOf(CLUB_ADMIN.email)?.lastname).toBe('Newname');
        store.sent.length = 0;
        expect((await again(next)).kept).toStrictEqual([]);
        expect(sent()).toStrictEqual([]);
    });

    it('sends nothing for an admin recorded before DI-37, which kept no hash of its row', async () => {
        const { files, again, sent } = await installedB2b();
        const recordPath = installRecordPath(PROJECT, PACK);
        const record = JSON.parse(files.data.get(recordPath) ?? '{}') as InstallRecord;
        const created = record.created.map(({ wrote, ...o }) => (o.kind === 'customers' && o.key !== 'member@example.com' ? o : { ...o, wrote }));
        files.data.set(recordPath, JSON.stringify({ ...record, created }));

        const outcome = await again(B2B_ROWS);

        expect(sent()).toStrictEqual([]);
        expect(outcome).toMatchObject({ kept: [], tookOut: [], notTakenOut: [] });
    });
});

describe('every data type proves "install again, nothing sent"', () => {
    const inCycle = new Set([PACK_ROWS, B2B_ROWS, ...Object.values(IMPORT_FORM_PACKS)].flatMap((pack) => Object.keys(pack)));

    it('has each kind the engine installs in a pack the cycle runs', () => {
        const unproven = INSTALLABLE_KINDS.filter((kind) => !inCycle.has(kind));

        expect(unproven).toStrictEqual([]);
    });
});
