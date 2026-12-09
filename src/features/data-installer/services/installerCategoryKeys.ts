/**
 * A pack's category keys as the Data Installer takes them: plain url keys (DI-9).
 *
 * Demo Builder saves a url key that two categories under one root share as the category's url path
 * (`products/racks/racks`, `productLookups.ts`). The Data Installer looks every category up by url
 * key alone (`actions/utils/lookups.js` `replaceCategoryIdsByUrlKeys`), so a path would find nothing
 * there and the category would be dropped. Each path goes back to the url key it ends in
 * (`categoryUrlPaths.ts`), which the Data Installer then resolves as it always has: to the first
 * category with that key.
 *
 * A shared catalog's categories are grouped here as a pack holds them (`groupedAssignments`), where
 * the engine's record holds them as flat pairs.
 *
 * @module features/data-installer/services/installerCategoryKeys
 */

import {
    type ToUrlKey,
    productWithUrlKeys,
    ruleWithUrlKeys,
    toUrlKey,
} from './demoBuilderEngine/categoryUrlPaths';

type Row = Record<string, unknown>;

function catalogCategories(records: unknown, plain: ToUrlKey): unknown {
    const catalogs = (records as { catalogs?: Array<Row & { categories?: Row[] }> } | null)?.catalogs;
    if (!Array.isArray(catalogs)) return records;
    return {
        ...(records as Row),
        catalogs: catalogs.map((c) => (c.categories ? { ...c, categories: c.categories.map((m) => ({ ...m, id: plain(m.id) })) } : c)),
    };
}

function mapped(dataType: string, records: unknown, plain: ToUrlKey): unknown {
    if ((dataType === 'products' || dataType === 'giftcards') && Array.isArray(records)) return records.map((row) => productWithUrlKeys(row, plain));
    if (dataType === 'cart_rules' && Array.isArray(records)) return records.map((row) => ruleWithUrlKeys(row, plain));
    if (dataType === 'b2b_shared_catalog_categories') return catalogCategories(records, plain);
    return records;
}

/** One data item's records with every url path as its url key, and how many changed. */
export function plainCategoryKeys(dataType: string, records: unknown): { records: unknown; changed: number } {
    let changed = 0;
    const counted: ToUrlKey = (key) => {
        const plain = toUrlKey(key);
        if (plain !== key) changed += 1;
        return plain;
    };
    const out = mapped(dataType, records, counted);
    return changed > 0 ? { records: out, changed } : { records, changed: 0 };
}
