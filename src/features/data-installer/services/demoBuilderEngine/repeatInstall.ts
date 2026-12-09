/**
 * Installing a pack again (step 05, owner 2026-10-27): the pack changes and the store follows,
 * but only for what this engine made, and never over an SC's own edit.
 *
 * For every object the install record lists, of a kind the request installs, three hashes go to
 * the one rule (`decideOwnedChange`, `core/utils/ownedChange`): the store's copy as it was
 * written (`fingerprint`), the store's copy now, and what the pack wants. "What the pack wants"
 * is the store's copy now when the pack's row is the one installed (`wrote`), so an unchanged
 * row asks for nothing; a pack row and a store answer never match field for field, so comparing
 * them directly would update every object on every install.
 *
 * | The rule answers | What happens |
 * |---|---|
 * | `update` | the object is brought up to the pack's row |
 * | `remove` | the pack no longer has it: taken out, after every kind is installed, newest first |
 * | `leave-edited` | the SC changed it: kept, and counted in the one line |
 * | `create` | the SC deleted it: kept deleted, counted, and left on the record so it stays so |
 * | `unchanged`, `gone` | nothing; a `gone` object leaves the record |
 * | `leave-not-ours` | recorded before hashes were kept: left alone this once, hashed from now on |
 *
 * A container that would take the SC's own things with it is kept too: a category with a
 * category in it, an attribute set with products in it, or a cart rule with coupons in it, that this engine did not make
 * (`decideRemovals` in `removers.ts`, which a whole-pack removal and the preview use as well). Unlike an
 * uninstall, it takes nothing out of a shared catalog first (`catalogDetach.ts`): one holding the SC's things stays.
 * A company's admin is the pack's own, and stays while its company does (`companyAdmins.ts`).
 *
 * @module features/data-installer/services/demoBuilderEngine/repeatInstall
 */

import { dataTypeWords } from '../../ui/dataTypeLabel';
import { leaveAdopted } from './adoptedObjects';
import { rowTakesOptions } from './attributeInputs';
import { ATTRIBUTE_KIND, ATTRIBUTE_OPTION_KIND, addMissingOptions, parseAttributeRows } from './attributesKind';
import { CUSTOMER_KIND } from './b2bKeys';
import { updateCartRule } from './cartRulesKind';
import { storeCopyFingerprint } from './categoryUrlPaths';
import { updateCompany } from './companiesKind';
import { comparedObjects, namedAsAdmin, withCompanyAdmins } from './companyAdmins';
import { updateCoupon } from './couponsKind';
import { updateCustomer, updateCustomerGroup } from './customerKinds';
import { fingerprintRow, isFingerprintOf } from './fingerprint';
import type { CreatedObject } from './installRecord';
import { type KindContext, ownedId, ownedKey, segment } from './kindContext';
import { keyOf } from './packForm';
import { type ExportRow, PRODUCT_EXPORT_KIND, updateProductRows } from './productExportKind';
import { PRODUCT_KINDS } from './productKinds';
import { productLookups } from './productLookups';
import { parseProductRows, toCommerceProduct } from './productsKind';
import { inLanes } from './readLanes';
import { tryRow } from './refusedRows';
import { type RefusedRemoval, takeBackAll } from './removalRuns';
import { type KeptContainer, decideRemovals } from './removers';
import { counted } from './rowCount';
import { READABLE_KINDS, packKindIn, packRowsOf, packedFingerprint, readCopies, rowsByKey } from './storeCopies';
import { type OwnedChange, decideOwnedChange } from '@/core/utils/ownedChange';
import { PlainError, plain, plainAnd, plainJoin, plainLine, plainName, type PlainText } from '@/core/utils/plainText';

/** What becomes of one recorded object. `create` from the rule means the SC deleted it. */
export interface PlannedObject {
    object: CreatedObject;
    outcome: OwnedChange;
    /** The pack's row for it, when the pack still has one. */
    row?: unknown;
    /**
     * The object hashed afresh from the store's copy, under the pack's name for it, when that copy moved
     * since the record and is now the pack's row (`refreshedOf`): what the record should say once a move
     * onto this version has shown the store already matches it (walk F223).
     */
    refreshed?: CreatedObject;
}

/** One recorded kind's objects, and the pack's rows of that kind no object was made for yet. */
export interface KindPlan {
    kind: string;
    /** The pack kind its rows came from: a product's is `products`, or `product_export` (`packKindIn`). */
    packKind: string;
    objects: PlannedObject[];
    added: string[];
}

/** Something kept because the SC had changed it, by kind and the pack's name for it. */
export interface KeptThing {
    kind: string;
    key: string;
    /** The SC deleted it in the Admin, so it stays deleted: counted on its own line (`keptLine`). */
    deleted?: true;
}

type Items = Record<string, unknown>;
type Row = Record<string, unknown>;

/**
 * What the pack wants of a recorded object, as the rule takes it (see the module comment). Options are
 * the one change an install brings to an attribute, so one that takes none is wanted as it is: a record
 * made before DI-32 hashed a yes/no attribute's "string" option, which no pack row matches now.
 */
function wantedOf(kind: string, object: CreatedObject, row: unknown, copy: unknown, current: string | undefined): string | undefined {
    if (row === undefined) return undefined;
    if (kind === ATTRIBUTE_KIND && current !== undefined && !(rowTakesOptions(row) && rowTakesOptions(copy))) return current;
    const packed = packedFingerprint(kind, row);
    const asInstalled = packed === object.wrote || (PRODUCT_KINDS.includes(kind) && isFingerprintOf(object.wrote, row));
    return asInstalled && current !== undefined ? current : packed;
}

/**
 * The record's object under the pack's name for it. Two kinds were recorded by a store id until
 * 2026-11-06, an attribute in a set ("155/size", where the pack says "Top/size") and a stock's source
 * link ("7/east", for "Bodea Stock/east"), so a reinstall found no row and took every one out. A record
 * whose name the pack does not use is matched by the store's copy's: taking out cannot be undone.
 */
function packKeyOf(kind: string, object: CreatedObject, copy: unknown, rows: ReadonlyMap<string, unknown>): CreatedObject {
    if (object.key === undefined || rows.has(object.key) || copy === undefined) return object;
    const named = keyOf(kind, copy);
    return named !== undefined && rows.has(named) ? { ...object, key: named } : object;
}

/**
 * The object as the record should hold it once the store is known to match this pack: the pack's name,
 * the store copy's hash and the row's, every other field kept. Only for a copy that moved since the
 * record (one that did not needs nothing) and IS the row now (hashed whole, or as the record keeps a
 * row, without a customer's password); an object the SC edited away from the row keeps its hashes, as
 * it is a change.
 */
function refreshedOf(kind: string, object: CreatedObject, current: string | undefined, row: unknown): CreatedObject | undefined {
    if (object.key === undefined || current === undefined || row === undefined || current === object.fingerprint) return undefined;
    const wrote = packedFingerprint(kind, row);
    if (current !== wrote && current !== fingerprintRow(row)) return undefined;
    return { ...object, fingerprint: current, wrote };
}

async function planKind(ctx: KindContext, kind: string, recorded: CreatedObject[], items: Items): Promise<Omit<KindPlan, 'packKind'>> {
    const copies = await readCopies(ctx, productLookups(ctx), kind, recorded);
    const rows = packRowsOf(kind, items);
    // A customer the pack names only as a company's admin: made with its company, so never a row to add.
    const own = kind === CUSTOMER_KIND ? rowsByKey(kind, items[kind]) : rows;
    const objects = recorded.map((object) => packKeyOf(kind, object, copies.get(object.id), rows));
    const planned = objects.map((object): PlannedObject => {
        const row = object.key === undefined ? undefined : rows.get(object.key);
        const copy = copies.get(object.id);
        const current = copy === undefined ? undefined : storeCopyFingerprint(kind, object.fingerprint, copy);
        const asAdmin = row !== undefined && !own.has(object.key ?? '') && namedAsAdmin(row, copy);
        const refreshed = refreshedOf(kind, object, current, row);
        const fresh = refreshed ? { refreshed } : {};
        if (object.key === undefined || object.fingerprint === undefined) return { object, outcome: 'leave-not-ours', row, ...fresh };
        const outcome = decideOwnedChange({ recorded: object.fingerprint, current, wanted: asAdmin ? current : wantedOf(kind, object, row, copy, current) });
        return { object, outcome, row, ...fresh };
    });
    const known = new Set(objects.map((o) => o.key).filter((k): k is string => k !== undefined));
    return { kind, objects: planned, added: [...own.keys()].filter((key) => !known.has(key)) };
}

/**
 * What installing the pack again would do to everything this engine made, kind by kind, for the
 * kinds the request installs. Reads only.
 */
export async function planRepeat(ctx: KindContext, items: Items, created: readonly CreatedObject[]): Promise<KindPlan[]> {
    // Products beside the rest (walk F160): they were most of a minute, read after everything else.
    const kinds = READABLE_KINDS.filter((kind) => packKindIn(kind, items) in items);
    const plans = await inLanes(kinds, async (kind): Promise<KindPlan> => {
        const packKind = packKindIn(kind, items);
        return { ...(await planKind(ctx, kind, comparedObjects(kind, items, created), items)), packKind };
    });
    return withCompanyAdmins([...plans.values()], created);
}

const objectSlot = (object: CreatedObject): string => JSON.stringify([object.kind, object.id]);

/**
 * The record's objects with each one the plans hashed afresh (`PlannedObject.refreshed`) in its place,
 * in the record's order; an object of a kind not planned stays as it is. What a move onto the planned
 * version records when that version changed nothing in the store (walk F223).
 */
export function rebasedRecord(created: readonly CreatedObject[], plans: readonly KindPlan[]): CreatedObject[] {
    const fresh = new Map<string, CreatedObject>();
    for (const { object, refreshed } of plans.flatMap((plan) => plan.objects)) if (refreshed) fresh.set(objectSlot(object), refreshed);
    return created.map((object) => fresh.get(objectSlot(object)) ?? object);
}

/** The ids a kind's install should use for the pack's rows, and the ones the SC deleted. */
export function ownedFrom(plans: readonly KindPlan[]): Map<string, string | null> {
    const owned = new Map<string, string | null>();
    for (const { kind, objects } of plans) {
        for (const { object, outcome } of objects) {
            if (object.key !== undefined) owned.set(ownedKey(kind, object.key), outcome === 'create' ? null : object.id);
        }
    }
    return owned;
}

/** Brings one object up to its row; answers false when Commerce took only part of it. */
type Updater = (ctx: KindContext, object: CreatedObject, row: unknown) => Promise<void | boolean>;

/** A product brought up to its row with `PUT products/{sku}`; a gift card too (step 11). */
const updateProduct: Updater = async (ctx, object, row) => {
    if (ctx.session.websiteId === undefined) throw new PlainError(plain('The install target names no website, so the datapack\'s products have nowhere to be sold.'));
    const [product] = parseProductRows([row]);
    const { stock_item: _stock, ...ext } = (product.extension_attributes ?? {}) as Row;
    // Quantities are the source items' business; a stock block would reset them.
    const body = await toCommerceProduct(productLookups(ctx), { ...product, extension_attributes: ext }, ctx.session.websiteId);
    await ctx.send('PUT', `products/${encodeURIComponent(object.id)}`, body);
};

const UPDATERS: Record<string, Updater> = {
    products: updateProduct,
    giftcards: updateProduct,
    categories: async (ctx, object, row) => {
        // Its place in the tree stays as it is: a moved category would be another row.
        const { id: _id, parent_id: _parent, path: _path, ...fields } = (row as { category: Row }).category;
        await ctx.send('PUT', `categories/${segment(object.id)}`, { category: { ...fields, id: Number(object.id) } });
    },
    sources: async (ctx, object, row) => {
        await ctx.send('PUT', `inventory/sources/${segment(object.id)}`, { source: (row as { source: Row }).source });
    },
    product_attributes: async (ctx, object, row) => {
        const [attribute] = parseAttributeRows([row]);
        return addMissingOptions(ctx, object.id, attribute.attribute.options ?? [], attribute.attribute.frontend_input);
    },
    // Step 08: a group whole; a customer and a company over the store's own copy.
    customer_groups: (ctx, object, row) => updateCustomerGroup(ctx, object.id, row),
    customers: (ctx, object, row) => updateCustomer(ctx, object.id, row),
    b2b_companies: (ctx, object, row) => updateCompany(ctx, object.id, row),
    // Step 11: a rule and a coupon whole, on the install target's website.
    cart_rules: (ctx, object, row) => updateCartRule(ctx, object.id, row),
    coupons: (ctx, object, row) => updateCoupon(ctx, object.id, row),
};

/**
 * Bring what this engine made of one pack kind up to the pack, before that kind's install adds
 * what is new. Each updated object's store hash is cleared, to be read again once the install
 * ends (`recordFingerprints`), and its pack hash moves to the row it now matches.
 */
export async function applyUpdates(ctx: KindContext, plans: readonly KindPlan[], packKind: string): Promise<void> {
    if (packKind === PRODUCT_EXPORT_KIND) return updateByImport(ctx, plans.filter((p) => p.packKind === packKind));
    for (const plan of plans.filter((p) => p.packKind === packKind)) {
        const update = UPDATERS[plan.kind];
        for (const { object, outcome, row } of plan.objects) {
            if (outcome !== 'update') continue;
            // Counted in the kind's rows (`rowsToCount`) whatever the update did; the install leaves it be.
            if (update) await counted(ctx, plan.kind, object.key ?? [], () => updateOne(ctx, plan.kind, update, object, row));
            else ctx.count?.settled(plan.kind, object.key);
        }
    }
}

/**
 * An object Commerce took only part of the row for: the record keeps the row it was made from, so the
 * next install sends the rest, and the store's copy as it is now, so that part is not read as an edit.
 */
async function keepTrying(ctx: KindContext, kind: string, object: CreatedObject): Promise<void> {
    const copy = (await readCopies(ctx, productLookups(ctx), kind, [object])).get(object.id);
    if (copy !== undefined) await ctx.recorder.update({ kind: object.kind, id: object.id, fingerprint: fingerprintRow(copy) });
}

/** Bring one object up to its row, and record that it was. */
async function updateOne(ctx: KindContext, kind: string, update: Updater, object: CreatedObject, row: unknown): Promise<void> {
    // Step 14 item 3: an update Commerce refuses is skipped, named, and tried again next install.
    const done = await tryRow(ctx, { kind: object.kind, key: object.key ?? object.id }, async () => (await update(ctx, object, row)) !== false);
    if (done === undefined) return;
    if (!done) return keepTrying(ctx, kind, object);
    await ctx.recorder.update({ kind: object.kind, id: object.id, fingerprint: undefined, wrote: packedFingerprint(kind, row) });
    ctx.log(`brought ${object.kind} ${object.key ?? object.id} up to the pack`);
}

/** Pack kinds that say their own count (`bulkProducts.ts`, `sourceItemsKind.ts`), so none is started for them here. */
const OWN_COUNT: ReadonlySet<string> = new Set([...PRODUCT_KINDS, PRODUCT_EXPORT_KIND, 'source_items']);

/**
 * The pack's rows of one kind this install will handle, by the pack's name for each, for the kind's
 * count (`rowCount.ts`): a row nothing was made for yet, and one the plan brings up to the pack. A row
 * this engine made, unchanged or kept as the SC left it, is not handled, so installing again with
 * nothing to write counts nothing. An attribute the store had counts until an install has added one of
 * the pack's options to it; one whose options the store already had all of counts on every install, as
 * nothing records it. None for a kind that keeps no record by key: one that writes rows
 * counts its own (`customersExportKind.ts`, `storeConfigKind.ts`).
 */
export function rowsToCount(ctx: KindContext, plans: readonly KindPlan[], packKind: string, records: unknown): string[] {
    if (OWN_COUNT.has(packKind)) return [];
    const updating = new Set(plans.filter((p) => p.kind === packKind).flatMap((p) => p.objects.filter((o) => o.outcome === 'update').map((o) => o.object.key)));
    const recorded = new Set(ctx.recorder.created.map((o) => ownedKey(o.kind, o.key ?? o.id)));
    const made = (kind: string, key: string): boolean => ownedId(ctx.session, kind, key) !== undefined || recorded.has(ownedKey(kind, key));
    const rows = rowsByKey(packKind, records);
    // The store's own attribute: an earlier install that added an option to it handled it (the store
    // may have had the rest, which nothing records).
    const optionsMade = (key: string): boolean =>
        packKind === 'product_attributes' && [...rowsByKey('attribute_options', [rows.get(key)]).keys()].some((option) => made('attribute_options', option));
    return [...rows.keys()].filter((key) => updating.has(key) || !(made(packKind, key) || optionsMade(key)));
}

/**
 * A `product_export` pack's updates: every product to bring up to the pack in one set of import calls
 * (`updateProductRows`), not one `PUT` each, then each recorded as a product updated is.
 */
async function updateByImport(ctx: KindContext, plans: readonly KindPlan[]): Promise<void> {
    const todo = plans.flatMap((plan) => plan.objects.filter((o) => o.outcome === 'update' && o.row !== undefined).map((o) => ({ plan, ...o })));
    if (todo.length === 0) return;
    const rows = todo.map((t) => (t.row as { product: ExportRow }).product);
    const updated = new Set(await updateProductRows(ctx, rows));
    const done = todo.filter((t) => updated.has((t.row as { product: ExportRow }).product.sku));
    await ctx.recorder.update(...done.map((t) => ({ kind: t.object.kind, id: t.object.id, fingerprint: undefined, wrote: packedFingerprint(t.plan.kind, t.row) })));
    for (const t of done) ctx.log(`brought ${t.object.kind} ${t.object.key ?? t.object.id} up to the pack`);
}

/** Install order, so removal can run it backwards. */
const ORDER = [
    'attribute_sets', 'product_attributes', 'attribute_options', 'attribute_assign_to_set', 'categories', 'customer_groups',
    'stocks', 'sources', 'stock_source_links', 'products', 'giftcards', 'customers', 'cart_rules', 'coupons', 'b2b_shared_catalogs', 'b2b_companies',
    'b2b_shared_catalog_company_assignments', 'b2b_shared_catalog_categories', 'b2b_shared_catalog_products',
];

/**
 * What installing again would take out, newest kind first and newest first within a kind, so a
 * product goes before the set and the category it sat in, and a child category before its parent.
 */
export function removalsOf(plans: readonly KindPlan[]): CreatedObject[] {
    const ordered = [...plans].sort((a, b) => ORDER.indexOf(b.kind) - ORDER.indexOf(a.kind));
    return ordered.flatMap((plan) => [...plan.objects].reverse().filter((o) => o.outcome === 'remove').map((o) => o.object));
}

/** What taking out what the pack no longer has did. */
export interface Removals {
    /** Containers kept because they hold what this engine did not make. */
    containers: KeptContainer[];
    /** What was taken out. */
    tookOut: CreatedObject[];
    /** What Commerce would not take out: still in the store and on the record (`takeBackAll`). */
    refused: RefusedRemoval[];
}

/**
 * Take out what the pack no longer has, keeping a container that holds what this engine did not make
 * (`decideRemovals`), and drop from the record what is gone from both.
 */
export async function applyRemovals(ctx: KindContext, plans: readonly KindPlan[]): Promise<Removals> {
    for (const { object } of plans.flatMap((p) => p.objects).filter((o) => o.outcome === 'gone')) await ctx.recorder.drop(object);
    // What the store had before stays there, off the record (walk F187).
    const { take, kept } = await decideRemovals(ctx.get, await leaveAdopted(ctx.recorder, removalsOf(plans)));
    const tookOut: CreatedObject[] = [];
    const said = (objects: readonly CreatedObject[]): void => {
        tookOut.push(...objects);
        for (const o of objects) ctx.log(`took out ${o.kind} ${o.key ?? o.id}: the pack no longer has it`);
    };
    // As a removal takes things back, with as few calls as Commerce allows (`removalRuns.ts`).
    const refused = await takeBackAll(ctx, ctx.recorder, take, said);
    // An option just taken out changed its attribute: one still waiting for another is read again.
    const changed = new Set(tookOut.filter((o) => o.kind === ATTRIBUTE_OPTION_KIND).map((o) => o.id.split('/')[0]));
    for (const { object, outcome } of plans.filter((p) => p.kind === ATTRIBUTE_KIND).flatMap((p) => p.objects)) {
        const waiting = outcome === 'update' && ctx.session.skipped?.some((row) => row.kind === ATTRIBUTE_OPTION_KIND && row.key.startsWith(`${object.id}/`));
        if (waiting && changed.has(object.id)) await keepTrying(ctx, ATTRIBUTE_KIND, object);
    }
    return { containers: kept, tookOut, refused };
}

/**
 * The one line a repeat install says about what it took out, by kind, or nothing. Said because a
 * removal is the one change an install makes that the SC may not expect (2026-11-06: 40 attributes
 * left their sets with nothing in the outcome to say so).
 */
export function tookOutLine(tookOut: readonly CreatedObject[]): PlainText | undefined {
    if (tookOut.length === 0) return undefined;
    const counts = new Map<string, number>();
    for (const o of tookOut) counts.set(o.kind, (counts.get(o.kind) ?? 0) + 1);
    const kinds = [...counts].map(([kind, n]) => plainLine`${plainName(dataTypeWords(kind))} (${n})`);
    return plainLine`Took out ${items(tookOut.length)} the datapack no longer has: ${plainAnd(kinds)}.`;
}

/** What the plan keeps because the SC changed or deleted it. */
export function keptOf(plans: readonly KindPlan[]): KeptThing[] {
    return plans.flatMap(({ kind, objects }) =>
        objects
            .filter((o) => o.outcome === 'leave-edited' || o.outcome === 'create')
            .map((o) => ({ kind, key: o.object.key ?? o.object.id, ...(o.outcome === 'create' ? { deleted: true as const } : {}) })),
    );
}

function items(n: number): PlainText {
    return n === 1 ? plain('1 item') : plainLine`${n} items`;
}

/**
 * What a repeat install says about what it kept, or nothing when it kept nothing: what the SC changed,
 * then what they deleted, each line only when it applies (owner, 2026-11-14): "Kept 3 items changed in
 * the Admin. Left out 1 item deleted in the Admin."
 */
export function keptLine(kept: readonly KeptThing[]): PlainText | undefined {
    const deleted = kept.filter((thing) => thing.deleted).length;
    const changed = kept.length - deleted;
    const lines = [
        ...(changed > 0 ? [plainLine`Kept ${items(changed)} changed in the Admin.`] : []),
        ...(deleted > 0 ? [plainLine`Left out ${items(deleted)} deleted in the Admin.`] : []),
    ];
    return lines.length > 0 ? plainJoin(lines) : undefined;
}
