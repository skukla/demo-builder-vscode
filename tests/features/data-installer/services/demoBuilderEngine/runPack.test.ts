/**
 * A whole pack: kinds install in the store's order, a kind the engine cannot install is refused
 * before any write, and removal walks the record newest first, dropping each object as it goes
 * (DI-5).
 */

import { CommerceReadError } from '@/features/app-builder/services/erpFillReaders';
import { installRecordPath, openInstallRecord, readInstallRecord } from '@/features/data-installer/services/demoBuilderEngine/installRecord';
import { removePack } from '@/features/data-installer/services/demoBuilderEngine/packRemoval';
import { INSTALLABLE_KINDS, PackRowsError, UnsupportedKindsError, installPack, packRowProblems } from '@/features/data-installer/services/demoBuilderEngine/runPack';
import { NOW, PACK, PROJECT, type SentCall, fakeContext, memoryFiles, page } from './demoBuilderEngine.testUtils';
import { GRID, configStore, row, storeContext } from './storeConfig.testUtils';import { PREPARING_UNINSTALL } from '@/features/data-installer/types';


describe('installPack', () => {
    it('runs the kinds the pack holds in the store\'s order, whatever order the pack lists them in', async () => {
        const ctx = await fakeContext({
            'products/attribute-sets/sets/list?searchCriteria[currentPage]=1&searchCriteria[pageSize]=100': { items: [], total_count: 0 },
        });
        const seen: string[] = [];

        await installPack(ctx, { source_items: { sourceItems: [] }, attribute_sets: [] }, (kind) => kind && seen.push(kind));

        expect(seen).toEqual(['attribute_sets', 'source_items']);
    });

    it('refuses a pack holding a kind it cannot install, before writing anything', async () => {
        const ctx = await fakeContext();

        await expect(installPack(ctx, { categories: { categories: [] }, aco_metadata: {}, aco_products: [] })).rejects.toThrow(
            new UnsupportedKindsError(['aco_metadata', 'aco_products']),
        );
        expect(ctx.sent).toStrictEqual([]);
    });

    // Step 14 item 2: the service checks every kind's shape before writing (`processDataPack.js` L394-398).
    it("checks every kind's rows before writing anything, and names each kind whose rows are wrong", async () => {
        const ctx = await fakeContext({ [page('products/attribute-sets/sets/list')]: { items: [], total_count: 0 } });
        const pack = {
            attribute_sets: [{ attributeSet: { attribute_set_name: 'Racks' } }],
            products: [{ product: { sku: 'vrrack' } }],
            coupons: [{ coupon: { rule_id: 'Spring' } }],
        };

        const refusal = installPack(ctx, pack);

        await expect(refusal).rejects.toThrow(PackRowsError);
        await expect(refusal).rejects.toThrow(/products are not in the shape.*coupons are not in the shape/su);
        expect(ctx.sent).toStrictEqual([]);
    });

    it('finds nothing wrong with rows every kind can read', () => {
        expect(packRowProblems({ attribute_sets: [], categories: { categories: [] }, b2b_shared_catalog_products: { catalogs: [] } })).toStrictEqual([]);
    });

    it('names a shared catalog assignment kind and a store configuration kind whose rows are wrong', () => {
        const problems = packRowProblems({ b2b_shared_catalog_products: { catalogs: [{ name: 'Retail' }] }, store_config: [{ path: 'web/unsecure/base_url', value: 'x', scope: 'default' }] });

        expect(problems).toEqual([expect.stringMatching(/shared catalog products/u), expect.stringMatching(/store configuration cannot be installed/iu)]);
    });

    // Step 08: groups before the products whose tier prices name them; customers before the
    // companies that make them admins; catalogs and companies before what is assigned to them.
    it('names, in order, every kind it installs', () => {
        expect(INSTALLABLE_KINDS).toEqual([
            'attribute_sets',
            'product_attributes',
            'attribute_assign_to_set',
            'categories',
            'customer_groups',
            'stocks',
            'sources',
            'stock_source_links',
            'products',
            // Products in the service's import form, in the service's place (2026-11-06).
            'product_export',
            // Step 11: gift cards after the products, as the service makes them.
            'giftcards',
            'source_items',
            // Customers in the service's import form, in the service's place (2026-11-06).
            'customers_export',
            'customers',
            // Step 11: cart rules and their coupons, before a shared catalog renames a group they name.
            'cart_rules',
            'coupons',
            'b2b_shared_catalogs',
            'b2b_companies',
            'b2b_shared_catalog_company_assignments',
            'b2b_shared_catalog_categories',
            'b2b_shared_catalog_products',
            // Step 09: a pack's store settings, once its data is in.
            'store_config',
        ]);
    });

    it('installs every kind the five kept packs with cart rules, coupons or gift cards hold, their bulk product form too', () => {
        // Health & Beauty, Carvello and wknd main (read 2026-10-30); Luma and Venia eds-compatible (get_datapack).
        const kinds = ['cart_rules', 'coupons', 'giftcards', 'customer_groups', 'customers', 'categories', 'products', 'stocks', 'sources', 'stock_source_links', 'source_items'];

        expect(kinds.filter((kind) => !INSTALLABLE_KINDS.includes(kind))).toStrictEqual([]);
        // The service's import form of products (`productExportKind.ts`, 2026-11-06).
        expect(INSTALLABLE_KINDS).toContain('product_export');
    });

    it("installs every one of Bodea's fourteen kinds", () => {
        const bodea = ['product_attributes', 'attribute_sets', 'customer_groups', 'customers', 'categories', 'products', 'stock_source_links', 'source_items', 'b2b_companies', 'b2b_shared_catalogs', 'b2b_shared_catalog_company_assignments', 'b2b_shared_catalog_categories', 'b2b_shared_catalog_products', 'attribute_assign_to_set'];

        expect(bodea.filter((kind) => !INSTALLABLE_KINDS.includes(kind))).toStrictEqual([]);
    });
});

describe('removePack', () => {
    async function recorded(files: ReturnType<typeof memoryFiles>) {
        const recorder = await openInstallRecord(files, PROJECT, PACK, NOW);
        await recorder.record({ kind: 'categories', id: '41' });
        await recorder.record({ kind: 'products', id: 'vrrack' });
    }

    it('takes back what the record lists, newest first, then deletes the record', async () => {
        const files = memoryFiles();
        await recorded(files);
        const ctx = await fakeContext();

        const result = await removePack(ctx, files, { projectPath: PROJECT, pack: PACK });

        expect(ctx.sent).toEqual<SentCall[]>([
            { method: 'DELETE', path: 'products/vrrack', body: undefined },
            { method: 'DELETE', path: 'categories/41', body: undefined },
        ]);
        expect(result).toEqual({ removed: 2, noRecord: false, kept: [], refused: [] });
        expect(files.data.has(installRecordPath(PROJECT, PACK))).toBe(false);
    });

    // Walk F187 (owner, 2026-11-16): what the store had before the datapack (Create took it, or an
    // install matched it) stays in the store; it leaves the record only.
    it('leaves in the store what the store had before, taking back only what the engine made', async () => {
        const files = memoryFiles();
        const recorder = await openInstallRecord(files, PROJECT, PACK, NOW);
        await recorder.record({ kind: 'categories', id: '41', key: 'Server Racks', adopted: true });
        await recorder.record({ kind: 'products', id: 'vrrack' });
        // Still in the store: one deleted since is not counted as left (DI-43).
        const ctx = await fakeContext({ 'categories/41': { id: 41, name: 'Server Racks', parent_id: 2, path: '1/2/41' } });

        const result = await removePack(ctx, files, { projectPath: PROJECT, pack: PACK });

        expect(ctx.sent).toEqual<SentCall[]>([{ method: 'DELETE', path: 'products/vrrack', body: undefined }]);
        // DI-20: counted by data type, so the SC is told what stayed.
        expect(result).toEqual({ removed: 1, noRecord: false, kept: [], refused: [], leftAsFound: { categories: 1 } });
        expect(files.data.has(installRecordPath(PROJECT, PACK))).toBe(false);
    });

    it('CONTROL: a record of only what the store had sends nothing and is forgotten', async () => {
        const files = memoryFiles();
        const recorder = await openInstallRecord(files, PROJECT, PACK, NOW);
        await recorder.record({ kind: 'categories', id: '41', key: 'Server Racks', adopted: true });
        const ctx = await fakeContext();

        await removePack(ctx, files, { projectPath: PROJECT, pack: PACK });

        expect(ctx.sent).toStrictEqual([]);
        expect(files.data.has(installRecordPath(PROJECT, PACK))).toBe(false);
    });

    // Walk F161 (owner, 2026-11-16): the uninstall says what it does now, and how far, by data type. It
    // was one bare count over every type ("10 of 10"), and nothing at all while it read what to take back.
    it('says it is preparing to uninstall, then each type with its own count', async () => {
        const files = memoryFiles();
        await recorded(files);
        const ctx = await fakeContext();
        const progress = jest.fn();

        await removePack(ctx, files, { projectPath: PROJECT, pack: PACK, progress });

        expect(progress.mock.calls.map(([line]) => line)).toEqual([PREPARING_UNINSTALL, '0 of 1 products', '1 of 1 products', '1 of 1 categories']);
    });

    it('leaves what Commerce refuses in the store and the record on disk, so removing again tries it again', async () => {
        const files = memoryFiles();
        await recorded(files);
        const ctx = await fakeContext({}, (call) => {
            if (call.path === 'categories/41') throw new CommerceReadError('Commerce answered 400 for categories/41: {"message":"Cannot delete."}', 400);
            return true;
        });

        const logged: string[] = [];

        const result = await removePack(ctx, files, { projectPath: PROJECT, pack: PACK, log: (line) => void logged.push(line) });

        // DI-20: the log said "took everything back" over a refusal.
        expect(logged.some((line) => line.includes('took everything back'))).toBe(false);
        expect(logged.some((line) => line.includes('took back 1, Commerce refused 1'))).toBe(true);
        expect(result.refused).toEqual([{ kind: 'categories', key: '41', reason: 'Cannot delete.' }]);
        expect(result.removed).toBe(1);
        expect((await readInstallRecord(files, PROJECT, PACK))?.created).toEqual([{ kind: 'categories', id: '41' }]);
    });

    it('keeps a set the pack made that holds products the SC added, taking out only what the pack put in', async () => {
        const files = memoryFiles();
        const recorder = await openInstallRecord(files, PROJECT, PACK, NOW);
        await recorder.record({ kind: 'attribute_sets', id: '12' });
        await recorder.record({ kind: 'products', id: 'vrrack' });
        const ctx = await fakeContext({
            [page('products', '&searchCriteria[filterGroups][0][filters][0][field]=attribute_set_id&searchCriteria[filterGroups][0][filters][0][value]=12&fields=total_count,items[sku]')]: {
                items: [{ sku: 'vrrack' }, { sku: 'their-a' }, { sku: 'their-b' }],
                total_count: 3,
            },
            'products/attribute-sets/12': { attribute_set_id: 12, attribute_set_name: 'Racks' },
        });

        const result = await removePack(ctx, files, { projectPath: PROJECT, pack: PACK });

        expect(ctx.sent).toEqual<SentCall[]>([{ method: 'DELETE', path: 'products/vrrack', body: undefined }]);
        expect(result.removed).toBe(1);
        expect(result.kept).toEqual([expect.objectContaining({ kind: 'set', name: 'Racks', count: 2, holds: 'product' })]);
        // Still on the record, so a later removal takes it once the SC's products are gone.
        expect((await readInstallRecord(files, PROJECT, PACK))?.created).toEqual([{ kind: 'attribute_sets', id: '12' }]);
    });

    describe('an attribute place in a set the removal deletes too', () => {
        const SET_READS = {
            [page('products', '&searchCriteria[filterGroups][0][filters][0][field]=attribute_set_id&searchCriteria[filterGroups][0][filters][0][value]=12&fields=total_count,items[sku]')]: { items: [], total_count: 0 },
            'products/attribute-sets/12': { attribute_set_id: 12, attribute_set_name: 'Racks' },
        };
        async function setWithPlaces(files: ReturnType<typeof memoryFiles>) {
            const recorder = await openInstallRecord(files, PROJECT, PACK, NOW);
            await recorder.record({ kind: 'attribute_sets', id: '12' });
            await recorder.record({ kind: 'attribute_assign_to_set', id: '12/color' });
            await recorder.record({ kind: 'attribute_assign_to_set', id: '12/size' });
        }

        // Live, 2026-11-06: Luma's removal sent about 540 of these before deleting the sets themselves.
        it('is not sent on its own: Commerce takes it with the set, and both leave the record', async () => {
            const files = memoryFiles();
            await setWithPlaces(files);
            const ctx = await fakeContext(SET_READS);

            const result = await removePack(ctx, files, { projectPath: PROJECT, pack: PACK });

            expect(ctx.sent).toEqual<SentCall[]>([{ method: 'DELETE', path: 'products/attribute-sets/12', body: undefined }]);
            expect(result).toMatchObject({ removed: 3, kept: [] });
            expect(files.data.has(installRecordPath(PROJECT, PACK))).toBe(false);
        });

        it('stays on the record when the set is refused, for the next removal to take', async () => {
            const files = memoryFiles();
            await setWithPlaces(files);
            const ctx = await fakeContext(SET_READS, () => {
                throw new CommerceReadError('Commerce answered 500', 500);
            });

            await expect(removePack(ctx, files, { projectPath: PROJECT, pack: PACK })).rejects.toThrow('Commerce answered 500');
            expect((await readInstallRecord(files, PROJECT, PACK))?.created.map((o) => o.id)).toEqual(['12', '12/color', '12/size']);
        });
    });

    it('answers that there is no record when this engine never installed the pack', async () => {
        const ctx = await fakeContext();

        await expect(removePack(ctx, memoryFiles(), { projectPath: PROJECT, pack: PACK })).resolves.toEqual({ removed: 0, noRecord: true, kept: [], refused: [] });
        expect(ctx.sent).toStrictEqual([]);
    });

    it('stops at an object Commerce refuses, keeping it and the older ones on the record', async () => {
        const files = memoryFiles();
        await recorded(files);
        const ctx = await fakeContext({}, (call) => {
            if (call.path === 'categories/41') throw new CommerceReadError('Commerce answered 500', 500);
            return true;
        });

        await expect(removePack(ctx, files, { projectPath: PROJECT, pack: PACK })).rejects.toThrow(
            'Could not take back categories 41: Commerce answered 500',
        );
        expect((await readInstallRecord(files, PROJECT, PACK))?.created).toEqual([{ kind: 'categories', id: '41' }]);
    });
});

describe("a pack's store settings (step 09)", () => {
    it('installs them through the whole-pack install, and says what it set and what it kept', async () => {
        const store = configStore({ default: { [GRID]: '12' } });
        const ctx = await storeContext(store);

        const first = await installPack(ctx, { store_config: [row(GRID, '24')] });
        store.state.default[GRID] = '48';
        ctx.session.settings = undefined;
        const again = await installPack(ctx, { store_config: [row(GRID, '24')] });

        expect(first.settings?.changes).toEqual([`${GRID}: 12 → 24`]);
        expect(again.kept).toEqual([{ kind: 'store_config', key: `${GRID}@default` }]);
    });

    it('puts them back on removal, says what it put back, and forgets the record', async () => {
        const files = memoryFiles();
        const recorder = await openInstallRecord(files, PROJECT, PACK, NOW);
        await recorder.record({ kind: 'store_config', id: `${GRID}@default`, key: `${GRID}@default`, previous: { path: GRID, scope: 'default', stored: '12', effective: '12', wrote: '24' } });
        const store = configStore({ default: { [GRID]: '24' } });
        const ctx = await storeContext(store);

        const result = await removePack(ctx, files, { projectPath: PROJECT, pack: PACK });

        expect(store.state.default[GRID]).toBe('12');
        expect(result.settings?.changes).toEqual([`${GRID}: 24 → 12`]);
        expect(files.data.has(installRecordPath(PROJECT, PACK))).toBe(false);
    });
});
