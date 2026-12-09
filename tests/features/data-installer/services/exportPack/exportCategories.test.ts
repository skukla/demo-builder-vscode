/**
 * exportCategories — the key a pack built from an export links each product's category by.
 *
 * A base pack's tree can hold two categories with one url key (the B2B pack's "Servers and Racks" and
 * its child "Racks" are both `racks`). Such a key is written as the category's url path, as a save
 * writes it (DI-9, `productLookups.ts`), so the install finds the category the product was in (DI-42).
 */

import { categoryUrlKeys, type PackCategories } from '@/features/data-installer/services/exportPack/exportCategories';

const category = (name: string, path: string, key: string) => ({
    category: { name, path, parent_id: path.split('/').length, is_active: true, include_in_menu: true, custom_attributes: [{ attribute_code: 'url_key', value: key }] },
});

const TREE: PackCategories = {
    root_category: { name: 'B2B Catalog', parent_id: 0, is_active: true, include_in_menu: true, custom_attributes: [{ attribute_code: 'url_key', value: 'b2b-catalog' }] },
    categories: [
        category('Servers and Racks', 'B2B Catalog', 'racks'),
        category('Racks', 'B2B Catalog/Servers and Racks', 'racks'),
        category('Cables', 'B2B Catalog/Servers and Racks', 'cables'),
    ],
};

describe('categoryUrlKeys', () => {
    it('keys a category no other shares by its url key', () => {
        expect(categoryUrlKeys(TREE).get('B2B Catalog/Servers and Racks/Cables')).toBe('cables');
        expect(categoryUrlKeys(TREE).get('B2B Catalog')).toBe('b2b-catalog');
    });

    it('keys each of two categories sharing a url key by its url path, one under the root written /key', () => {
        const keys = categoryUrlKeys(TREE);

        expect(keys.get('B2B Catalog/Servers and Racks/Racks')).toBe('racks/racks');
        expect(keys.get('B2B Catalog/Servers and Racks')).toBe('/racks');
    });
});
