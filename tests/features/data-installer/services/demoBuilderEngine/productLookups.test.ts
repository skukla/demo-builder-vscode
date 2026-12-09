/**
 * Every name-to-id lookup runs both ways (step 05): install turns a pack's names into this
 * store's ids, capture turns the store's ids back into names, so a captured pack installs
 * anywhere. Each field's two directions share one read of the store.
 *
 * Shapes: the set list and the attribute are the routes the engine already reads
 * (`commerceWire.ts`); a category is `GET categories/{id}`, the read the service's own export
 * uses for the same reverse lookup (export spec §2), and its fields here are Magento's
 * `CategoryInterface`, not a recorded answer.
 */

import { ambiguousKeysLine, plainUrlKey, productLookups } from '@/features/data-installer/services/demoBuilderEngine/productLookups';
import { by, fakeContext, page } from './demoBuilderEngine.testUtils';

const SETS = { [page('products/attribute-sets/sets/list')]: { items: [{ attribute_set_id: 4, attribute_set_name: 'Default' }, { attribute_set_id: 12, attribute_set_name: 'Bodea Racks' }], total_count: 2 } };

describe('productLookups, both directions', () => {
    it('turns an attribute set name into its id and the id back into the name, from one read', async () => {
        let reads = 0;
        const ctx = await fakeContext({ [Object.keys(SETS)[0]]: () => ((reads += 1), Object.values(SETS)[0]) });
        const lk = productLookups(ctx);

        await expect(lk.setId('Bodea Racks')).resolves.toBe(12);
        await expect(lk.setName(12)).resolves.toBe('Bodea Racks');
        expect(reads).toBe(1);
    });

    it('answers no name for a set the store does not have, so capture keeps the id', async () => {
        const lk = productLookups(await fakeContext(SETS));

        await expect(lk.setName(99)).resolves.toBeUndefined();
    });

    it('turns a category id back into its url key', async () => {
        const ctx = await fakeContext({
            'categories/41': { id: 41, name: 'Racks', parent_id: 2, path: '1/2/41', custom_attributes: [{ attribute_code: 'url_key', value: 'racks' }] },
            [page('categories/list', by('url_key', 'racks'))]: { items: [{ id: 41, path: '1/2/41' }], total_count: 1 },
        });

        await expect(productLookups(ctx).categoryUrlKey('41')).resolves.toBe('racks');
        await expect(productLookups(ctx).categoryUrlKey('42')).resolves.toBeUndefined();
    });

    it('turns an option id back into its label, and an attribute id back into its code', async () => {
        const ctx = await fakeContext({
            'products/attributes/cable_size': { attribute_id: 140, frontend_input: 'select', options: [{ label: ' ', value: '' }, { label: '6 foot', value: '61' }] },
            [page('products/attributes', by('attribute_id', '140'))]: { items: [{ attribute_id: 140, attribute_code: 'cable_size' }], total_count: 1 },
        });
        const lk = productLookups(ctx);

        await expect(lk.optionLabel('cable_size', '61')).resolves.toBe('6 foot');
        await expect(lk.optionLabel('cable_size', '62')).resolves.toBeUndefined();
        await expect(lk.attributeCode('140')).resolves.toBe('cable_size');
    });

    // Step 08: Bodea's customers name "Default (General)"; a store may call that group "General".
    // The service aliases the two both ways; so does this.
    it('finds a group under its other spelling when the store has none under the one the pack gives', async () => {
        const search = (code: string) => page('customerGroups/search', by('customer_group_code', code));
        const ctx = await fakeContext({
            [search('Default (General)')]: { items: [] },
            [search('General')]: { items: [{ id: 1, code: 'General' }] },
            [search('Guest')]: { items: [] },
            [search('NOT LOGGED IN')]: { items: [{ id: 0, code: 'NOT LOGGED IN' }] },
        });

        await expect(productLookups(ctx).groupId('Default (General)')).resolves.toBe(1);
        await expect(productLookups(ctx).groupId('General')).resolves.toBe(1);
        await expect(productLookups(ctx).groupId('NOT LOGGED IN')).resolves.toBe(0);
    });

    it('turns a customer group id back into its code', async () => {
        const ctx = await fakeContext({ 'customerGroups/5': { id: 5, code: 'Platinum Buyer' } });

        await expect(productLookups(ctx).groupCode(5)).resolves.toBe('Platinum Buyer');
    });

    it('turns a product id back into its SKU, kept exactly as the store holds it', async () => {
        const ctx = await fakeContext({
            [page('products', by('entity_id', '7'))]: { items: [{ id: 7, sku: 'OutdoorPatchCable/6ft' }], total_count: 1 },
        });

        await expect(productLookups(ctx).productSku(7)).resolves.toBe('OutdoorPatchCable/6ft');
    });
});

/**
 * DI-9: a pack names a product's categories by url key alone, and Commerce lets a child reuse its
 * parent's key. Bodea's "Servers and Racks" and its child "Racks" are both `racks` (measured on the
 * shared library's pack, 2026-10-30). Everything linking the key goes into the first match; the
 * install now says so instead of choosing in silence. Shapes: `categories/list` items are Magento's
 * `CategoryInterface` (`id`, `name`, `path`), as `categoryUrlKey` above reads them.
 */
describe('a url key two categories share', () => {
    const list = page('categories/list', by('url_key', 'racks'));
    const SERVERS = { id: 40, name: 'Servers and Racks', path: '1/2/40' };
    const RACKS = { id: 41, name: 'Racks', path: '1/2/40/41' };

    it('takes the first match under the root, and records the key, both names and where it went', async () => {
        const ctx = await fakeContext({ [list]: { items: [SERVERS, RACKS], total_count: 2 } });

        await expect(productLookups(ctx).categoryId('racks')).resolves.toBe('40');
        expect(ctx.session.ambiguousCategoryKeys?.get('racks')).toEqual({ chosen: 'Servers and Racks', names: ['Servers and Racks', 'Racks'] });
    });

    it('records nothing for a key one category holds — control', async () => {
        const ctx = await fakeContext({ [list]: { items: [RACKS], total_count: 1 } });

        await expect(productLookups(ctx).categoryId('racks')).resolves.toBe('41');
        expect(ctx.session.ambiguousCategoryKeys).toBeUndefined();
    });

    it('counts only the matches under the root when some are elsewhere', async () => {
        const elsewhere = { id: 90, name: 'Racks', path: '1/80/90' };
        const ctx = await fakeContext({ [list]: { items: [elsewhere, RACKS], total_count: 2 } });

        await expect(productLookups(ctx).categoryId('racks')).resolves.toBe('41');
        expect(ctx.session.ambiguousCategoryKeys).toBeUndefined();
    });

    it('says it on the install result in one sentence a key', () => {
        const keys = new Map([['racks', { chosen: 'Servers and Racks', names: ['Servers and Racks', 'Racks'] }]]);

        expect(ambiguousKeysLine(keys)).toBe(
            'The url key racks names 2 categories (Servers and Racks, Racks), so everything linking it went into Servers and Racks.',
        );
        expect(ambiguousKeysLine(new Map())).toBeUndefined();
        expect(ambiguousKeysLine(undefined)).toBeUndefined();
    });
});

/**
 * DI-9, the save half (owner, 3 December 2026): a key two categories under one root share is saved
 * as the category's url path, the url keys from below the root down to it, and the install finds
 * the category whose url path that is. A key only one category holds is saved as it always was.
 */
describe('a shared url key saved as the url path', () => {
    const urlKey = (value: string) => [{ attribute_code: 'url_key', value }];
    const PRODUCTS = { id: 39, name: 'Products', parent_id: 2, path: '1/2/39', custom_attributes: urlKey('products') };
    const SERVERS = { id: 40, name: 'Servers and Racks', parent_id: 39, path: '1/2/39/40', custom_attributes: urlKey('racks') };
    const RACKS = { id: 41, name: 'Racks', parent_id: 40, path: '1/2/39/40/41', custom_attributes: urlKey('racks') };
    const CABLES = { id: 42, name: 'Cables', parent_id: 39, path: '1/2/39/42', custom_attributes: urlKey('cables') };
    const listed = (c: { id: number; name: string; path: string }) => ({ id: c.id, name: c.name, path: c.path });
    const store = (racks: Array<{ id: number; name: string; path: string }>) => ({
        'categories/39': PRODUCTS,
        'categories/40': SERVERS,
        'categories/41': RACKS,
        'categories/42': CABLES,
        [page('categories/list', by('url_key', 'racks'))]: { items: racks, total_count: racks.length },
        [page('categories/list', by('url_key', 'cables'))]: { items: [listed(CABLES)], total_count: 1 },
    });

    it('saves each category sharing the key by its url path', async () => {
        const lk = productLookups(await fakeContext(store([listed(SERVERS), listed(RACKS)])));

        await expect(lk.categoryUrlKey(40)).resolves.toBe('products/racks');
        await expect(lk.categoryUrlKey(41)).resolves.toBe('products/racks/racks');
    });

    it('saves a key one category holds as the url key — control', async () => {
        const lk = productLookups(await fakeContext(store([listed(SERVERS), listed(RACKS)])));

        await expect(lk.categoryUrlKey(42)).resolves.toBe('cables');
    });

    it('saves the url key when the other holder is under another root', async () => {
        const elsewhere = { id: 90, name: 'Racks', path: '1/80/90' };
        const lk = productLookups(await fakeContext(store([listed(RACKS), elsewhere])));

        await expect(lk.categoryUrlKey(41)).resolves.toBe('racks');
    });

    it('installs a url path into the category it names, with nothing recorded as ambiguous', async () => {
        const ctx = await fakeContext(store([listed(SERVERS), listed(RACKS)]));
        const lk = productLookups(ctx);

        await expect(lk.categoryId('products/racks/racks')).resolves.toBe('41');
        await expect(lk.categoryId('products/racks')).resolves.toBe('40');
        expect(ctx.session.ambiguousCategoryKeys).toBeUndefined();
    });

    it('installs a url path as its url key, saying so, when no category has that path', async () => {
        const ctx = await fakeContext(store([listed(SERVERS), listed(RACKS)]));

        await expect(productLookups(ctx).categoryId('hardware/racks')).resolves.toBe('40');
        expect(ctx.session.ambiguousCategoryKeys?.get('hardware/racks')?.chosen).toBe('Servers and Racks');
    });

    it('writes a category straight under the root with a leading slash, and installs it back', async () => {
        const top = { id: 50, name: 'Racks', parent_id: 2, path: '1/2/50', custom_attributes: urlKey('racks') };
        const child = { id: 51, name: 'Racks', parent_id: 50, path: '1/2/50/51', custom_attributes: urlKey('racks') };
        const ctx = await fakeContext({
            'categories/50': top,
            'categories/51': child,
            [page('categories/list', by('url_key', 'racks'))]: { items: [listed(top), listed(child)], total_count: 2 },
        });
        const lk = productLookups(ctx);

        await expect(lk.categoryUrlKey(50)).resolves.toBe('/racks');
        await expect(lk.categoryUrlKey(51)).resolves.toBe('racks/racks');
        await expect(lk.categoryId('/racks')).resolves.toBe('50');
        await expect(lk.categoryId('racks/racks')).resolves.toBe('51');
        expect(ctx.session.ambiguousCategoryKeys).toBeUndefined();
    });

    it('turns a url path back into its url key, and leaves a url key as it is', () => {
        expect(plainUrlKey('/racks')).toBe('racks');
        expect(plainUrlKey('products/racks/racks')).toBe('racks');
        expect(plainUrlKey('cables')).toBe('cables');
    });
});

// Walk F90: a save turns every product into a row at once, and each asks its set's name. Each used to
// start its own read of the set list (2,048 at once on Luma; the rows took 88 s).
describe('the set list, asked for by many products at once', () => {
    it('is read once, and every one of them gets its name', async () => {
        const ctx = await fakeContext({ [page('products/attribute-sets/sets/list')]: { items: [{ attribute_set_id: 16, attribute_set_name: 'Top' }], total_count: 1 } });
        const answer = ctx.get;
        let reads = 0;
        ctx.get = (path) => {
            if (path.startsWith('products/attribute-sets/sets/list')) reads += 1;
            return answer(path);
        };
        const lk = productLookups(ctx);

        const names = await Promise.all(Array.from({ length: 50 }, () => lk.setName(16)));

        expect(reads).toBe(1);
        expect(new Set(names)).toStrictEqual(new Set(['Top']));
    });

    it('is read again after a read that failed', async () => {
        const ctx = await fakeContext({ [page('products/attribute-sets/sets/list')]: { items: [{ attribute_set_id: 16, attribute_set_name: 'Top' }], total_count: 1 } });
        const answer = ctx.get;
        let failOnce = true;
        ctx.get = (path) => {
            if (failOnce && path.startsWith('products/attribute-sets/sets/list')) {
                failOnce = false;
                return Promise.reject(new Error('Commerce did not answer'));
            }
            return answer(path);
        };
        const lk = productLookups(ctx);

        await expect(lk.setName(16)).rejects.toThrow('Commerce did not answer');

        await expect(lk.setName(16)).resolves.toBe('Top');
    });
});
