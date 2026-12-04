/**
 * Which of a pack's rows the store already has that this engine did not make, for the preview
 * (`storeChanges.ts`): installing leaves them as they are, so they are not counted as new. Each kind is
 * matched the way its install matches it, with the install's own reads:
 *
 * | Kind | The store has it when |
 * |---|---|
 * | products, gift cards | a product has the SKU, whatever its case |
 * | attributes, their options, sets, set assignments | by code, label, name, and the set's own list (DI-32 for a yes/no's options) |
 * | categories | a category of that name is under the same parent, from the root down (`placeInStore`) |
 * | customer groups | a group has the code exactly (`groupByCode`) |
 * | customers, in either form | the install target's website has the email (`customerByEmail`) |
 * | companies | a company has the name, else the pack's company email (`companyByName`) |
 * | shared catalogs | a catalog has the name, or the pack's customer group already has a catalog, which the install uses in its place |
 * | what is in a shared catalog | that catalog holds the company, category or product |
 * | cart rules, coupons | by name, by code |
 * | sources, stocks, their links | by code while switched on, by name, by both |
 *
 * A pack that replaces the one the demo uses installs into a store without what that one made: those
 * rows (`leaving`) are new again.
 *
 * Reads only. A store without B2B answers its routes 404, read as having none.
 *
 * @module features/data-installer/services/demoBuilderEngine/alreadyInStore
 */

import { madeByEngine } from './adoptedObjects';
import { loadStoreSets } from './attributeSetsKind';
import { ATTRIBUTE_KIND, ATTRIBUTE_OPTION_KIND } from './attributesKind';
import {
    type AssignmentKind,
    CATALOG_KIND,
    COMPANY_KIND,
    CUSTOMER_GROUP_KIND,
    CUSTOMER_KIND,
    type FlatAssignment,
    isAssignmentKind,
} from './b2bKeys';
import {
    companyByName,
    customerByEmail,
    groupByCode,
    onceCatalogs,
    readHeld,
    sameText,
} from './b2bReads';
import { CART_RULE_KIND, ruleByName } from './cartRulesKind';
import { CATEGORY_KIND, parseCategoryPack } from './categoriesKind';
import { COUPON_KIND, couponByCode } from './couponsKind';
import { CUSTOMERS_EXPORT_KIND } from './customersExportKind';
import type { CreatedObject } from './installRecord';
import { type KindContext, REQUESTS_AT_ONCE, segment } from './kindContext';
import { GIFT_CARD_KIND } from './productKinds';
import type { ProductLookups, StoreAttribute } from './productLookups';
import { type CatalogRows, catalogInPlaceOf, heldRefs, memberRef } from './sharedCatalogKinds';
import { LINK_KIND, SOURCE_KIND, STOCK_KIND } from './stockKinds';
import { onceInventory, packRowsOf, readProducts } from './storeCopies';
import { type ClashScope, placeInStore } from './urlKeyClashes';
import { runInBatches } from '@/core/utils/promiseUtils';
import { absentAsEmpty } from '@/features/app-builder/services/erpFillReaders';
import type { Inventory } from '@/features/app-builder/services/storePreparation/warehouseSetup';
import type { CommerceSetAttribute, CommerceSharedCatalog } from '@/types/commerceWire';

/** What telling the rows apart needs beside the store. */
export interface StoreHasInputs {
    /** The pack's rows, as they would be placed (`placeCategories`). */
    items: Record<string, unknown>;
    /** Where its categories go, and what this engine made before. */
    scope: ClashScope;
    /** What the pack this one replaces made, which goes before this one installs. */
    leaving?: readonly CreatedObject[];
}

/** Of these rows of a kind, by the pack's name for each, those the store already has. */
export type StoreHas = (kind: string, keys: string[]) => Promise<Set<string>>;

/** The keys that pass, asked a few at a time. */
async function passing(
    keys: string[],
    test: (key: string) => Promise<boolean>,
): Promise<Set<string>> {
    const answers = await runInBatches(keys, REQUESTS_AT_ONCE, test);
    return new Set(keys.filter((_key, i) => answers[i]));
}

/** An inventory row: a source by code, and only while switched on; a stock by name; a link by its stock's name and source code. */
async function inventoryInStore(
    inventory: () => Promise<Inventory>,
    kind: string,
    keys: string[],
): Promise<Set<string>> {
    const { sources, stocks, links } = await inventory();
    const present = new Set<string>();
    if (kind === SOURCE_KIND)
        for (const s of sources) if (s.enabled !== false) present.add(s.source_code);
    if (kind === STOCK_KIND) for (const s of stocks) present.add(s.name);
    if (kind === LINK_KIND) {
        const nameOf = new Map(stocks.map((s) => [s.stock_id, s.name]));
        for (const l of links) present.add(`${nameOf.get(l.stock_id) ?? ''}/${l.source_code}`);
    }
    return new Set(keys.filter((key) => present.has(key)));
}

/** The store's attribute an option (`<attribute code>/<label>`) is of, or none. */
export const attributeOfOption = (
    lk: ProductLookups,
    key: string,
): Promise<StoreAttribute | undefined> =>
    lk.attribute(key.slice(0, key.indexOf('/'))).catch(() => undefined);

/**
 * An option its attribute already has, matched the way install matches them (`addMissingOptions`). An
 * attribute's options are made with it and are not recorded on their own, so nothing else says so.
 */
const optionInStore =
    (lk: ProductLookups) =>
    async (key: string): Promise<boolean> =>
        (await attributeOfOption(lk, key))?.options?.some((option) =>
            sameText(option.label, key.slice(key.indexOf('/') + 1)),
        ) ?? false;

/**
 * An assignment (`<set name>/<attribute code>`) the store already has, matched the way install matches
 * them (`installAssignments`): one read of each set's attributes. Install records none of these, so
 * nothing else says so (live, 2026-11-06: an unchanged Luma "would add" 9).
 */
async function assignmentsInStore(ctx: KindContext, keys: string[]): Promise<Set<string>> {
    await loadStoreSets(ctx);
    const members = new Map<string, Promise<Set<string>>>();
    const membersOf = (name: string): Promise<Set<string>> => {
        const id = ctx.session.setIds.get(name);
        if (id === undefined) return Promise.resolve(new Set());
        if (!members.has(name)) {
            const read = ctx.get(`products/attribute-sets/${segment(id)}/attributes`).then(
                (a) => (a ?? []) as CommerceSetAttribute[],
                () => [],
            );
            members.set(
                name,
                read.then((attributes) => new Set(attributes.map((a) => a.attribute_code ?? ''))),
            );
        }
        return members.get(name) as Promise<Set<string>>;
    };
    return passing(keys, async (key) => {
        const slash = key.lastIndexOf('/');
        return (await membersOf(key.slice(0, slash))).has(key.slice(slash + 1));
    });
}

/** Whether a thing in the store is one that is leaving, by its id: it may be found by another name. */
type IsLeaving = (kind: string, id: number | string | undefined) => boolean;

/** The store's company of this name or email, but one that is leaving; none on a store without B2B. */
async function companyFound(
    ctx: KindContext,
    isLeaving: IsLeaving,
    name: string,
    email?: string,
): Promise<boolean> {
    const [found] = await absentAsEmpty(async () => [await companyByName(ctx.get, name, email)]);
    return found !== undefined && !isLeaving(COMPANY_KIND, found.id);
}

type CompanyRow = { variables?: { input?: { company_email?: string } } } | undefined;

/** The shared catalogs the store has, and what it would use for each the pack names. */
function catalogReads(
    ctx: KindContext,
    lk: ProductLookups,
    items: Record<string, unknown>,
    isLeaving: IsLeaving,
) {
    const all = onceCatalogs(ctx.get);
    const rows = packRowsOf(CATALOG_KIND, items) as Map<string, CatalogRows[number]>;
    const found = async (name: string): Promise<CommerceSharedCatalog | undefined> => {
        const catalogs = (await all()).filter((c) => !isLeaving(CATALOG_KIND, c.id));
        const named = catalogs.find((c) => c.name === name);
        const group = rows.get(name)?.sharedCatalog.customer_group_id;
        if (named || group === undefined) return named;
        return catalogInPlaceOf(catalogs, await lk.groupId(String(group)).catch(() => undefined));
    };
    const held = new Map<number, ReturnType<typeof readHeld>>();
    const heldBy = (id: number): ReturnType<typeof readHeld> => {
        if (!held.has(id)) held.set(id, readHeld(ctx.get, id));
        return held.get(id) as ReturnType<typeof readHeld>;
    };
    return { found, heldBy };
}

/** An assignment the catalog the install would use already holds. A member the store lacks is in none. */
const pairInStore = (
    ctx: KindContext,
    kind: AssignmentKind,
    items: Record<string, unknown>,
    catalogs: ReturnType<typeof catalogReads>,
) => {
    const pairs = packRowsOf(kind, items) as Map<string, FlatAssignment>;
    return async (key: string): Promise<boolean> => {
        const pair = pairs.get(key);
        const catalog = pair && (await catalogs.found(pair.catalog));
        if (catalog?.id === undefined) return false;
        const held = heldRefs(kind, await catalogs.heldBy(catalog.id));
        if (held.size === 0) return false;
        const ref = await memberRef(ctx, kind, pair?.member ?? '').catch(() => undefined);
        return ref !== undefined && held.has(ref);
    };
};

/** The rows what is leaving made: new again once it is gone. An attribute takes its options with it. */
function leavingKeys(leaving: readonly CreatedObject[]): (kind: string, key: string) => boolean {
    // A customer in the import form is recorded as any customer is.
    const recordedAs = (kind: string): string =>
        kind === CUSTOMERS_EXPORT_KIND ? CUSTOMER_KIND : kind;
    const slot = (kind: string, key: string): string => `${recordedAs(kind)} ${key.toLowerCase()}`;
    const made = new Set(madeByEngine(leaving).map((o) => slot(o.kind, o.key ?? o.id)));
    return (kind, key) =>
        made.has(slot(kind, key)) ||
        (kind === ATTRIBUTE_OPTION_KIND &&
            made.has(slot(ATTRIBUTE_KIND, key.slice(0, key.indexOf('/')))));
}

/** The store's own rows of each kind told apart, as the module comment says; none of any other kind. */
function storeReads(
    ctx: KindContext,
    lk: ProductLookups,
    { items, scope, leaving }: StoreHasInputs,
): Record<string, StoreHas> {
    const { get, session } = ctx;
    const inventory = onceInventory(ctx);
    const going = new Set(madeByEngine([...(leaving ?? [])]).map((o) => `${o.kind} ${o.id}`));
    const isLeaving: IsLeaving = (kind, id) => going.has(`${kind} ${id}`);
    const catalogs = catalogReads(ctx, lk, items, isLeaving);
    const companies = packRowsOf(COMPANY_KIND, items) as Map<string, CompanyRow>;
    const one =
        (test: (key: string) => Promise<boolean>): StoreHas =>
        (_kind, keys) =>
            passing(keys, test);
    const products: StoreHas = async (_kind, keys) => {
        // Commerce matches a SKU whatever its case (install's own lookup does too).
        const found = new Set((await readProducts(ctx, keys)).map((p) => p.sku.toLowerCase()));
        return new Set(keys.filter((sku) => found.has(sku.toLowerCase())));
    };
    const customers = one(
        async (email) => (await customerByEmail(get, email, session.websiteId)) !== undefined,
    );
    const inInventory: StoreHas = (kind, keys) => inventoryInStore(inventory, kind, keys);
    return {
        products,
        [GIFT_CARD_KIND]: products,
        [SOURCE_KIND]: inInventory,
        [STOCK_KIND]: inInventory,
        [LINK_KIND]: inInventory,
        [ATTRIBUTE_KIND]: one((code) =>
            lk.attribute(code).then(
                () => true,
                () => false,
            ),
        ),
        [ATTRIBUTE_OPTION_KIND]: one(optionInStore(lk)),
        attribute_sets: async (_kind, keys) => {
            await loadStoreSets(ctx);
            return new Set(keys.filter((name) => session.setIds.has(name)));
        },
        attribute_assign_to_set: (_kind, keys) => assignmentsInStore(ctx, keys),
        [CATEGORY_KIND]: async (_kind, keys) => {
            const { found } = await placeInStore(
                get,
                parseCategoryPack(items[CATEGORY_KIND]),
                scope,
            );
            return new Set(keys.filter((key) => found.has(key)));
        },
        [CART_RULE_KIND]: one(async (name) => (await ruleByName(get, name)) !== undefined),
        [COUPON_KIND]: one(async (code) => (await couponByCode(get, code)) !== undefined),
        [CUSTOMER_GROUP_KIND]: one(async (code) => (await groupByCode(get, code)) !== undefined),
        [CUSTOMER_KIND]: customers,
        [CUSTOMERS_EXPORT_KIND]: customers,
        [COMPANY_KIND]: one((name) =>
            companyFound(
                ctx,
                isLeaving,
                name,
                companies.get(name)?.variables?.input?.company_email,
            ),
        ),
        [CATALOG_KIND]: one(async (name) => (await catalogs.found(name)) !== undefined),
        ...Object.fromEntries(
            Object.keys(items)
                .filter(isAssignmentKind)
                .map((kind) => [kind, one(pairInStore(ctx, kind, items, catalogs))]),
        ),
    };
}

/** The question the preview asks of each kind, its reads shared between them. */
export function storeHas(ctx: KindContext, lk: ProductLookups, inputs: StoreHasInputs): StoreHas {
    const reads = storeReads(ctx, lk, inputs);
    const goes = leavingKeys(inputs.leaving ?? []);
    return async (kind, keys) => {
        const asked = keys.filter((key) => !goes(kind, key));
        return asked.length > 0 && reads[kind] ? reads[kind](kind, asked) : new Set();
    };
}
