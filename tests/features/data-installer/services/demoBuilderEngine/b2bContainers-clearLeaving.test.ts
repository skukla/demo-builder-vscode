/**
 * DI-24: Clear Demo Data uninstalls the datapack first, then deletes everything else on the demo's
 * websites. The uninstall is told what that clearing deletes next (`alsoLeaving`), so a container the
 * pack made that holds only those things is taken out rather than kept. Kept, it would stay on the
 * install record, and the clearing leaves alone whatever a record lists: the company and the SC's
 * own buyer in it would both survive a Clear.
 *
 * Told nothing (a plain Uninstall), the same containers are kept, as before.
 */

import { filterBy } from '@/features/data-installer/services/demoBuilderEngine/b2bReads';
import type { CreatedObject } from '@/features/data-installer/services/demoBuilderEngine/installRecord';
import { containersLine, decideRemovals } from '@/features/data-installer/services/demoBuilderEngine/removers';
import type { StoreCategory } from '@/features/data-installer/services/demoBuilderEngine/productLookups';
import { alsoLeavingOf, planWipeFor } from '@/features/data-installer/services/demoDataWipe/wipePlan';
import type { AlsoLeaving } from '@/features/data-installer/services/importRequest';
import { fakeContext, page } from './demoBuilderEngine.testUtils';
import { sandbox } from '../demoDataWipe/wipe.testUtils';
import { ADMIN_64, BUYER_65, b2bInstance } from '../../../../helpers/commerceWipeInstanceFixtures';

const obj = (kind: string, id: string, extra: Partial<CreatedObject> = {}): CreatedObject => ({ kind, id, ...extra });

describe('a company the pack made, holding a buyer the SC added', () => {
    const COMPANY = obj('b2b_companies', '30', { key: 'Altura', previous: { superUserId: 52 } });
    const ADMIN = obj('customers', '52', { key: 'admin.altura@example.com' });
    const store = () =>
        fakeContext({
            'hierarchy/30': [{ entity_id: 52, entity_type: 'customer', children: [{ entity_id: 77, entity_type: 'customer' }] }],
            'company/30': { company_name: 'Altura' },
        });

    it('is taken out, with its admin, when the clearing deletes that buyer next', async () => {
        const ctx = await store();
        const leaving: AlsoLeaving = { customers: ['77'] };

        const { take, kept } = await decideRemovals(ctx.get, [COMPANY, ADMIN], { alsoLeaving: leaving });

        expect(kept).toStrictEqual([]);
        expect(take).toEqual([COMPANY, ADMIN]);
    });

    it('is still kept by a plain uninstall, which is told nothing', async () => {
        const ctx = await store();

        const { take, kept } = await decideRemovals(ctx.get, [COMPANY, ADMIN]);

        expect(take).toStrictEqual([]);
        expect(containersLine(kept)).toBe('Kept the company Altura and its admin admin.altura@example.com: it holds 1 customer you added.');
    });
});

describe('a customer group the pack made', () => {
    const GROUP = obj('customer_groups', '31', { key: 'Platinum Buyer' });
    const store = () =>
        fakeContext({
            [page('customers/search', filterBy('group_id', 31))]: { items: [{ id: 80 }] },
            [page('company', filterBy('customer_group_id', 31))]: { items: [{ id: 90 }] },
            [page('sharedCatalog')]: { items: [{ id: 95, name: 'Their Catalog', customer_group_id: 31 }] },
            [page('salesRules/search')]: { items: [{ rule_id: 7, name: 'Their Rule', customer_group_ids: [31] }] },
            'customerGroups/31': { id: 31, code: 'Platinum Buyer' },
        });

    it('is taken out when the customers, companies, catalogs and cart rules using it all leave with the clearing', async () => {
        const ctx = await store();
        const leaving: AlsoLeaving = { customers: ['80'], companies: ['90'], sharedCatalogs: ['95'], cartRules: ['7'] };

        const { take, kept } = await decideRemovals(ctx.get, [GROUP], { alsoLeaving: leaving });

        expect(kept).toStrictEqual([]);
        expect(take).toEqual([GROUP]);
    });

    it('is kept while one thing using it stays, even when the rest leave', async () => {
        const ctx = await store();
        const leaving: AlsoLeaving = { customers: ['80'], companies: ['90'], sharedCatalogs: ['95'] };

        const { kept } = await decideRemovals(ctx.get, [GROUP], { alsoLeaving: leaving });

        expect(containersLine(kept)).toBe('Kept the customer group Platinum Buyer: it holds 1 cart rule you added.');
    });
});

describe('a shared catalog the pack made', () => {
    const CATALOG = obj('b2b_shared_catalogs', '41', { key: 'Platinum Buyer', previous: { held: { companies: [], products: [], categories: [] } } });
    const store = (extra: Record<string, unknown> = {}) =>
        fakeContext({
            // No group on it, so it is decided alone.
            'sharedCatalog/41': { id: 41, name: 'Platinum Buyer', type: 0 },
            'sharedCatalog/41/companies': JSON.stringify(['9']),
            'sharedCatalog/41/categories': [77],
            'sharedCatalog/41/products': ['my-own'],
            ...extra,
        });

    it('is taken out when the company, product and category the SC put in it leave with the clearing', async () => {
        const ctx = await store();
        const leaving: AlsoLeaving = { companies: ['9'], skus: ['my-own'], categories: ['77'] };

        const { take, kept } = await decideRemovals(ctx.get, [CATALOG], { alsoLeaving: leaving });

        expect(kept).toStrictEqual([]);
        expect(take).toEqual([CATALOG]);
    });

    it('is still kept by a plain uninstall, which is told nothing', async () => {
        const ctx = await store();

        const { kept } = await decideRemovals(ctx.get, [CATALOG]);

        expect(containersLine(kept)).toBe('Kept the shared catalog Platinum Buyer: it holds 1 product, 1 category and 1 company you added.');
    });

    it('is taken out when the customer group it uses leaves with the clearing, rather than kept for the group', async () => {
        const ctx = await store({
            'sharedCatalog/41': { id: 41, name: 'Platinum Buyer', type: 0, customer_group_id: 24 },
            'customerGroups/24': { id: 24, code: 'Their Buyers' },
        });
        const leaving: AlsoLeaving = { companies: ['9'], skus: ['my-own'], categories: ['77'], customerGroups: ['24'] };

        const { kept } = await decideRemovals(ctx.get, [CATALOG], { alsoLeaving: leaving });

        expect(kept).toStrictEqual([]);
    });

    it('is kept while it holds a company this removal keeps, though the clearing would delete that company', async () => {
        // The pack's company 9 holds the SC's buyer 77, who stays: the company is kept, so it stays in the catalog.
        const ctx = await store({
            'hierarchy/9': [{ entity_id: 52, entity_type: 'customer', children: [{ entity_id: 77, entity_type: 'customer' }] }],
            'company/9': { company_name: 'Altura', super_user_id: 52 },
        });
        const leaving: AlsoLeaving = { companies: ['9'], skus: ['my-own'], categories: ['77'] };

        const { kept } = await decideRemovals(ctx.get, [obj('b2b_companies', '9'), CATALOG], { alsoLeaving: leaving });

        expect(kept.map((k) => k.kind)).toEqual(['company', 'shared catalog']);
        expect(containersLine([kept[1]])).toBe('Kept the shared catalog Platinum Buyer: it holds 1 company you added.');
    });
});

describe("Clear's own plan, handed to the uninstall (the store it ran on)", () => {
    // The pack made company 28 and its admin 64; the SC added buyer 65 to it (live shape, 2026-10-30).
    const PACK_MADE = [obj('b2b_companies', '28', { previous: { superUserId: 64 } }), obj('customers', '64')];

    it('takes the company and its admin, since the plan deletes the buyer the SC added', async () => {
        const store = sandbox({ products: [], orders: [], customers: [ADMIN_64, BUYER_65], instance: b2bInstance() });
        // Planned as if the datapack were already uninstalled, as Clear's check plans it.
        const plan = await planWipeFor(store.get, ['tailspin_test_website'], { records: [] });

        const told = await decideRemovals(store.get, PACK_MADE, { alsoLeaving: alsoLeavingOf(plan) });
        const plain = await decideRemovals(store.get, PACK_MADE);

        expect(plan.customerIds).toContain(String(BUYER_65.id));
        expect(told).toEqual({ take: PACK_MADE, kept: [] });
        expect(plain.take).toStrictEqual([]);
    });
});

describe('a category the pack made', () => {
    const category = (id: number, name: string, children: string): StoreCategory => ({ id, name, path: `1/2/${id}`, children });

    it('is taken out when the SC\'s category under it leaves with the clearing', async () => {
        const ctx = await fakeContext({ 'categories/41': category(41, 'Racks', '88') });

        expect((await decideRemovals(ctx.get, [obj('categories', '41')])).kept).toHaveLength(1);
        expect((await decideRemovals(ctx.get, [obj('categories', '41')], { alsoLeaving: { categories: ['88'] } })).kept).toStrictEqual([]);
    });
});
