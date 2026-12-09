/**
 * DI-9 through the whole engine: a pack whose two categories share a url key (Bodea's "Servers and
 * Racks" and its child "Racks" are both `racks`), its products linked by the url path the save now
 * writes. Install puts each product in the category it names, installing again changes nothing, and a
 * save writes the same url paths back, for products and for a cart rule's category condition; removal
 * takes it all out again. And a record made before DI-9, which hashed those products with the url
 * key, still reads them as unedited.
 *
 * The store is `memoryStore`, which gives a made category its id and path as Commerce does, and the
 * context is built as the engine builds it (`packCycle.testUtils.ts`). Its product import makes a
 * product without category links, so each test gives the products the links the import's category
 * column names, then hashes the record again as the engine does after a store moves
 * (`rehashAfterRemoval`).
 */

import { configStore } from './storeConfig.testUtils';
import { PACK as PACK_ID, PROJECT, memoryFiles } from './demoBuilderEngine.testUtils';
import { type MemoryStore, memoryStore } from './memoryStore.testUtils';
import { commerce, opened } from './packCycle.testUtils';
import { capturePack } from '@/features/data-installer/services/demoBuilderEngine/capture';
import { productWithUrlKeys, toUrlKey } from '@/features/data-installer/services/demoBuilderEngine/categoryUrlPaths';
import { fingerprintRow } from '@/features/data-installer/services/demoBuilderEngine/fingerprint';
import type { KindContext } from '@/features/data-installer/services/demoBuilderEngine/kindContext';
import { productPackForm } from '@/features/data-installer/services/demoBuilderEngine/packForm';
import { removePack } from '@/features/data-installer/services/demoBuilderEngine/packRemoval';
import { productLookups } from '@/features/data-installer/services/demoBuilderEngine/productLookups';
import { rehashAfterRemoval } from '@/features/data-installer/services/demoBuilderEngine/recordFingerprints';
import { planRepeat } from '@/features/data-installer/services/demoBuilderEngine/repeatInstall';
import { type PackItems, installPack } from '@/features/data-installer/services/demoBuilderEngine/runPack';
import type { CommerceRuleCondition } from '@/types/commerceSalesRule';
import type { CommerceProduct } from '@/types/commerceWire';

const racksCategory = (name: string, path: string) => ({
    category: { name, path, is_active: true, custom_attributes: [{ attribute_code: 'url_key', value: 'racks' }] },
});

const product = (sku: string, categoryKey: string): { product: CommerceProduct } => ({
    product: {
        sku,
        name: sku,
        type_id: 'simple',
        attribute_set_id: 'Default',
        price: 100,
        status: 1,
        visibility: 4,
        custom_attributes: [{ attribute_code: 'url_key', value: sku }],
        extension_attributes: { category_links: [{ category_id: categoryKey, position: 0 }] },
    },
});

/** A cart rule's product condition on the categories `value` names, as `ruleConditions.ts` reads one. */
const onCategories = (value: string): CommerceRuleCondition => ({
    condition_type: 'Magento\\SalesRule\\Model\\Rule\\Condition\\Product\\Combine',
    aggregator_type: 'all',
    value: '1',
    conditions: [{ condition_type: 'Magento\\SalesRule\\Model\\Rule\\Condition\\Product', attribute_name: 'category_ids', operator: '==', value }],
});

/** "Servers and Racks" sits straight under the root, so its url path is written `/racks`. */
const PACK: PackItems = {
    categories: {
        categories: [
            racksCategory('Servers and Racks', 'Default Category'),
            racksCategory('Racks', 'Default Category/Servers and Racks'),
        ],
    },
    products: [product('wall-rack', 'racks/racks'), product('server-cabinet', '/racks')],
    cart_rules: [
        {
            rule: {
                name: 'Rack Week',
                is_active: true,
                simple_action: 'by_percent',
                discount_amount: 10,
                customer_group_ids: ['NOT LOGGED IN'],
                action_condition: onCategories('racks/racks'),
            },
        },
    ],
};

/** The category ids a stored rule's condition names. */
const ruleCategories = (store: MemoryStore): unknown =>
    [...store.rules.values()].find((r) => r.name === 'Rack Week')?.action_condition?.conditions?.[0]?.value;

/** A product import's body (`POST import/json`), as `productExportKind.ts` sends it. */
type ImportBody = { source?: { items?: Array<Record<string, string>> } };

/** The pack installed into an empty store, each product given the links its import row names. */
async function installed() {
    const store = memoryStore();
    const plainAccess = commerce(store, configStore({}));
    const imported: Array<Record<string, string>> = [];
    const access: typeof plainAccess = {
        get: plainAccess.get,
        send: (method, path, body, via) => {
            const items = (body as ImportBody | undefined)?.source?.items;
            if (path === 'import/json' && items) imported.push(...items);
            return plainAccess.send(method, path, body, via);
        },
    };
    const files = memoryFiles();
    const first = await opened(access, files, []);
    await installPack(first, PACK);
    const idByPath = new Map([...store.categories.values()].map((c) => [namePath(store, c.id), c.id]));
    for (const row of imported) {
        const made = store.products.get(row.sku);
        const id = idByPath.get(row.categories);
        if (made && id !== undefined) made.extension_attributes = { ...made.extension_attributes, category_links: [{ category_id: String(id), position: 0 }] };
    }
    const again = await opened(access, files, []);
    await rehashAfterRemoval(again);
    return { store, access, files, first, imported };
}

/** A category's name path from the top root down (`Default Category/Servers and Racks`). */
function namePath(store: MemoryStore, id: number): string {
    const ids = (store.categories.get(id)?.path ?? '').split('/').slice(1);
    return ids.map((each) => store.categories.get(Number(each))?.name).join('/');
}

/** Each product's planned outcome on a reinstall of the pack. */
async function productOutcomes(ctx: KindContext): Promise<Record<string, string>> {
    const plans = await planRepeat(ctx, PACK, ctx.recorder.created);
    const products = plans.find((p) => p.kind === 'products')?.objects ?? [];
    return Object.fromEntries(products.map((o) => [o.object.id, o.outcome]));
}

describe('a pack whose categories share a url key', () => {
    it('installs each product into the category its url path names', async () => {
        const { imported, first } = await installed();

        // Commerce's import places a product by the category's name path, which only one category has.
        expect(Object.fromEntries(imported.map((row) => [row.sku, row.categories]))).toEqual({
            'wall-rack': 'Default Category/Servers and Racks/Racks',
            'server-cabinet': 'Default Category/Servers and Racks',
        });
        expect(first.session.ambiguousCategoryKeys).toBeUndefined();
    });

    it("tests the category a cart rule's url path names", async () => {
        const { store } = await installed();
        const racks = [...store.categories.values()].find((c) => c.name === 'Racks');

        expect(ruleCategories(store)).toBe(String(racks?.id));
    });

    it('installs again with nothing to change and nothing sent, and saves the same url paths', async () => {
        const { store, access, files } = await installed();

        expect(await productOutcomes(await opened(access, files, []))).toEqual({ 'wall-rack': 'unchanged', 'server-cabinet': 'unchanged' });
        store.sent.length = 0;
        await installPack(await opened(access, files, []), PACK);
        expect(store.sent.map((c) => `${c.method} ${c.path}`)).toStrictEqual([]);

        const saving = await opened(access, files, []);
        const captured = await capturePack(saving, saving.recorder.created, PACK);
        const links = (captured.items.products as Array<{ product: CommerceProduct }>).map((row) => [
            row.product.sku,
            row.product.extension_attributes?.category_links?.map((l) => l.category_id),
        ]);
        expect(Object.fromEntries(links)).toEqual({ 'wall-rack': ['racks/racks'], 'server-cabinet': ['/racks'] });
        const rules = captured.items.cart_rules as Array<{ rule: { action_condition?: CommerceRuleCondition } }>;
        expect(rules[0].rule.action_condition?.conditions?.[0]?.value).toBe('racks/racks');

        const servers = [...store.categories.values()].find((c) => c.name === 'Servers and Racks');
        const removed = await removePack(access, files, { projectPath: PROJECT, pack: PACK_ID });
        expect(removed.kept).toStrictEqual([]);
        expect([...store.products.keys()]).toStrictEqual([]);
        expect([...store.rules.values()].map((r) => r.name)).toStrictEqual([]);
        // The top category goes, and Commerce takes its child with it (`categoriesKind.ts`), which the
        // in-memory store does not: what is left is the root and children of a category taken out.
        const left = [...store.categories.values()].filter((c) => c.name !== 'Default Category');
        expect(store.categories.has(servers?.id ?? -1)).toBe(false);
        expect(left.every((c) => (c.path ?? '').split('/').includes(String(servers?.id)))).toBe(true);
    });

    it('reads a product a record made before DI-9 hashed by its url key as unedited', async () => {
        const { store, access, files } = await installed();
        const ctx = await opened(access, files, []);
        const lk = productLookups(ctx);
        // The hash the engine wrote before DI-9: the same copy, its category named by url key alone.
        const oldHashes: Record<string, string> = {};
        for (const sku of ['wall-rack', 'server-cabinet']) {
            const made = store.products.get(sku);
            if (!made) throw new Error(`the install made no ${sku}`);
            oldHashes[sku] = fingerprintRow(productWithUrlKeys(await productPackForm(lk, made), toUrlKey));
            await ctx.recorder.update({ kind: 'products', id: sku, fingerprint: oldHashes[sku] });
        }

        expect(await productOutcomes(await opened(access, files, []))).toEqual({ 'wall-rack': 'unchanged', 'server-cabinet': 'unchanged' });

        // The re-hash after a removal that kept part keeps them too: nothing about them moved.
        const after = await opened(access, files, []);
        await rehashAfterRemoval(after);
        const kept = Object.fromEntries(after.recorder.created.filter((o) => o.kind === 'products').map((o) => [o.id, o.fingerprint]));
        expect(kept).toEqual(oldHashes);
    });
});
