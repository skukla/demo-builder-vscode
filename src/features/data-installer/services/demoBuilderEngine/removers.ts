/**
 * How each recorded kind is taken back out of the store (DI-5), and which may be (step 05). Shared
 * by removing a whole pack (`packRemoval.ts`), by a repeat install taking out what the pack no longer
 * has (`repeatInstall.ts`), and by the preview of one, so the three never decide two ways.
 *
 * A category, an attribute set or a cart rule this engine made is kept while it holds anything the
 * engine did not make (and an attribute or option while a product that stays carries it), or is not taking out in the same removal (a rule's coupons go with it, step 11): Commerce deletes a category's children with
 * it and leaves its products in no category, and (by Magento's schema, from memory, not yet checked
 * live) deletes a set's products with it.
 *
 * Everything is decided before anything is written, so no write touches an object a later decision
 * keeps (live, 2026-10-30: the assignments went first, unassigning a company a later decision kept,
 * which moved it and the SC's customer in it to group 1). Companies are decided first, since what a
 * kept company keeps (`b2bContainers.ts`) the other containers must see as staying; the assignments
 * last, since one is taken out only when neither side it links is staying.
 *
 * @module features/data-installer/services/demoBuilderEngine/removers
 */

import { nounOf } from '../../plainFailure';
import type { AlsoLeaving, HeldBy } from '../importRequest';
import { type Carrier, attributeHold, carriersOnce } from './attributeHolds';
import { ASSIGNMENT_KIND, removeAssignment, removeAttributeSet } from './attributeSetsKind';
import { ATTRIBUTE_KIND, ATTRIBUTE_OPTION_KIND, removeAttribute, removeAttributeOption } from './attributesKind';
import { type Taking, b2bHeldByOthers, isB2bContainer } from './b2bContainers';
import { type AssignmentKind, CATALOG_CATEGORIES_KIND, CATALOG_COMPANIES_KIND, CATALOG_KIND, CATALOG_PRODUCTS_KIND, COMPANY_KIND, CUSTOMER_GROUP_KIND, CUSTOMER_KIND, isAssignmentKind } from './b2bKeys';
import { CART_RULE_KIND, removeCartRule } from './cartRulesKind';
import { CATEGORY_KIND, removeCategory } from './categoriesKind';
import { removeCompany } from './companiesKind';
import { COUPON_KIND, couponsOfRule, removeCoupon } from './couponsKind';
import { removeCustomer, removeCustomerGroup } from './customerKinds';
import { fewReadsAtOnce } from './fewReadsAtOnce';
import type { CreatedObject } from './installRecord';
import { REQUESTS_AT_ONCE, readOrNull, segment } from './kindContext';
import { ROOT_KEY } from './packForm';
import { storeShowingRoot } from './packRootStep';
import { PRODUCT_KIND, PRODUCT_KINDS } from './productKinds';
import type { StoreCategory } from './productLookups';
import { removeProduct } from './productsKind';
import { MEMBER_KINDS, removeAssignmentPairs, removeCatalog, splitPair } from './sharedCatalogKinds';
import { removeSource, removeStock, removeStockSourceLinks } from './stockKinds';
import { PlainError, plain, plainAnd, plainLine, plainName, type PlainText } from '@/core/utils/plainText';
import { CommerceReadError, readAllPages } from '@/features/app-builder/services/erpFillReaders';
import type { CommerceGet, CommerceSend } from '@/types/commerceWire';

/** Commerce access for removal. */
export interface RemovalAccess {
    get: CommerceGet;
    send: CommerceSend;
}

type Remover = (commerce: RemovalAccess, object: CreatedObject) => Promise<void>;

/** How each recorded kind is taken back. */
const REMOVERS: Record<string, Remover> = {
    attribute_sets: (c, o) => removeAttributeSet(c.send, o.id),
    product_attributes: (c, o) => removeAttribute(c.send, o.id),
    attribute_options: (c, o) => removeAttributeOption(c.send, o.id),
    attribute_assign_to_set: (c, o) => removeAssignment(c.send, o.id),
    categories: (c, o) => removeCategory(c.send, o.id),
    stocks: (c, o) => removeStock(c, o),
    sources: (c, o) => removeSource(c, o.id),
    stock_source_links: (c, o) => removeStockSourceLinks(c.send, [o.id]),
    products: (c, o) => removeProduct(c.send, o.id),
    giftcards: (c, o) => removeProduct(c.send, o.id),
    // Step 08.
    customer_groups: (c, o) => removeCustomerGroup(c.send, o.id),
    customers: (c, o) => removeCustomer(c.send, o.id),
    b2b_shared_catalogs: (c, o) => removeCatalog(c.send, o.id),
    b2b_companies: (c, o) => removeCompany(c.send, o.id),
    b2b_shared_catalog_company_assignments: (c, o) => removeAssignmentPairs(c.send, CATALOG_COMPANIES_KIND, [o.id]),
    b2b_shared_catalog_categories: (c, o) => removeAssignmentPairs(c.send, CATALOG_CATEGORIES_KIND, [o.id]),
    b2b_shared_catalog_products: (c, o) => removeAssignmentPairs(c.send, CATALOG_PRODUCTS_KIND, [o.id]),
    // Step 11: Commerce deletes a rule's coupons with it.
    cart_rules: (c, o) => removeCartRule(c.send, o.id),
    coupons: (c, o) => removeCoupon(c.send, o.id),
};

/**
 * Take one recorded object back out of the store.
 *
 * @throws TakeBackRefused when Commerce answers with an error; Error naming the object otherwise
 */
export async function takeBack(commerce: RemovalAccess, object: CreatedObject): Promise<void> {
    const remover = REMOVERS[object.kind];
    if (!remover) {
        throw new PlainError(
            plainLine`The install record lists a ${nounOf(object.kind, 1)}, which Demo Builder cannot uninstall.`,
            `The install record lists a ${object.kind}, which Demo Builder cannot take back.`,
        );
    }
    try {
        await remover(commerce, object);
    } catch (error) {
        // rejected-words: not on screen (raw detail for the log)
        const what = `Could not take back ${object.kind} ${object.id}`;
        if (error instanceof CommerceReadError) throw new TakeBackRefused(what, error);
        throw new PlainError(
            plainLine`Could not uninstall ${nounOf(object.kind, 1)} ${plainName(object.key ?? object.id)}.`,
            `${what}: ${error instanceof Error ? error.message : String(error)}`,
        );
    }
}

/**
 * Commerce answered a take-back with an error: its status stays readable, so a refusal of the one
 * object (`isRowRefusal`) can leave it in the store and carry on (`takeBackAll`).
 */
export class TakeBackRefused extends CommerceReadError {
    constructor(
        what: string,
        /** Commerce's own answer. */
        readonly refusal: CommerceReadError,
    ) {
        super(`${what}: ${refusal.message}`, refusal.status);
        this.name = 'TakeBackRefused';
    }
}

/** A container kept because it holds what the engine did not make. */
export interface KeptContainer {
    object: CreatedObject;
    kind: 'category' | 'set' | 'company' | 'shared catalog' | 'customer group' | 'customer' | 'cart rule' | 'attribute' | 'attribute option';
    name: string;
    /** How many things of the SC's it holds. */
    count: number;
    /** Each of them, where the decision read them: what would have to go for it to go (DI-40). */
    heldBy?: HeldBy[];
    holds: 'category' | 'product' | 'coupon' | 'thing';
    /**
     * Why it was kept, in words, when one count of one thing cannot say it (step 08: a catalog
     * holding products and a company; a company whose members could not be read).
     */
    reason?: PlainText;
    /**
     * Kept with it, as one, and on the record too (live, 2026-10-30; `b2bContainers.ts`): a shared
     * catalog's customer group, which Commerce deletes with the catalog; a company's admin, which
     * Commerce will not delete while the company stands, and its catalog with that catalog's group.
     */
    with?: KeptPartner[];
    /** The pack's root, kept because this store (as the Admin names it) shows it as its root (step 12). */
    rootOfStore?: string;
}

/** One thing kept with a container, and how its line names it ("its admin"; "its <kind>" by default). */
export interface KeptPartner {
    object: CreatedObject;
    kind: KeptContainer['kind'];
    name: string;
    as?: PlainText;
}

/** Every object a removal kept: each container, and what was kept with it. */
export function keptObjects(kept: readonly KeptContainer[]): CreatedObject[] {
    return kept.flatMap((k) => [k.object, ...(k.with ?? []).map((p) => p.object)]);
}

export const keyOfObject = (kind: string, id: string) => `${kind}\u0000${id}`;

/** The kind an install record keeps each of a clearing's lists under, so the two meet on one key. */
const LEAVING_KINDS: ReadonlyArray<readonly [keyof AlsoLeaving, string]> = [
    ['skus', PRODUCT_KIND],
    ['customers', CUSTOMER_KIND],
    ['companies', COMPANY_KIND],
    ['sharedCatalogs', CATALOG_KIND],
    ['customerGroups', CUSTOMER_GROUP_KIND],
    ['categories', CATEGORY_KIND],
    ['cartRules', CART_RULE_KIND],
    ['coupons', COUPON_KIND],
];

/** What a clearing deletes next, as the keys `taking` holds; none for a plain uninstall. */
export const leavingKeys = (leaving: AlsoLeaving = {}): Set<string> =>
    new Set(LEAVING_KINDS.flatMap(([list, kind]) => (leaving[list] ?? []).map((id) => keyOfObject(kind, id))));

/** The products in a set or a category, by SKU; none when the store has no such search. */
export async function productsWhere(get: CommerceGet, field: 'attribute_set_id' | 'category_id', id: string): Promise<string[]> {
    // SKUs only: whole products, a hundred to a page, made Luma's keep decisions take over two minutes (2026-11-06).
    const criteria = `&searchCriteria[filterGroups][0][filters][0][field]=${field}&searchCriteria[filterGroups][0][filters][0][value]=${segment(id)}&fields=total_count,items[sku]`;
    try {
        return (await readAllPages<{ sku: string }>(get, 'products', criteria)).map((p) => p.sku);
    } catch (error) {
        if (error instanceof CommerceReadError && error.status === 404) return [];
        throw error;
    }
}

const productsHeld = (skus: readonly string[]): HeldBy[] => skus.map((id) => ({ kind: PRODUCT_KIND, id }));

/** Whether a SKU is a product or gift card the same removal is taking. */
const takingSku = (taking: ReadonlySet<string>, sku: string): boolean => PRODUCT_KINDS.some((kind) => taking.has(keyOfObject(kind, sku)));

/**
 * A cart rule this engine made, kept while it holds a coupon not going with it (step 11): Commerce
 * deletes a rule's coupons with it. Its coupons are `GET coupons/search` on `rule_id`; a read that
 * fails keeps it. Named as the store calls it now (`GET salesRules/{id}`, `name`).
 */
async function cartRuleHeld(get: CommerceGet, object: CreatedObject, taking: ReadonlySet<string>): Promise<KeptContainer | undefined> {
    let others: HeldBy[];
    try {
        others = (await couponsOfRule(get, object.id)).map((c) => ({ kind: COUPON_KIND, id: String(c.coupon_id) })).filter((c) => !taking.has(keyOfObject(c.kind, c.id)));
    } catch (error) {
        if (error instanceof CommerceReadError && error.status === 404) return undefined;
        return { object, kind: 'cart rule', name: object.key ?? object.id, count: 0, holds: 'thing', reason: plain('Demo Builder could not read its coupons') };
    }
    if (others.length === 0) return undefined;
    const rule = await readOrNull<{ name?: string }>(get, `salesRules/${segment(object.id)}`).catch(() => null);
    return { object, kind: 'cart rule', name: rule?.name || object.key || object.id, count: others.length, holds: 'coupon', heldBy: others };
}

/**
 * A category this engine made, kept while it holds a category or a product that is staying.
 *
 * @param childStays - whether a child category, by id, is staying: one not in the removal, or one
 *   decided before this one and kept
 */
async function categoryHeld(get: CommerceGet, object: CreatedObject, taking: ReadonlySet<string>, childStays: (id: string) => Promise<boolean>): Promise<KeptContainer | undefined> {
    const category = await readOrNull<StoreCategory>(get, `categories/${segment(object.id)}`);
    const name = category?.name ?? object.id;
    // Step 12: a store the SC pointed at the pack's root would be left with no root at all.
    const showing = object.key === ROOT_KEY ? await storeShowingRoot(get, object.id) : undefined;
    if (showing) return { object, kind: 'category', name, count: 0, holds: 'thing', reason: showing.reason, ...(showing.store ? { rootOfStore: showing.store } : {}) };
    const children = (category?.children ?? '').split(',').map((id) => id.trim()).filter((id) => id !== '');
    const stay = await Promise.all(children.map(childStays));
    const others = children.filter((_, i) => stay[i]).map((id) => ({ kind: CATEGORY_KIND, id }));
    if (others.length > 0) return { object, kind: 'category', name, count: others.length, holds: 'category', heldBy: others };
    // Its products too: deleting the category would leave the SC's own in no category at all.
    const products = (await productsWhere(get, 'category_id', object.id)).filter((sku) => !takingSku(taking, sku));
    if (products.length === 0) return undefined;
    return { object, kind: 'category', name, count: products.length, holds: 'product', heldBy: productsHeld(products) };
}

/** An attribute set this engine made, kept while a product staying uses it. */
async function setHeld(get: CommerceGet, object: CreatedObject, taking: ReadonlySet<string>): Promise<KeptContainer | undefined> {
    const others = (await productsWhere(get, 'attribute_set_id', object.id)).filter((sku) => !takingSku(taking, sku));
    if (others.length === 0) return undefined;
    const set = await readOrNull<{ attribute_set_name?: string }>(get, `products/attribute-sets/${segment(object.id)}`);
    return { object, kind: 'set', name: set?.attribute_set_name ?? object.id, count: others.length, holds: 'product', heldBy: productsHeld(others) };
}

/**
 * An attribute, or an option of one, this engine made, kept while a product that stays carries a
 * value for it (`attributeHolds.ts`; C3 review, 2026-11-13).
 */
async function attributeHeld(read: (code: string, values: boolean) => Promise<Carrier[]>, object: CreatedObject, taking: ReadonlySet<string>): Promise<KeptContainer | undefined> {
    const held = await attributeHold(read, object, (sku) => !takingSku(taking, sku));
    if (!held) return undefined;
    const { skus, ...said } = held;
    const kind = object.kind === ATTRIBUTE_OPTION_KIND ? 'attribute option' : 'attribute';
    return { object, kind, name: object.key ?? object.id, ...said, ...(skus.length > 0 && { heldBy: productsHeld(skus) }) };
}

/** Companies first, then the other containers newest first; assignments are not containers. */
function decisionOrder(newestFirst: readonly CreatedObject[]): CreatedObject[] {
    const others = newestFirst.filter((o) => !isAssignmentKind(o.kind));
    return [...others.filter((o) => o.kind === COMPANY_KIND), ...others.filter((o) => o.kind !== COMPANY_KIND)];
}

/**
 * The containers to keep, in decision order, every container asked at once (live, 2026-11-09: asked
 * one at a time, Luma's 39 categories and 8 sets took 134.8 s of a 3 min 5 s removal). The answers
 * are the ones asking in order gave, since only two kinds of decision depend on another:
 *
 * - a category on the child categories decided before it: a kept child keeps it, and a child decided
 *   after it was still being taken when it was asked (`childStays`);
 * - a company, catalog or group on those decided before it: what each keeps with it changes what the
 *   next one sees (`b2bContainers.ts`), so these are still asked one after another, in order.
 *
 * A category, set or cart rule keeps nothing but itself, and only a category reads another category,
 * so those come off `taking` once all are decided (the caller); the B2B ones come off as they go.
 *
 * @param leaving - what a clearing deletes right after, by key (`leavingKeys`); also in `taking`
 * @throws the failure of the first decision in order that failed, once every decision has finished
 */
async function keptContainers(get: CommerceGet, newestFirst: readonly CreatedObject[], taking: Set<string>, leaving: ReadonlySet<string>, detaching?: Taking['detaching']): Promise<KeptContainer[]> {
    const byKey = new Map(newestFirst.map((o) => [keyOfObject(o.kind, o.id), o]));
    const removal: Taking = {
        has: (kind, id) => taking.has(keyOfObject(kind, id)),
        find: (kind, id) => (taking.has(keyOfObject(kind, id)) ? byKey.get(keyOfObject(kind, id)) : undefined),
        of: (kind) => newestFirst.filter((o) => o.kind === kind && taking.has(keyOfObject(o.kind, o.id))),
        // One this removal keeps stays on the record, so the clearing leaves it too.
        leaving: (kind, id) => leaving.has(keyOfObject(kind, id)) && taking.has(keyOfObject(kind, id)),
        ...(detaching ? { detaching } : {}),
    };
    const decisions: Array<Promise<KeptContainer | undefined>> = [];
    const carriers = carriersOnce(get);
    // Where each container other than the B2B ones is first decided; asked again, it answers the same.
    const firstAt = new Map<string, number>();
    const childStays = (at: number) => async (id: string): Promise<boolean> => {
        const child = keyOfObject(CATEGORY_KIND, id);
        // Not the pack's: it stays unless the clearing deletes it next.
        if (!byKey.has(child)) return !leaving.has(child);
        const decidedAt = firstAt.get(child);
        return decidedAt !== undefined && decidedAt < at && (await decisions[decidedAt]) !== undefined;
    };
    const decide = (object: CreatedObject, at: number): Promise<KeptContainer | undefined> => {
        if (object.kind === CATEGORY_KIND) return categoryHeld(get, object, taking, childStays(at));
        if (object.kind === 'attribute_sets') return setHeld(get, object, taking);
        if (object.kind === CART_RULE_KIND) return cartRuleHeld(get, object, taking);
        if (object.kind === ATTRIBUTE_KIND || object.kind === ATTRIBUTE_OPTION_KIND) return attributeHeld(carriers, object, taking);
        return Promise.resolve(undefined);
    };
    let inTurn: Promise<unknown> = Promise.resolve();
    decisionOrder(newestFirst).forEach((object, at) => {
        const key = keyOfObject(object.kind, object.id);
        if (isB2bContainer(object.kind)) {
            const decision = inTurn.then(async () => {
                // Kept already, with a container decided before it (a company's catalog, a catalog's group).
                if (!taking.has(key)) return undefined;
                const held = await b2bHeldByOthers(get, object, removal);
                for (const one of keptObjects(held ? [held] : [])) taking.delete(keyOfObject(one.kind, one.id));
                return held;
            });
            inTurn = decision;
            decisions.push(decision);
        } else if (firstAt.has(key)) {
            decisions.push(Promise.resolve(undefined));
        } else {
            firstAt.set(key, at);
            decisions.push(decide(object, at));
        }
    });
    const settled = await Promise.allSettled(decisions);
    const failed = settled.find((s): s is PromiseRejectedResult => s.status === 'rejected');
    if (failed) throw failed.reason;
    return settled.flatMap((s) => (s.status === 'fulfilled' && s.value ? [s.value] : []));
}

/**
 * Which of these objects to take out and which containers to keep, read-only and up front. An
 * object kept with a container (`KeptContainer.with`) is decided with it; an assignment stays while
 * the catalog or the member it links stays and neither goes. Every object not taken stays on the
 * record.
 *
 * @param newestFirst - what a removal would take out, newest first, so a child is decided
 *   before the container it sits in; a kept child keeps its container too
 * @param options.detaching - what the uninstall would take out of a shared catalog first (DI-25,
 *   `catalogDetach.ts`): counted as gone from that catalog, to learn whether it would then go. Reads only
 * @param options.alsoLeaving - what a clearing deletes right after this removal (Clear Demo Data and
 *   Clear Commerce Instance; step-06 C3 re-review, DI-24): products, customers, companies, shared
 *   catalogs, customer groups, categories and cart rules. What holds only those and what this removal
 *   takes counts as going, as Clear's check counts it. A plain uninstall passes nothing.
 * @returns `take` in the order given, so writes still run newest first
 */
export async function decideRemovals(get: CommerceGet, newestFirst: readonly CreatedObject[], options: { alsoLeaving?: AlsoLeaving; detaching?: Taking['detaching'] } = {}): Promise<{ take: CreatedObject[]; kept: KeptContainer[] }> {
    const listed = new Set(newestFirst.map((o) => keyOfObject(o.kind, o.id)));
    const leaving = leavingKeys(options.alsoLeaving);
    // Still to be taken: shrinks as decisions keep things. What leaves with the clearing counts as taken.
    const taking = new Set([...listed, ...leaving]);
    const kept = await keptContainers(fewReadsAtOnce(get, REQUESTS_AT_ONCE), newestFirst, taking, leaving, options.detaching);
    for (const one of keptObjects(kept)) taking.delete(keyOfObject(one.kind, one.id));
    const goes = (kind: string, id: string) => listed.has(keyOfObject(kind, id)) && taking.has(keyOfObject(kind, id));
    const stays = (kind: string, id: string) => listed.has(keyOfObject(kind, id)) && !taking.has(keyOfObject(kind, id));
    // An attribute kept keeps its place in each set that stays: taking it out of a set blanks its values there.
    const heldAttributes = new Set(kept.filter((k) => k.kind === 'attribute').map((k) => k.object.id));
    const placeStays = (o: CreatedObject): boolean => {
        const [setId, code] = o.id.split('/');
        return heldAttributes.has(code ?? '') && !taking.has(keyOfObject('attribute_sets', setId));
    };
    for (const placed of newestFirst.filter((o) => o.kind === ASSIGNMENT_KIND && placeStays(o))) taking.delete(keyOfObject(placed.kind, placed.id));
    for (const pair of newestFirst.filter((o) => isAssignmentKind(o.kind))) {
        const { catalogId, ref } = splitPair(pair.id);
        const ends = [[CATALOG_KIND, catalogId] as const, ...MEMBER_KINDS[pair.kind as AssignmentKind].map((kind) => [kind, ref] as const)];
        // DI-39: either one going ends the link. Left on the record, the next uninstall read it as the SC's change.
        if (!ends.some((end) => goes(...end)) && ends.some((end) => stays(...end))) taking.delete(keyOfObject(pair.kind, pair.id));
    }
    return { take: newestFirst.filter((o) => taking.has(keyOfObject(o.kind, o.id))), kept };
}

/** "1 product", "2 products", "2 categories". */
function plural(count: number, word: KeptContainer['holds']): PlainText {
    if (count === 1) return plainLine`1 ${plain(word)}`;
    return word === 'category' ? plainLine`${count} categories` : plainLine`${count} ${plain(word)}s`;
}

/** Why one container was kept: its own words, or one count of one thing. */
const reasonOf = (kept: KeptContainer): PlainText =>
    kept.reason ?? plainLine`it holds ${plural(kept.count, kept.holds)} you added`;

/** "the shared catalog Gold and its customer group Gold"; "the company Acme, its admin …, …". */
const namedAs = (kept: KeptContainer): PlainText =>
    plainAnd([
        plainLine`the ${plain(kept.kind)} ${plainName(kept.name)}`,
        ...(kept.with ?? []).map((p) => plainLine`${p.as ?? plainLine`its ${plain(p.kind)}`} ${plainName(p.name)}`),
    ]);

/** The one line a removal says about the containers it kept, or nothing when it kept none. */
export function containersLine(kept: readonly KeptContainer[]): PlainText | undefined {
    if (kept.length === 0) return undefined;
    if (kept.length === 1) {
        const [one] = kept;
        return plainLine`Kept ${namedAs(one)}: ${reasonOf(one)}.`;
    }
    return plainLine`Kept ${kept.length} items that hold what you added: ${plainAnd(kept.map(namedAs))}.`;
}
