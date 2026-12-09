/**
 * DI-42: a save of a store where the SC made a second category with a url key the pack's tree already
 * uses, under the same root, and a product of their own in it. The save must name that category by its
 * url path, so an install on another store puts the product in it rather than guess (DI-9).
 *
 * The live run that found it: the pack's `Products > Servers and Racks > Racks` (url key `racks`),
 * then `Racks Too` made straight under `Products` with the same key, and a product linked to it alone.
 *
 * The store is `memoryStore`, the install and save the engine's own.
 */

import { openInstallRecord } from '@/features/data-installer/services/demoBuilderEngine/installRecord';
import { type KindContext, newCatalogSession } from '@/features/data-installer/services/demoBuilderEngine/kindContext';
import { installPack } from '@/features/data-installer/services/demoBuilderEngine/runPack';
import { saveStoreChanges } from '@/features/data-installer/services/demoBuilderEngine/saveStore';
import type { StoreChangesDeps } from '@/features/data-installer/services/demoBuilderEngine/storeAccess';
import type { DatapackFile } from '@/features/data-installer/services/datapackZip';
import type { CommerceProduct } from '@/types/commerceWire';
import { NOW, PACK, PROJECT, memoryFiles } from './demoBuilderEngine.testUtils';
import { type MemoryStore, memoryStore } from './memoryStore.testUtils';

const CATEGORY = (name: string, path: string, key: string) => ({
    category: { name, path, is_active: true, include_in_menu: true, custom_attributes: [{ attribute_code: 'url_key', value: key }] },
});

const productIn = (sku: string, categoryKey: string): CommerceProduct => ({
    sku,
    name: sku,
    type_id: 'simple',
    attribute_set_id: 'Default',
    price: 100,
    status: 1,
    visibility: 4,
    custom_attributes: [{ attribute_code: 'url_key', value: sku }],
    extension_attributes: { category_links: [{ category_id: categoryKey, position: 0 }] },
});

const PACK_ROWS: Record<string, unknown> = {
    categories: {
        categories: [
            CATEGORY('Products', 'Default Category', 'products'),
            CATEGORY('Servers and Racks', 'Default Category/Products', 'servers-and-racks'),
            CATEGORY('Racks', 'Default Category/Products/Servers and Racks', 'racks'),
        ],
    },
    products: [{ product: productIn('wall-rack', 'racks') }],
};

async function installed(): Promise<{ store: MemoryStore; files: ReturnType<typeof memoryFiles> }> {
    const store = memoryStore();
    const files = memoryFiles();
    const session = newCatalogSession(1);
    session.websiteId = 1;
    session.websiteCode = 'base';
    session.rootCategory = { id: 2, name: 'Default Category' };
    const ctx: KindContext = { get: store.get, send: store.send, recorder: await openInstallRecord(files, PROJECT, PACK, NOW), session, log: () => undefined };
    await installPack(ctx, PACK_ROWS);
    return { store, files };
}

/** What the SC did by hand: a second `racks` straight under Products, and a product of their own in it. */
async function addedByHand(store: MemoryStore): Promise<void> {
    const products = [...store.categories.values()].find((c) => c.name === 'Products');
    const made = (await store.send('POST', 'categories', {
        category: { name: 'Racks Too', parent_id: products?.id, is_active: true, custom_attributes: [{ attribute_code: 'url_key', value: 'racks' }] },
    })) as { id: number };
    await store.send('POST', 'products', { product: productIn('own-rack', String(made.id)) });
    const own = store.products.get('own-rack');
    if (own) own.custom_attributes = [...(own.custom_attributes ?? []), { attribute_code: 'category_ids', value: [String(made.id)] }];
}

async function saved(store: MemoryStore, files: ReturnType<typeof memoryFiles>): Promise<DatapackFile> {
    const deps: StoreChangesDeps = {
        commerce: async () => ({ get: store.get, send: store.send }),
        readPack: async () => PACK_ROWS,
        describe: async () => ({ displayName: 'Racks' }),
        projectPath: PROJECT,
        target: { websiteCode: 'base', storeCode: 'default' },
        files,
        log: () => undefined,
    };
    const written: DatapackFile[] = [];
    await saveStoreChanges(deps, { pack: PACK, saveAs: { id: { name: 'racks-copy', version: '1' }, displayName: 'Racks Copy' } }, async (file) => {
        written.push(file);
        return { pack: 'created', stored: file.items.map((i) => i.dataType), failed: [] };
    });
    return written[0];
}

const rowsOf = (file: DatapackFile, kind: string) => file.items.find((i) => i.dataType === kind)?.records;

describe('a save where the SC made a category with a url key the pack already uses (DI-42)', () => {
    it("names the SC's product's category by its url path", async () => {
        const { store, files } = await installed();
        await addedByHand(store);

        const file = await saved(store, files);

        const own = (rowsOf(file, 'products') as Array<{ product: CommerceProduct }>).find((r) => r.product.sku === 'own-rack')?.product;
        expect(own?.extension_attributes?.category_links?.map((l) => l.category_id)).toEqual(['products/racks']);
        expect(own?.custom_attributes?.find((a) => a.attribute_code === 'category_ids')?.value).toEqual(['products/racks']);
    });
});
