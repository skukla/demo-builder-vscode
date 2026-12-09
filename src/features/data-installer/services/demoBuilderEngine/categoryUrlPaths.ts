/**
 * Rows with each category url path turned back into the url key it ends in (DI-9).
 *
 * A save writes a url key two categories under one root share as the category's url path
 * (`products/racks/racks`, `productLookups.ts`). Two readers need the rows as they were before that:
 *
 * - **the Data Installer**, which looks a category up by url key alone (`installerCategoryKeys.ts`);
 * - **a record made before DI-9**, whose hash of a store copy was made with the url key. Compared
 *   with the copy as it is hashed now, every such product would read as edited since the install, so
 *   a reinstall would leave it as the SC's and the removal would ask about a change nobody made.
 *   `storeCopyFingerprint` takes a copy as the record's when it hashes to the record either way, as
 *   `isFingerprintOf` does for the earlier change to a tier price's group.
 *
 * Where a row names a category, read off the engine's own readers of them: a product's
 * `category_ids` and `category_links` (`packForm.ts`), a cart rule's `category_ids` condition
 * (`ruleConditions.ts`), and a shared catalog's category, its flat pair's `member`
 * (`b2bStoreCopies.ts`).
 *
 * @module features/data-installer/services/demoBuilderEngine/categoryUrlPaths
 */

import { CATALOG_CATEGORIES_KIND } from './b2bKeys';
import { fingerprintRow } from './fingerprint';
import { PRODUCT_KINDS } from './productKinds';
import { plainUrlKey } from './productLookups';

type Row = Record<string, unknown>;

/** Turns one category key into its url key. */
export type ToUrlKey = (key: unknown) => unknown;

/** A key's url key: a url path's last part, anything else as it is. */
export const toUrlKey: ToUrlKey = (key) => (typeof key === 'string' && key.includes('/') ? plainUrlKey(key) : key);

/** A product row (`{ product }`) with its category keys as url keys. */
export function productWithUrlKeys(row: unknown, plain: ToUrlKey): unknown {
    const product = (row as { product?: Row } | null)?.product;
    if (!product) return row;
    const attributes = product.custom_attributes as Array<{ attribute_code: string; value: unknown }> | undefined;
    const ext = product.extension_attributes as { category_links?: Row[] } | undefined;
    const categoryIds = (a: { attribute_code: string; value: unknown }) =>
        a.attribute_code === 'category_ids' && Array.isArray(a.value) ? { ...a, value: a.value.map(plain) } : a;
    return {
        ...(row as Row),
        product: {
            ...product,
            ...(attributes ? { custom_attributes: attributes.map(categoryIds) } : {}),
            ...(ext?.category_links
                ? { extension_attributes: { ...ext, category_links: ext.category_links.map((l) => ({ ...l, category_id: plain(l.category_id) })) } }
                : {}),
        },
    };
}

function conditionWithUrlKeys(node: unknown, plain: ToUrlKey): unknown {
    if (!node || typeof node !== 'object') return node;
    const each = node as Row;
    const listed = each.attribute_name === 'category_ids' && typeof each.value === 'string';
    return {
        ...each,
        ...(listed ? { value: String(each.value).split(',').map((key) => plain(key.trim())).join(',') } : {}),
        ...(Array.isArray(each.conditions) ? { conditions: each.conditions.map((child) => conditionWithUrlKeys(child, plain)) } : {}),
    };
}

/** A cart rule row (`{ rule }`) with the category keys its conditions test as url keys. */
export function ruleWithUrlKeys(row: unknown, plain: ToUrlKey): unknown {
    const rule = (row as { rule?: Row } | null)?.rule;
    if (!rule) return row;
    return {
        ...(row as Row),
        rule: {
            ...rule,
            ...(rule.condition ? { condition: conditionWithUrlKeys(rule.condition, plain) } : {}),
            ...(rule.action_condition ? { action_condition: conditionWithUrlKeys(rule.action_condition, plain) } : {}),
        },
    };
}

/** One recorded object's store copy, in the form a record made before DI-9 hashed it. */
function copyBeforeUrlPaths(kind: string, copy: unknown): unknown {
    if (PRODUCT_KINDS.includes(kind)) return productWithUrlKeys(copy, toUrlKey);
    if (kind === 'cart_rules') return ruleWithUrlKeys(copy, toUrlKey);
    if (kind === CATALOG_CATEGORIES_KIND) {
        const pair = copy as Row | null;
        return pair && typeof pair === 'object' ? { ...pair, member: toUrlKey(pair.member) } : copy;
    }
    return copy;
}

/**
 * The copy's hash as the record should be compared with it: the record's own when the copy hashes to
 * it with its url paths as url keys (a record made before DI-9), else the copy's hash now.
 */
export function storeCopyFingerprint(kind: string, recorded: string | undefined, copy: unknown): string {
    const now = fingerprintRow(copy);
    if (recorded === undefined || recorded === now) return now;
    return fingerprintRow(copyBeforeUrlPaths(kind, copy)) === recorded ? recorded : now;
}
