/**
 * The lookups a product row needs before Commerce will take it: a pack names things by what
 * a person reads (an attribute set's name, a category's url key, an option's label, a customer
 * group's code, a child's SKU), and Commerce wants this store's ids (DI-5; catalog spec §8).
 *
 * Every field runs both ways (step 05): install turns names into this store's ids, capture turns
 * ids back into names, so a captured pack installs anywhere. The two directions of a field sit
 * together and share one read of the store. A name the store cannot answer stops an install; an
 * id capture cannot name answers `undefined`, and capture keeps the id, as the service's export
 * does (export spec §2), and tells `unnamed` (step 14), so the save says which.
 *
 * Each answer is cached for one install or capture, as the service caches its own.
 *
 * Where this deliberately differs from the service: a url key is matched under the pack's root
 * category first, since a url key is not unique across a store; and a name that cannot be found
 * stops the install, where the service dropped it or sent it on unchanged.
 *
 * A url key two categories under one root share is saved as the category's url path instead
 * (`products/racks/racks`), and the install finds the category whose url path that is (DI-9, owner
 * 3 December 2026). Commerce lets a child reuse its parent's key, so the key alone cannot say which
 * one a product was in. A url key never holds a slash, so a key with one is a url path; one straight
 * under the root is written `/racks` so it holds one too. Every other key is saved as before, and a
 * pack's plain url key installs exactly as it did.
 *
 * Endpoints (spec §8): `GET categories/list`, `GET products/attributes/{code}`,
 * `GET customerGroups/search`, `GET products/{sku}`.
 *
 * @module features/data-installer/services/demoBuilderEngine/productLookups
 */

import { loadStoreSets } from './attributeSetsKind';
import {
    type AmbiguousCategoryKey,
    type KindContext,
    MissingNameError,
    readOrNull,
    segment,
} from './kindContext';
import { needsUnskipped } from './refusedRows';
import { plainLine, plainName } from '@/core/utils/plainText';
import { readAllPages } from '@/features/app-builder/services/erpFillReaders';

/** What the store holds for an attribute: how it is entered and its options. */
export interface StoreAttribute {
    attribute_id?: number | string;
    attribute_code?: string;
    frontend_input?: string;
    /** False for Commerce's own attributes, whose select values stay numeric both ways. */
    is_user_defined?: boolean;
    options?: Array<{ label?: string; value?: string }>;
}

/** The names Commerce gives two groups that packs spell another way (the service's aliases). */
const GROUP_ALIASES: Record<string, string> = {
    General: 'Default (General)',
    'NOT LOGGED IN': 'Guest',
};

/** The same two groups the other way round, tried when the pack's own spelling finds nothing (step 08). */
const OTHER_SPELLING: Record<string, string> = {
    'Default (General)': 'General',
    Guest: 'NOT LOGGED IN',
};

export const isNumeric = (value: unknown): boolean => /^\d+$/u.test(String(value));

function equalLabel(a: string | undefined, b: string): boolean {
    return (a ?? '').trim().toLowerCase() === b.trim().toLowerCase();
}

function search(field: string, value: string): string {
    return (
        `searchCriteria[filterGroups][0][filters][0][field]=${field}` +
        `&searchCriteria[filterGroups][0][filters][0][value]=${encodeURIComponent(value)}`
    );
}

/** A category as `GET categories/{id}` answers it, in the fields the engine reads. */
export interface StoreCategory {
    id: number;
    name: string;
    parent_id?: number;
    /** Ids from the top of the tree, slash-separated: `1/2/41`. */
    path?: string;
    is_active?: boolean;
    position?: number;
    include_in_menu?: boolean;
    /** The category's children's ids, comma-separated. */
    children?: string;
    custom_attributes?: Array<{ attribute_code: string; value: unknown }>;
}

/** Lookups for one install's or capture's products: each field, name to id and id to name. */
export interface ProductLookups {
    setId(name: string): Promise<number>;
    setName(id: number | string): Promise<string | undefined>;
    /** A url key, or a url path (`categoryUrlKey`), to this store's category id. */
    categoryId(urlKey: string): Promise<string>;
    /** The category's url key, or its url path when another category under its root has the key. */
    categoryUrlKey(id: number | string): Promise<string | undefined>;
    /** The category itself, or null when the store has none by that id. */
    category(id: number | string): Promise<StoreCategory | null>;
    attribute(code: string): Promise<StoreAttribute>;
    attributeCode(id: number | string): Promise<string | undefined>;
    optionId(code: string, label: string): Promise<string>;
    optionLabel(code: string, id: number | string): Promise<string | undefined>;
    groupId(code: string): Promise<number>;
    groupCode(id: number | string): Promise<string | undefined>;
    productId(sku: string): Promise<number>;
    productSku(id: number | string): Promise<string | undefined>;
    /**
     * Told of each id capture could not turn into a name and kept as it is (`nameOrId`,
     * `packForm.ts`), so a save can name them in its outcome rather than keep them silently
     * (step 14, item 14). Absent outside a save.
     */
    unnamed?: (what: string, id: string) => void;
}

function cached<T>(read: (key: string) => Promise<T>): (key: number | string) => Promise<T> {
    const answers = new Map<string, Promise<T>>();
    return (raw) => {
        const key = String(raw);
        if (!answers.has(key)) answers.set(key, read(key));
        return answers.get(key) as Promise<T>;
    };
}

/** The url key a category carries among its custom attributes. */
export function urlKeyOf(category: Pick<StoreCategory, 'custom_attributes'>): string | undefined {
    const value = category.custom_attributes?.find((a) => a.attribute_code === 'url_key')?.value;
    return typeof value === 'string' ? value : undefined;
}

/** The url key a pack's category key ends in: the key itself, or a url path's last part. */
export function plainUrlKey(key: string): string {
    return key.slice(key.lastIndexOf('/') + 1);
}

/** The level-1 root a category sits under: the second id of its path (`1/2/41` is under 2). */
const rootIdOf = (path: string | undefined): string | undefined => path?.split('/')[1];

/** The first item of a search filtered on one field, or undefined. */
async function firstWhere<T>(
    ctx: KindContext,
    path: string,
    field: string,
    value: string,
): Promise<T | undefined> {
    return (await readAllPages<T>(ctx.get, path, `&${search(field, value)}`))[0];
}

/** Attribute sets: name to id and back, from the one list of the store's sets. */
function setLookups(ctx: KindContext): Pick<ProductLookups, 'setId' | 'setName'> {
    return {
        setId: cached(async (name) => {
            await loadStoreSets(ctx);
            const id = ctx.session.setIds.get(name);
            if (id === undefined)
                throw new MissingNameError(
                    'attribute_sets',
                    name,
                    plainLine`Commerce has no attribute set named ${plainName(name)}.`,
                );
            return id;
        }),
        setName: async (id) => {
            await loadStoreSets(ctx);
            return [...ctx.session.setIds].find(([, setId]) => String(setId) === String(id))?.[0];
        },
    };
}

/** Categories: url key to id (under the pack's root first) and id back to url key. */
/** A category as `categories/list` answers it, enough to place it and name it. */
interface FoundCategory {
    id: number;
    path?: string;
    name?: string;
}

/** Record a url key that matched more than one category, for the install's result (DI-9). */
function noteAmbiguousKey(
    session: KindContext['session'],
    urlKey: string,
    candidates: FoundCategory[],
): void {
    const names = candidates.map((c) => c.name ?? String(c.id));
    if (!session.ambiguousCategoryKeys) session.ambiguousCategoryKeys = new Map();
    session.ambiguousCategoryKeys.set(urlKey, { chosen: names[0], names });
}

/**
 * The install result's line for the url keys that matched more than one category (DI-9): which
 * key, which categories, and where everything linking it went. Nothing when every key was unique.
 */
export function ambiguousKeysLine(
    keys: ReadonlyMap<string, AmbiguousCategoryKey> | undefined,
): string | undefined {
    if (!keys || keys.size === 0) return undefined;
    return [...keys]
        .map(
            ([key, { chosen, names }]) =>
                `The url ${key.includes('/') ? 'path' : 'key'} ${key} names ${names.length} categories (${names.join(', ')}), so everything linking it went into ${chosen}.`,
        )
        .join(' ');
}

function categoryLookups(
    ctx: KindContext,
): Pick<ProductLookups, 'categoryId' | 'categoryUrlKey' | 'category'> {
    const category = cached((id) =>
        readOrNull<StoreCategory>(ctx.get, `categories/${segment(id)}`),
    );
    const holders = cached((urlKey) =>
        readAllPages<FoundCategory>(ctx.get, 'categories/list', `&${search('url_key', urlKey)}`),
    );
    // The url keys from below the level-1 root down to the category, the way Commerce builds its url path.
    const urlPath = async (id: number | string): Promise<string | undefined> => {
        const ids = (await category(String(id)))?.path?.split('/').slice(2) ?? [];
        const keys = await Promise.all(ids.map(async (each) => {
            const found = await category(each);
            return found ? urlKeyOf(found) : undefined;
        }));
        return ids.length > 0 && keys.every(Boolean) ? keys.join('/') : undefined;
    };
    return {
        categoryId: cached(async (key) => {
            const found = await holders(plainUrlKey(key));
            const root = `/${ctx.session.rootCategory.id}/`;
            // Under the target's root first; anywhere when nothing there matches.
            const underRoot = found.filter((c) => `${c.path ?? ''}/`.includes(root));
            const candidates = underRoot.length > 0 ? underRoot : found;
            const pick = candidates[0];
            if (!pick)
                throw new MissingNameError(
                    'categories',
                    key,
                    plainLine`Commerce has no category with the url key ${plainName(key)}.`,
                );
            if (candidates.length === 1) return String(pick.id);
            if (key.includes('/')) {
                const paths = await Promise.all(candidates.map((c) => urlPath(c.id)));
                const named = candidates[paths.indexOf(key.replace(/^\//u, ''))];
                if (named) return String(named.id);
            }
            noteAmbiguousKey(ctx.session, key, candidates);
            return String(pick.id);
        }),
        categoryUrlKey: async (id) => {
            const found = await category(String(id));
            const key = found ? urlKeyOf(found) : undefined;
            if (!found || !key) return key;
            const sameRoot = (await holders(key)).filter((c) => rootIdOf(c.path) === rootIdOf(found.path));
            const path = sameRoot.length > 1 ? await urlPath(found.id) : undefined;
            if (!path) return key;
            return path.includes('/') ? path : `/${path}`;
        },
        category: (id) => category(String(id)),
    };
}

/**
 * Stop a row that names an option this install skipped, so the row is skipped too, saying so.
 *
 * @param key - `<attribute code>/<label>`, matched whatever its case, as labels are
 */
function needsOption(ctx: KindContext, key: string): void {
    const skipped = ctx.session.skipped?.find((row) => row.kind === 'attribute_options' && equalLabel(row.key, key));
    if (skipped) needsUnskipped(ctx.session, skipped.kind, skipped.key);
}

/** Attributes and their options: code to attribute and back, label to option id and back. */
function attributeLookups(
    ctx: KindContext,
): Pick<ProductLookups, 'attribute' | 'attributeCode' | 'optionId' | 'optionLabel'> {
    const attribute = cached(async (code) => {
        const found = await readOrNull<StoreAttribute>(
            ctx.get,
            `products/attributes/${encodeURIComponent(code)}`,
        );
        if (!found)
            throw new MissingNameError(
                'product_attributes',
                code,
                plainLine`Commerce has no attribute ${plainName(code)}.`,
            );
        return found;
    });
    return {
        attribute,
        attributeCode: cached(
            async (id) =>
                (
                    await firstWhere<{ attribute_code?: string }>(
                        ctx,
                        'products/attributes',
                        'attribute_id',
                        id,
                    )
                )?.attribute_code,
        ),
        optionId: async (code, label) => {
            // By label first; then by the option's own code, which is what a layout field
            // stores and a pack sends (`1column`, never "1 column").
            const options = (await attribute(code)).options ?? [];
            const named = options.find((o) => equalLabel(o.label, label));
            // One this install skipped is never another option that happens to have its name as an id.
            if (!named) needsOption(ctx, `${code}/${label}`);
            const option = named ?? options.find((o) => o.value === label);
            if (!option?.value)
                throw new MissingNameError(
                    'product_attributes',
                    code,
                    plainLine`The attribute ${plainName(code)} has no option "${plainName(label)}".`,
                );
            return option.value;
        },
        optionLabel: async (code, id) => {
            const option = ((await attribute(code)).options ?? []).find(
                (o) => o.value === String(id),
            );
            return option?.label?.trim() || undefined;
        },
    };
}

/** Customer groups: code to id (with the service's aliases) and id back to code. */
function groupLookups(ctx: KindContext): Pick<ProductLookups, 'groupId' | 'groupCode'> {
    return {
        groupId: cached(async (code) => {
            if (isNumeric(code)) return Number(code);
            // The pack's spelling's alias first, as before, then the other spelling (step 08).
            const first = GROUP_ALIASES[code] ?? code;
            for (const wanted of first === code ? [code, OTHER_SPELLING[code]] : [first, code]) {
                if (wanted === undefined) continue;
                const found = await readAllPages<{ id: number; code: string }>(
                    ctx.get,
                    'customerGroups/search',
                    `&${search('customer_group_code', wanted)}`,
                );
                const pick = found.find((g) => g.code === wanted);
                if (pick) return pick.id;
            }
            throw new MissingNameError(
                'customer_groups',
                code,
                plainLine`Commerce has no customer group ${plainName(code)}.`,
            );
        }),
        groupCode: cached(
            async (id) =>
                (await readOrNull<{ code?: string }>(ctx.get, `customerGroups/${segment(id)}`))
                    ?.code,
        ),
    };
}

/** Products: SKU to id and id back to SKU, the SKU kept exactly as the store holds it. */
function productIdLookups(ctx: KindContext): Pick<ProductLookups, 'productId' | 'productSku'> {
    return {
        productId: cached(async (sku) => {
            const known = ctx.session.productIds?.get(sku.toLowerCase());
            if (known !== undefined) return known;
            const found = await readOrNull<{ id?: number }>(
                ctx.get,
                `products/${encodeURIComponent(sku)}`,
            );
            if (found?.id === undefined)
                throw new MissingNameError('products', sku, plainLine`Commerce has no product ${plainName(sku)}.`);
            return found.id;
        }),
        productSku: cached(
            async (id) =>
                (await firstWhere<{ sku?: string }>(ctx, 'products', 'entity_id', id))?.sku,
        ),
    };
}

/** The lookups, over this install's or capture's Commerce access and session. */
export function productLookups(ctx: KindContext): ProductLookups {
    return {
        ...setLookups(ctx),
        ...categoryLookups(ctx),
        ...attributeLookups(ctx),
        ...groupLookups(ctx),
        ...productIdLookups(ctx),
    };
}
