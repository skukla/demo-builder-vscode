/**
 * An uninstall that kept something, then the next one (DI-39). Live, 2026-12-04: an uninstall kept a
 * shared catalog for the SC's company in it and deleted the pack's own companies and categories. The SC
 * took their company out and uninstalled again, and was asked about "12 items changed since install":
 * the places those companies and categories had in the catalog, which had gone with them.
 *
 * Every door removes through `removeRecordedPack` (Uninstall, Clear, Reset, Delete and a switch), and
 * every door asks what `changesFromPreview` reads, so both are the real ones here, over `memoryStore`.
 */

import { PACK, PROJECT, memoryFiles } from './demoBuilderEngine.testUtils';
import { memoryStore } from './memoryStore.testUtils';
import { B2B_ROWS, PACK_ROWS, TARGET, commerce, opened } from './packCycle.testUtils';
import { GRID, configStore } from './storeConfig.testUtils';
import { CommerceReadError } from '@/features/app-builder/services/erpFillReaders';
import { changesFromPreview } from '@/features/data-installer/removalChanges';
import { removeRecordedPack } from '@/features/data-installer/services/demoBuilderEngine/engineRemoval';
import {
    type InstallRecord,
    installRecordPath,
    readInstallRecord,
} from '@/features/data-installer/services/demoBuilderEngine/installRecord';
import {
    type PackItems,
    installPack,
} from '@/features/data-installer/services/demoBuilderEngine/runPack';
import { previewChanges } from '@/features/data-installer/services/demoBuilderEngine/storeChanges';
import type { CommerceCompany } from '@/types/commerceWire';
import { COMPANY_21 } from '../../../../helpers/commerceB2bFixtures';

async function installed(rows: PackItems) {
    const store = memoryStore();
    const real = commerce(store, configStore({ default: { [GRID]: '12' } }));
    /** What Commerce answers a delete of a shared catalog with, instead of deleting it. */
    const refusal: { catalogDelete?: Error } = {};
    const access: typeof real = {
        get: real.get,
        send: async (method, path, ...rest) => {
            if (refusal.catalogDelete && method === 'DELETE' && path.startsWith('sharedCatalog/'))
                throw refusal.catalogDelete;
            return real.send(method, path, ...rest);
        },
    };
    const files = memoryFiles();
    await installPack(await opened(access, files, []), rows);
    const deps = {
        commerce: async () => access,
        readPack: async () => rows,
        describe: async () => ({ displayName: 'Cycle' }),
        projectPath: PROJECT,
        target: TARGET,
        files,
        log: () => undefined,
    };
    return {
        store,
        files,
        refusal,
        changes: async () => changesFromPreview(await previewChanges(deps, PACK, 'library')),
        uninstall: () =>
            removeRecordedPack(access, files, {
                projectPath: PROJECT,
                pack: PACK,
                log: () => undefined,
                progress: () => undefined,
            }),
        left: async () =>
            (await readInstallRecord(files, PROJECT, PACK))?.created.map((o) => o.kind).sort(),
    };
}

describe("a shared catalog kept for a company of the SC's", () => {
    /** The SC's own company in the pack's catalog. */
    async function withTheirCompany(rows: PackItems = B2B_ROWS) {
        const made = await installed(rows);
        const catalog = [...made.store.catalogs.values()].find((c) => c.name === 'Cycle Club');
        const held = made.store.catalogHoldings.get(Number(catalog?.id));
        const theirs: CommerceCompany = {
            ...COMPANY_21,
            id: 900,
            company_name: 'Theirs',
            company_email: 'office@theirs.example.com',
            super_user_id: 901,
            customer_group_id: catalog?.customer_group_id,
        };
        made.store.companies.set(900, theirs);
        held?.companies.push(900);
        const takeOut = () => {
            made.store.companies.set(900, { ...theirs, customer_group_id: 1 });
            if (held) held.companies = held.companies.filter((id) => id !== 900);
        };
        return { ...made, held, takeOut };
    }

    it('leaves only the catalog and its group on the record, and nothing that reads as a change', async () => {
        const { uninstall, changes, left, held } = await withTheirCompany();

        expect((await uninstall()).leftInStore).toBe(true);

        expect(await left()).toEqual(['b2b_shared_catalogs', 'customer_groups']);
        expect(held).toEqual({ companies: [900], products: [], categories: [] });
        expect(await changes()).toEqual({ count: 0, kinds: [] });
    });

    it('goes at the next uninstall once their company is out, and the record with it', async () => {
        const { uninstall, changes, left, takeOut, store } = await withTheirCompany();
        await uninstall();
        takeOut();

        expect(await changes()).toEqual({ count: 0, kinds: [] });
        const again = await uninstall();

        expect(again.leftInStore).toBe(false);
        expect([...store.catalogs.values()].map((c) => c.name)).toEqual(['Default (General)']);
        expect(await left()).toBeUndefined();
    });

    // Review F2: what an uninstall before this fix left on the record.
    it('drops the places of companies an earlier version left on the record', async () => {
        const { uninstall, changes, left, files, store } = await withTheirCompany();
        await uninstall();
        const catalog = [...store.catalogs.values()].find((c) => c.name === 'Cycle Club');
        const recordPath = installRecordPath(PROJECT, PACK);
        const record = JSON.parse(files.data.get(recordPath) ?? '{}') as InstallRecord;
        const stale = {
            kind: 'b2b_shared_catalog_company_assignments',
            id: `${catalog?.id}/777`,
            key: 'Cycle Club/Cycle Club',
            fingerprint: 'f',
            wrote: 'w',
        };
        const created = [...record.created, stale];
        files.data.set(recordPath, JSON.stringify({ ...record, created }));
        expect((await changes()).count).toBe(1);

        await uninstall();

        expect(await left()).toEqual(['b2b_shared_catalogs', 'customer_groups']);
        expect((await changes()).count).toBe(0);
    });

    it('still asks about a change the SC makes after the first uninstall', async () => {
        const { uninstall, changes, store } = await withTheirCompany();
        await uninstall();
        for (const [id, catalog] of store.catalogs)
            if (catalog.name === 'Cycle Club')
                store.catalogs.set(id, { ...catalog, tax_class_id: 7 });

        expect((await changes()).kinds.map((k) => k.kind)).toEqual(['b2b_shared_catalogs']);
    });

    it("keeps the place of the store's own category on the record while the catalog stays", async () => {
        const own = {
            category: {
                name: 'Their Racks',
                parent_id: 2,
                custom_attributes: [{ attribute_code: 'url_key', value: 'their-racks' }],
            },
        };
        const { categories: _categories, ...rows } = B2B_ROWS;
        const store = {
            ...rows,
            b2b_shared_catalog_categories: {
                catalogs: [{ name: 'Cycle Club', categories: [{ id: 'their-racks' }] }],
            },
        };
        const made = await withTheirCompanyOver(own, store);

        await made.uninstall();

        expect(await made.left()).toEqual([
            'b2b_shared_catalog_categories',
            'b2b_shared_catalogs',
            'customer_groups',
        ]);
        expect(await made.changes()).toEqual({ count: 0, kinds: [] });
    });

    /** The same, over a store that already has a category the pack assigns. */
    async function withTheirCompanyOver(category: unknown, rows: PackItems) {
        const store = memoryStore();
        const access = commerce(store, configStore({ default: {} }));
        await access.send('POST', 'categories', category);
        const files = memoryFiles();
        await installPack(await opened(access, files, []), rows);
        const catalog = [...store.catalogs.values()].find((c) => c.name === 'Cycle Club');
        store.catalogHoldings.get(Number(catalog?.id))?.products.push('theirs');
        const target = {
            projectPath: PROJECT,
            pack: PACK,
            log: () => undefined,
            progress: () => undefined,
        };
        const deps = {
            commerce: async () => access,
            readPack: async () => rows,
            describe: async () => ({ displayName: 'Cycle' }),
            projectPath: PROJECT,
            target: TARGET,
            files,
            log: () => undefined,
        };
        return {
            uninstall: () => removeRecordedPack(access, files, target),
            left: async () =>
                (await readInstallRecord(files, PROJECT, PACK))?.created.map((o) => o.kind).sort(),
            changes: async () => changesFromPreview(await previewChanges(deps, PACK, 'library')),
        };
    }
});

// Review F1: the companies go before the catalog, so the catalog's delete is not what ends their places.
describe('a shared catalog Commerce would not delete', () => {
    it.each([
        ['refused', new CommerceReadError('Commerce answered 400: in use', 400)],
        ['never answered', new CommerceReadError('Commerce answered 503', 503)],
    ])('leaves nothing that reads as a change when its delete is %s', async (_how, error) => {
        const { uninstall, changes, refusal } = await installed(B2B_ROWS);
        refusal.catalogDelete = error;
        const outcome = await uninstall().then(
            () => 'finished',
            () => 'stopped'
        );
        expect(outcome).toBe(error.status === 400 ? 'finished' : 'stopped');

        expect(await changes()).toEqual({ count: 0, kinds: [] });
    });
});

describe('something kept that the rest going changes', () => {
    const PRODUCT = 'Magento\\SalesRule\\Model\\Rule\\Condition\\Product';

    // The rule tested a category of the pack's: with the category gone, Commerce has no name for it.
    it("a cart rule with a coupon of the SC's, that named a category now gone", async () => {
        const rows: PackItems = {
            categories: PACK_ROWS.categories,
            cart_rules: [
                {
                    rule: {
                        name: 'Cycle Ten',
                        is_active: true,
                        simple_action: 'by_percent',
                        discount_amount: 10,
                        action_condition: {
                            condition_type: `${PRODUCT}\\Combine`,
                            conditions: [
                                {
                                    condition_type: PRODUCT,
                                    operator: '==',
                                    attribute_name: 'category_ids',
                                    value: 'cycle-racks',
                                },
                            ],
                        },
                    },
                },
            ],
        };
        const { store, changes, uninstall, left } = await installed(rows);
        const rule = [...store.rules.values()][0];
        store.coupons.set(900, { coupon_id: 900, rule_id: Number(rule.rule_id), code: 'THEIRS' });
        expect(await changes()).toEqual({ count: 0, kinds: [] });

        await uninstall();

        expect(await left()).toEqual(['cart_rules']);
        expect(await changes()).toEqual({ count: 0, kinds: [] });
    });
});
