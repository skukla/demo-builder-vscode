/**
 * DI-25 (owner, 2026-11-30, the detach design): an uninstall never deletes what the pack did not
 * make. Commerce cannot prove what the SC created, so a product or category merely LINKED to a pack
 * container may predate the pack. Before the removal decides, it takes products and categories the
 * pack did not make out of the pack's shared catalogs, through the catalog's own unassign route, so
 * the catalog empties and goes while they stay in the store; the result says so.
 *
 * What has no proven way out stays as before: a company holding a customer the pack did not make, a
 * customer group someone else uses, a category holding a product the pack did not make, and a
 * company assigned to the pack's catalog (unassigning it moves it, and every customer in it, to
 * General: live 2026-10-30) are kept, named in the note. Nothing the pack did not make is deleted.
 *
 * Through `removePack`, the engine's one removal, on the path-table fake whose catalog answers move
 * when an unassign is sent.
 */

import { filterBy } from '@/features/data-installer/services/demoBuilderEngine/b2bReads';
import { type CreatedObject, openInstallRecord, readInstallRecord } from '@/features/data-installer/services/demoBuilderEngine/installRecord';
import { detachedLine } from '@/features/data-installer/services/demoBuilderEngine/catalogDetach';
import { removeRecordedPack } from '@/features/data-installer/services/demoBuilderEngine/engineRemoval';
import { removePack } from '@/features/data-installer/services/demoBuilderEngine/packRemoval';
import { CommerceReadError } from '@/features/app-builder/services/erpFillReaders';
import { NOW, PACK, PROJECT, by, fakeContext, memoryFiles, page } from './demoBuilderEngine.testUtils';

const obj = (kind: string, id: string, extra: Partial<CreatedObject> = {}): CreatedObject => ({ kind, id, ...extra });

/** The pack made the shared catalog Gold (41), holding nothing when made, on no customer group. */
const CATALOG = obj('b2b_shared_catalogs', '41', { key: 'Gold', previous: { held: { companies: [], products: [], categories: [] } } });

interface CatalogHolds {
    products: string[];
    categories: number[];
    companies: string[];
}

/** The products in a category, as the removal's decision asks for them. */
const productsIn = (categoryId: string) => page('products', `${by('category_id', categoryId)}&fields=total_count,items[sku]`);

/** A store whose catalog 41 holds these, and drops what an unassign names, as Commerce does. */
async function storeWithCatalog(holds: CatalogHolds, more: Record<string, unknown> = {}, refuse: readonly string[] | ((call: { path: string; body: unknown }) => boolean) = []) {
    const ctx = await fakeContext(
        {
            'sharedCatalog/41': { id: 41, name: 'Gold', type: 0 },
            'sharedCatalog/41/products': () => holds.products,
            'sharedCatalog/41/categories': () => holds.categories,
            'sharedCatalog/41/companies': () => JSON.stringify(holds.companies),
            ...more,
        },
        (call) => {
            const refused = typeof refuse === 'function' ? refuse(call) : refuse.some((route) => call.path === `sharedCatalog/41/${route}`);
            if (refused) throw new CommerceReadError('Commerce answered 400: The shared catalog could not be saved.', 400);
            const body = call.body as { products?: Array<{ sku: string }>; categories?: Array<{ id: number }> };
            if (call.path === 'sharedCatalog/41/unassignProducts') holds.products = holds.products.filter((sku) => !body.products?.some((p) => p.sku === sku));
            // Assigning what the catalog holds already changes nothing (a question for the live cycle).
            if (call.path === 'sharedCatalog/41/assignProducts') holds.products = [...new Set([...holds.products, ...(body.products ?? []).map((p) => p.sku)])];
            if (call.path === 'sharedCatalog/41/assignCategories') holds.categories = [...new Set([...holds.categories, ...(body.categories ?? []).map((c) => c.id)])];
            if (call.path === 'sharedCatalog/41/unassignCategories') holds.categories = holds.categories.filter((id) => !body.categories?.some((c) => c.id === id));
            return true;
        },
    );
    return ctx;
}

/** The pack's record, listing these, and the removal of it. */
async function remove(ctx: Awaited<ReturnType<typeof fakeContext>>, created: CreatedObject[], alsoLeaving?: { skus?: string[] }) {
    const files = memoryFiles();
    const recorder = await openInstallRecord(files, PROJECT, PACK, NOW);
    for (const object of created) await recorder.record(object);
    const result = await removePack({ get: ctx.get, send: ctx.send }, files, { projectPath: PROJECT, pack: PACK, ...(alsoLeaving ? { alsoLeaving } : {}) });
    return { result, files };
}

const sent = (ctx: Awaited<ReturnType<typeof fakeContext>>, method?: string) => ctx.sent.filter((c) => !method || c.method === method).map((c) => `${c.method} ${c.path}`);

describe("a pack's shared catalog holding a product and a category the store had before the pack", () => {
    it('takes them out of the catalog, deletes the catalog, and never deletes them', async () => {
        const ctx = await storeWithCatalog({ products: ['old-sku'], categories: [7], companies: [] });

        const { result, files } = await remove(ctx, [CATALOG]);

        expect(sent(ctx)).toEqual(['POST sharedCatalog/41/unassignProducts', 'POST sharedCatalog/41/unassignCategories', 'DELETE sharedCatalog/41']);
        expect(ctx.sent[0]?.body).toEqual({ products: [{ sku: 'old-sku' }] });
        expect(ctx.sent[1]?.body).toEqual({ categories: [{ id: 7 }] });
        expect(result.kept).toStrictEqual([]);
        expect(result.detached).toEqual([{ name: 'Gold', products: 1, categories: 1 }]);
        expect(await readInstallRecord(files, PROJECT, PACK)).toBeUndefined();
    });

    it('takes out nothing the clearing deletes next: the wipe takes it, and the catalog still goes', async () => {
        const ctx = await storeWithCatalog({ products: ['old-sku'], categories: [], companies: [] });

        const { result } = await remove(ctx, [CATALOG], { skus: ['old-sku'] });

        expect(sent(ctx)).toEqual(['DELETE sharedCatalog/41']);
        expect(result.detached).toBeUndefined();
    });

    it('CONTROL: takes out nothing the pack assigned itself: that goes with the catalog', async () => {
        const ctx = await storeWithCatalog({ products: ['pack-sku'], categories: [], companies: [] });

        const { result } = await remove(ctx, [obj('products', 'pack-sku'), obj('b2b_shared_catalog_products', '41/pack-sku'), CATALOG]);

        expect(sent(ctx, 'POST')).toStrictEqual([]);
        expect(result.detached).toBeUndefined();
        expect(sent(ctx, 'DELETE')).toContain('DELETE products/pack-sku');
    });
});

describe('what is not taken out', () => {
    it('keeps the catalog, as before, when what is in it cannot be read, and takes nothing out', async () => {
        const failing = () => {
            throw new CommerceReadError('Commerce answered 500', 500);
        };
        const ctx = await storeWithCatalog({ products: [], categories: [], companies: [] }, { 'sharedCatalog/41/products': failing });

        const { result } = await remove(ctx, [CATALOG]);

        expect(sent(ctx)).toStrictEqual([]);
        expect(result.detached).toBeUndefined();
        expect(result.kept.map((k) => [k.kind, k.name])).toEqual([['shared catalog', 'Gold']]);
    });

    it('keeps the catalog when Commerce refuses the unassign, and says nothing was taken out', async () => {
        const ctx = await storeWithCatalog({ products: ['old-sku'], categories: [], companies: [] }, {}, ['unassignProducts']);

        const { result } = await remove(ctx, [CATALOG]);

        expect(result.detached).toBeUndefined();
        expect(result.kept.map((k) => k.name)).toEqual(['Gold']);
        expect(sent(ctx, 'DELETE')).toStrictEqual([]);
    });

    it('keeps the catalog for a company the store had, never unassigning it: that would move it and its people to General', async () => {
        const ctx = await storeWithCatalog({ products: [], categories: [], companies: ['9'] });

        const { result } = await remove(ctx, [CATALOG]);

        expect(sent(ctx)).toStrictEqual([]);
        expect(result.kept.map((k) => k.name)).toEqual(['Gold']);
    });

    it("keeps the pack's company holding a customer the store had, and never touches the customer", async () => {
        const ctx = await fakeContext({
            'company/30': { company_name: 'Altura', super_user_id: 52 },
            'hierarchy/30': [{ entity_id: 52, entity_type: 'customer', children: [{ entity_id: 88, entity_type: 'customer' }] }],
        });

        const { result } = await remove(ctx, [obj('customers', '52'), obj('b2b_companies', '30', { previous: { superUserId: 52 } })]);

        expect(sent(ctx)).toStrictEqual([]);
        expect(result.kept.map((k) => [k.kind, k.name])).toEqual([['company', 'Altura']]);
    });

    it("keeps the pack's customer group used by a customer the store had, and never moves the customer", async () => {
        const ctx = await fakeContext({
            [page('customers/search', filterBy('group_id', 31))]: { items: [{ id: 88 }] },
            [page('company', filterBy('customer_group_id', 31))]: { items: [] },
            [page('sharedCatalog')]: { items: [] },
            [page('salesRules/search')]: { items: [] },
            'customerGroups/31': { id: 31, code: 'Platinum' },
        });

        const { result } = await remove(ctx, [obj('customer_groups', '31')]);

        expect(sent(ctx)).toStrictEqual([]);
        expect(result.kept.map((k) => [k.kind, k.name])).toEqual([['customer group', 'Platinum']]);
    });

    it("keeps the pack's category holding a product the store had, and never deletes the product", async () => {
        const ctx = await fakeContext({
            'categories/41': { id: 41, name: 'Server Racks', path: '1/2/41', children: '' },
            [productsIn('41')]: { items: [{ sku: 'old-sku' }], total_count: 1 },
        });

        const { result } = await remove(ctx, [obj('categories', '41')]);

        expect(sent(ctx)).toStrictEqual([]);
        expect(result.kept.map((k) => [k.kind, k.name])).toEqual([['category', 'Server Racks']]);
    });
});

describe('a record with no shared catalog the pack made', () => {
    /**
     * The reads of a shared catalog's contents a removal of this record makes. The list of catalogs is
     * not one: it says whether a catalog the store had before is still there (DI-43).
     */
    async function catalogReads(created: CreatedObject[]): Promise<string[]> {
        const ctx = await storeWithCatalog({ products: [], categories: [], companies: [] });
        const get = jest.fn(ctx.get);
        await removePack({ get, send: ctx.send }, await recordOf(created), { projectPath: PROJECT, pack: PACK });
        return get.mock.calls.map(([path]) => String(path)).filter((path) => path.startsWith('sharedCatalog/'));
    }

    it('reads nothing to take out: the removal is as it was before DI-25', async () => {
        expect(await catalogReads([obj('products', 'pack-sku'), obj('b2b_shared_catalogs', '41', { adopted: true })])).toStrictEqual([]);
    });

    it('CONTROL: a catalog the pack made is read', async () => {
        expect(await catalogReads([obj('products', 'pack-sku'), CATALOG])).toContain('sharedCatalog/41/products');
    });
});

async function recordOf(created: CreatedObject[]) {
    const files = memoryFiles();
    const recorder = await openInstallRecord(files, PROJECT, PACK, NOW);
    for (const object of created) await recorder.record(object);
    return files;
}

describe('what the SC reads', () => {
    it('says what was taken out and that it stays, on the uninstall result', async () => {
        const ctx = await storeWithCatalog({ products: ['old-sku'], categories: [7], companies: [] });

        const removal = await removeRecordedPack({ get: ctx.get, send: ctx.send }, await recordOf([CATALOG]), { projectPath: PROJECT, pack: PACK, log: () => undefined, progress: () => undefined });

        expect(removal.scLines.map(String)).toContain('Took 1 product and 1 category out of the shared catalog Gold; they stay in the store.');
        // Carried apart too, so Reset, Delete and Clear say only this after a clean removal.
        expect(removal.detached).toBe('Took 1 product and 1 category out of the shared catalog Gold; they stay in the store.');
        expect(removal.leftInStore).toBe(false);
    });

    // Review, 2026-12-03: Clear Commerce Instance then runs the other packs' removals, which may delete
    // the very category this one took out, so it never says that it stays.
    it('says in a clearing only what was taken out, never that it stays', async () => {
        const ctx = await storeWithCatalog({ products: [], categories: [7], companies: [] });

        const removal = await removeRecordedPack(
            { get: ctx.get, send: ctx.send },
            await recordOf([CATALOG]),
            { projectPath: PROJECT, pack: PACK, log: () => undefined, progress: () => undefined, alsoLeaving: {} },
        );

        expect(removal.detached).toBe('Took 1 category out of the shared catalog Gold.');
        expect(removal.scLines).toEqual(['Took 1 category out of the shared catalog Gold.']);
        expect(detachedLine([{ name: 'Gold', products: 2, categories: 0, halfDone: true }], true)).toBe(
            'Took 2 products out of the shared catalog Gold, then the rest failed and could not all be put back; they are no longer in that catalog.',
        );
    });

    it('says one thing in the singular', () => {
        expect(detachedLine([{ name: 'Gold', products: 1, categories: 0 }])).toBe('Took 1 product out of the shared catalog Gold; it stays in the store.');
        expect(detachedLine([])).toBeUndefined();
    });
});

// Review F1 (2026-11-30): a catalog the removal keeps for another reason is left exactly as it was,
// the SC's product still in it. Taking it out would be a change for nothing.
describe('a catalog kept for another reason, holding a product the store had', () => {
    it('keeps it untouched when a company the store had is assigned to it too', async () => {
        const ctx = await storeWithCatalog({ products: ['old-sku'], categories: [7], companies: ['9'] });

        const { result } = await remove(ctx, [CATALOG]);

        expect(sent(ctx)).toStrictEqual([]);
        expect(result.detached).toBeUndefined();
        expect(result.kept.map((k) => k.name)).toEqual(['Gold']);
    });

    it('keeps it untouched when its customer group is staying', async () => {
        const ctx = await storeWithCatalog(
            { products: ['old-sku'], categories: [], companies: [] },
            { 'sharedCatalog/41': { id: 41, name: 'Gold', type: 0, customer_group_id: 31 }, 'customerGroups/31': { id: 31, code: 'Gold' } },
        );

        const { result } = await remove(ctx, [CATALOG]);

        expect(sent(ctx)).toStrictEqual([]);
        expect(result.kept.map((k) => k.name)).toEqual(['Gold']);
    });

    it("keeps it untouched when it is kept with the pack's company, which holds a buyer the store had", async () => {
        const ctx = await storeWithCatalog(
            { products: ['old-sku'], categories: [], companies: ['30'] },
            {
                'company/30': { company_name: 'Altura', super_user_id: 52 },
                'hierarchy/30': [{ entity_id: 52, entity_type: 'customer', children: [{ entity_id: 88, entity_type: 'customer' }] }],
            },
        );

        const { result } = await remove(ctx, [obj('b2b_shared_catalog_company_assignments', '41/30'), obj('customers', '52'), obj('b2b_companies', '30', { previous: { superUserId: 52 } }), CATALOG]);

        expect(sent(ctx, 'POST')).toStrictEqual([]);
        expect(result.detached).toBeUndefined();
        expect(result.kept.map((k) => k.name)).toEqual(['Altura']);
    });
});

describe('a refusal part way through', () => {
    it('puts the products back when the categories are refused, and keeps the catalog with nothing half done', async () => {
        const holds: CatalogHolds = { products: ['old-sku'], categories: [7], companies: [] };
        const ctx = await storeWithCatalog(holds, {}, ['unassignCategories']);

        const { result } = await remove(ctx, [CATALOG]);

        // The failing batch is put back too: a failure may come after Commerce applied it (re-review F1).
        expect(sent(ctx)).toEqual(['POST sharedCatalog/41/unassignProducts', 'POST sharedCatalog/41/unassignCategories', 'POST sharedCatalog/41/assignCategories', 'POST sharedCatalog/41/assignProducts']);
        expect(holds.products).toEqual(['old-sku']);
        expect(result.detached).toBeUndefined();
        expect(result.kept.map((k) => k.name)).toEqual(['Gold']);
    });

    it('says plainly what is no longer in the kept catalog when putting it back is refused too', async () => {
        const ctx = await storeWithCatalog({ products: ['old-sku'], categories: [7], companies: [] }, {}, ['unassignCategories', 'assignProducts']);

        const removal = await removeRecordedPack({ get: ctx.get, send: ctx.send }, await recordOf([CATALOG]), { projectPath: PROJECT, pack: PACK, log: () => undefined, progress: () => undefined });

        expect(removal.scLines.map(String)).toContain(
            'Took 1 product out of the shared catalog Gold, then the rest failed and could not all be put back; it stays in the store but is no longer in that catalog.',
        );
        expect(removal.leftInStore).toBe(true);
        expect(sent(ctx, 'DELETE')).toStrictEqual([]);
    });

    // The closing review, 2026-11-30: an unassign that timed out may have gone through, and its
    // put-back may be refused. What the catalog holds says which.
    it('says what went with no answer when putting that back is refused, read from the catalog itself', async () => {
        const holds: CatalogHolds = { products: ['old-sku'], categories: [7], companies: [] };
        const ctx = await storeWithCatalog(holds, {}, (call) => {
            if (call.path === 'sharedCatalog/41/unassignCategories') holds.categories = [];
            return call.path.endsWith('signCategories');
        });

        const { result } = await remove(ctx, [CATALOG]);

        expect(sent(ctx)).toEqual(['POST sharedCatalog/41/unassignProducts', 'POST sharedCatalog/41/unassignCategories', 'POST sharedCatalog/41/assignCategories', 'POST sharedCatalog/41/assignProducts']);
        expect(holds.products).toEqual(['old-sku']);
        expect(result.detached).toEqual([{ name: 'Gold', products: 0, categories: 1, halfDone: true }]);
        expect(result.kept.map((k) => k.name)).toEqual(['Gold']);
    });

    it('says it plainly, not as half done, when all of it had gone and the catalog then goes', async () => {
        const holds: CatalogHolds = { products: ['old-sku'], categories: [], companies: [] };
        const ctx = await storeWithCatalog(holds, {}, (call) => {
            if (call.path === 'sharedCatalog/41/unassignProducts') holds.products = [];
            return call.path.endsWith('signProducts');
        });

        const { result } = await remove(ctx, [CATALOG]);

        expect(result.detached).toEqual([{ name: 'Gold', products: 1, categories: 0 }]);
        expect(sent(ctx, 'DELETE')).toEqual(['DELETE sharedCatalog/41']);
    });

    it('says nothing when the put-back of the batch that failed is refused and it never went', async () => {
        const ctx = await storeWithCatalog({ products: ['old-sku'], categories: [], companies: [] }, {}, ['unassignProducts', 'assignProducts']);

        const { result } = await remove(ctx, [CATALOG]);

        expect(result.detached).toBeUndefined();
        expect(result.kept.map((k) => k.name)).toEqual(['Gold']);
    });
});

describe('a removal that stops after the catalog was emptied', () => {
    it('has already logged what it took out, since its result never gets to say it', async () => {
        const logged: string[] = [];
        const ctx = await storeWithCatalog({ products: ['old-sku'], categories: [], companies: [] }, {}, () => false);
        const send: typeof ctx.send = async (method, path, body) => {
            if (method === 'DELETE') throw new CommerceReadError('Commerce answered 503', 503);
            return ctx.send(method, path, body);
        };

        await expect(
            removePack({ get: ctx.get, send }, await recordOf([CATALOG]), { projectPath: PROJECT, pack: PACK, log: (line) => void logged.push(line) }),
        ).rejects.toThrow('503');

        expect(logged).toContain('[Data Installer] Out of shared catalog Gold, still in the store: 1 products, 0 categories');
    });
});

// Re-review F2 and F4: one call carries at most 100, and a put-back that fails part way counts only
// what is still out.
describe('many at once', () => {
    const SKUS = Array.from({ length: 150 }, (_, i) => `old-${i}`);
    const unassigned = (ctx: Awaited<ReturnType<typeof fakeContext>>) =>
        ctx.sent.filter((c) => c.path === 'sharedCatalog/41/unassignProducts').map((c) => (c.body as { products: unknown[] }).products.length);

    it('takes 150 products out in two calls, 100 then 50, and the catalog goes', async () => {
        const ctx = await storeWithCatalog({ products: [...SKUS], categories: [], companies: [] });

        const { result } = await remove(ctx, [CATALOG]);

        expect(unassigned(ctx)).toEqual([100, 50]);
        expect(result.detached).toEqual([{ name: 'Gold', products: 150, categories: 0 }]);
        expect(sent(ctx, 'DELETE')).toEqual(['DELETE sharedCatalog/41']);
    });

    it('counts only the batch still out when putting back fails after the first batch went back', async () => {
        const putBackOfFirst = (call: { path: string; body: unknown }) =>
            call.path === 'sharedCatalog/41/unassignCategories' ||
            (call.path === 'sharedCatalog/41/assignProducts' && (call.body as { products: unknown[] }).products.length === 100);
        const ctx = await storeWithCatalog({ products: [...SKUS], categories: [7], companies: [] }, {}, putBackOfFirst);

        const { result } = await remove(ctx, [CATALOG]);

        // Put back newest first: the categories (failed, maybe applied), the 50, then the 100, refused.
        expect(result.detached).toEqual([{ name: 'Gold', products: 100, categories: 0, halfDone: true }]);
    });
});

describe('a gift card the pack made, in its catalog without its link on the record', () => {
    it('is taken out so the catalog can go, and never said to stay: the removal deletes it', async () => {
        const ctx = await storeWithCatalog({ products: ['gift-50'], categories: [], companies: [] });

        const { result } = await remove(ctx, [obj('giftcards', 'gift-50'), CATALOG]);

        expect(sent(ctx, 'POST')).toEqual(['POST sharedCatalog/41/unassignProducts']);
        expect(result.detached).toBeUndefined();
        expect(sent(ctx, 'DELETE')).toEqual(expect.arrayContaining(['DELETE sharedCatalog/41']));
    });
});

// Final review F2: the line is decided after the removal ran, from what actually stayed. A pack
// category taken out of the catalog that the removal then keeps (it holds a product the store had)
// is still in the store, so it is said, no longer in that catalog.
describe('a pack category taken out of the catalog that the removal then keeps', () => {
    it('is said to stay', async () => {
        const ctx = await storeWithCatalog(
            { products: [], categories: [7], companies: [] },
            { 'categories/7': { id: 7, name: 'Racks', path: '1/2/7', children: '' }, [productsIn('7')]: { items: [{ sku: 'store-sku' }], total_count: 1 } },
        );

        const { result } = await remove(ctx, [obj('categories', '7'), CATALOG]);

        expect(sent(ctx, 'POST')).toEqual(['POST sharedCatalog/41/unassignCategories']);
        expect(result.kept.map((k) => k.name)).toEqual(['Racks']);
        expect(result.detached).toEqual([{ name: 'Gold', products: 0, categories: 1 }]);
    });

    it('CONTROL: one the removal deletes is not said', async () => {
        const ctx = await storeWithCatalog({ products: [], categories: [7], companies: [] }, { 'categories/7': { id: 7, name: 'Racks', path: '1/2/7', children: '' } });

        const { result } = await remove(ctx, [obj('categories', '7'), CATALOG]);

        expect(result.kept).toStrictEqual([]);
        expect(result.detached).toBeUndefined();
    });
});
