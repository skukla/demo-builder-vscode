/**
 * An uninstall never deletes what the pack did not make without the SC's yes (DI-25, owner 2026-11-30, the
 * detach design). What only sits in a shared catalog does not keep it, so it is not asked about either.
 * Commerce cannot prove what the SC created: a product or category merely linked to one of the
 * pack's shared catalogs may be what the store had before the pack. So before the removal decides,
 * those are taken out of the catalog through its own unassign route (the one the removal already
 * sends for the pack's own assignments), and the catalog, emptied, goes with the pack while they stay
 * in the store. What was taken out is said in plain words.
 *
 * **Only a catalog that would then go is touched** (review F1, 2026-11-30). `planDetach` asks the
 * removal's own decision (`decideRemovals`, reading only) with those members counted as gone from
 * their catalog; a catalog it would keep anyway (a company the store had assigned to it, its customer
 * group staying, kept with the pack's company) is left exactly as it was. The unassign is all or
 * nothing: when a batch fails, what was taken out is put back, the failing batch included (an error with
 * no answer may come after Commerce applied it), and only what could not be put back is said, plainly.
 *
 * Only products and categories. A company assigned to the catalog is not unassigned: Commerce then
 * moves it, and every customer in it, to General (live, 2026-10-30), so the catalog is kept as before.
 * The pack's companies, customer groups and categories are kept too while they hold anything the pack did
 * not make. Deleting what holds them is the SC's answer to a question (DI-40, `removalHolders.ts`).
 *
 * A record with no catalog the pack made reads nothing. A read that fails plans nothing for that
 * catalog, which the removal then keeps, as before.
 *
 * @module features/data-installer/services/demoBuilderEngine/catalogDetach
 */

import type { AlsoLeaving } from '../importRequest';
import { type Taking, catalogBeyond, catalogNameNow } from './b2bContainers';
import { CATALOG_CATEGORIES_KIND, CATALOG_KIND, CATALOG_PRODUCTS_KIND, type AssignmentKind } from './b2bKeys';
import { readHeld } from './b2bReads';
import { CATEGORY_KIND } from './categoriesKind';
import type { CreatedObject } from './installRecord';
import { PRODUCT_KIND, PRODUCT_KINDS } from './productKinds';
import { type RemovalAccess, decideRemovals, keyOfObject, leavingKeys } from './removers';
import { assignPairs, removeAssignmentPairs, splitPair } from './sharedCatalogKinds';
import { type PlainText, plain, plainJoin, plainLine, plainName } from '@/core/utils/plainText';

/** The members taken out, by catalog member kind, with the assignment each goes through. */
const MEMBERS: ReadonlyArray<{ member: string; pair: AssignmentKind; list: 'products' | 'categories' }> = [
    { member: PRODUCT_KIND, pair: CATALOG_PRODUCTS_KIND, list: 'products' },
    { member: CATEGORY_KIND, pair: CATALOG_CATEGORIES_KIND, list: 'categories' },
];

/** Members per unassign call: one call carries a list, kept short enough to answer well inside the write timeout. */
const PER_CALL = 100;

/** What to take out of one catalog the removal would then delete. */
export interface DetachPlan {
    catalog: CreatedObject;
    products: string[];
    categories: string[];
    /** Members the record does not list: the ones that stay in the store, and are said. */
    staying: (member: string, id: string) => boolean;
}

/** What was taken out of one shared catalog, as the SC reads it. */
export interface DetachedFrom {
    name: string;
    products: number;
    categories: number;
    /** Part failed, and what was taken out could not all be put back: counted is what is still out. */
    halfDone?: true;
}

const memberKey = (catalogId: string, member: string, id: string): string => `${catalogId}\u0000${member}\u0000${id}`;

/** The plans as the decision's `detaching`: those members counted as gone from their catalog. */
export function detachingOf(plans: readonly DetachPlan[]): Taking['detaching'] {
    const keys = new Set(plans.flatMap((p) => MEMBERS.flatMap(({ member, list }) => p[list].map((id) => memberKey(p.catalog.id, member, id)))));
    return (catalogId, member, id) => keys.has(memberKey(catalogId, member, id));
}

/**
 * A removal of these objects as the container rules read it, before any decision: what it lists and
 * what a clearing deletes next are going (`has`), the latter also `leaving`. The keys are
 * `decideRemovals`'s own, so both see one removal.
 */
function takingOf(objects: readonly CreatedObject[], alsoLeaving?: AlsoLeaving): Taking {
    const leaving = leavingKeys(alsoLeaving);
    const taking = new Set([...objects.map((o) => keyOfObject(o.kind, o.id)), ...leaving]);
    return {
        has: (kind, id) => taking.has(keyOfObject(kind, id)),
        find: (kind, id) => objects.find((o) => o.kind === kind && o.id === id),
        of: (kind) => objects.filter((o) => o.kind === kind),
        leaving: (kind, id) => leaving.has(keyOfObject(kind, id)),
    };
}

/**
 * What the removal would take out of the pack's shared catalogs: for each catalog it would delete
 * once emptied, its products and categories beyond what it held when made. Reads only.
 *
 * Products and categories the record lists are taken out too (a product of the pack the SC put in the
 * catalog, whose link the record does not list, keeps the catalog otherwise), but are not said to
 * stay: the removal deletes them.
 *
 * @param ordered - what the removal takes, newest first, as it hands it to `decideRemovals`
 * @param alsoLeaving - what a clearing deletes next: never taken out, since the clearing deletes it
 */
export async function planDetach(
    get: RemovalAccess['get'],
    ordered: readonly CreatedObject[],
    alsoLeaving: AlsoLeaving | undefined,
    log: (line: string) => void,
): Promise<DetachPlan[]> {
    const catalogs = ordered.filter((o) => o.kind === CATALOG_KIND && !o.adopted);
    if (catalogs.length === 0) return [];
    const taking = takingOf(ordered, alsoLeaving);
    // A product the pack made may be recorded as a gift card: either kind on the record goes with it.
    const kindsOf = (member: string): readonly string[] => (member === PRODUCT_KIND ? PRODUCT_KINDS : [member]);
    const staying = (member: string, id: string): boolean => !kindsOf(member).some((kind) => taking.has(kind, id));
    const candidates: DetachPlan[] = [];
    for (const catalog of catalogs) {
        try {
            const { products, categories } = await catalogBeyond(get, catalog, taking);
            if (products.length + categories.length > 0) candidates.push({ catalog, products, categories, staying });
        } catch (error) {
            log(`[Data Installer] Could not read what shared catalog ${catalog.id} holds, so nothing is taken out of it: ${error instanceof Error ? error.message : String(error)}`);
        }
    }
    if (candidates.length === 0) return [];
    const { take } = await decideRemovals(get, ordered, { ...(alsoLeaving ? { alsoLeaving } : {}), detaching: detachingOf(candidates) });
    return candidates.filter((plan) => take.includes(plan.catalog));
}

const chunks = (ids: readonly string[]): string[][] => Array.from({ length: Math.ceil(ids.length / PER_CALL) }, (_, i) => ids.slice(i * PER_CALL, (i + 1) * PER_CALL));

/** Batches of pairs by assignment kind: taken out, or to put back. */
type Done = Array<{ pair: AssignmentKind; pairs: string[] }>;

/**
 * Put back what was taken out, newest first, batch by batch. The failing batch is put back too: an
 * error with no answer (a timeout) may come after Commerce applied it. Assigning a member a catalog
 * already holds is taken to change nothing (a question for the live cycle, DI-25 "Held").
 *
 * @param done - the batches Commerce answered
 * @param unknown - the batch that failed, applied or not
 * @returns the batches known to have gone that are still out, and whether every put-back was answered
 */
async function putBack(commerce: RemovalAccess, done: Done, unknown: Done[number], log: (line: string) => void): Promise<{ stillOut: Done; allBack: boolean }> {
    const stillOut = [...done];
    let allBack = true;
    for (const batch of [unknown, ...[...done].reverse()]) {
        try {
            await assignPairs(commerce.send, batch.pair, batch.pairs);
            const at = stillOut.indexOf(batch);
            if (at >= 0) stillOut.splice(at, 1);
        } catch (error) {
            log(`[Data Installer] Could not put back ${batch.pairs.length} taken out of a shared catalog: ${error instanceof Error ? error.message : String(error)}`);
            allBack = false;
            // Answered batches not yet put back stay out; going on could only reorder what is left.
            if (batch !== unknown) break;
        }
    }
    return { stillOut, allBack };
}

/** What is out of one catalog after its detach: every member still out, by list, and its name, read before it goes. */
export interface DetachOut {
    plan: DetachPlan;
    name: string;
    out: { products: string[]; categories: string[] };
    halfDone: boolean;
}

/** The members of these batches, by list. */
function membersOf(done: Done): DetachOut['out'] {
    const of = (pair: AssignmentKind): string[] => done.filter((d) => d.pair === pair).flatMap((d) => d.pairs.map((p) => splitPair(p).ref));
    return { products: of(CATALOG_PRODUCTS_KIND), categories: of(CATALOG_CATEGORIES_KIND) };
}

/**
 * What is out of the catalog after a put-back Commerce refused part of. The catalog itself says: the
 * batch that failed may have gone, and no answer told. Unreadable, only the batches known to have gone
 * are counted; the log has the rest.
 */
async function outNow(commerce: RemovalAccess, plan: DetachPlan, tried: Done, stillOut: Done): Promise<DetachOut['out']> {
    try {
        const held = await readHeld(commerce.get, Number(plan.catalog.id));
        const { products, categories } = membersOf(tried);
        const inIt = { products: new Set(held.products), categories: new Set(held.categories.map(String)) };
        return { products: products.filter((sku) => !inIt.products.has(sku)), categories: categories.filter((id) => !inIt.categories.has(id)) };
    } catch {
        return membersOf(stillOut);
    }
}

const sizeOf = (members: DetachOut['out']): number => members.products.length + members.categories.length;

/** Take out of one catalog all its plan names, or none: a failure puts back what went. */
async function detachOne(commerce: RemovalAccess, plan: DetachPlan, log: (line: string) => void): Promise<DetachOut | undefined> {
    const done: Done = [];
    for (const { pair, list } of MEMBERS) {
        for (const part of chunks(plan[list])) {
            const pairs = part.map((id) => `${plan.catalog.id}/${id}`);
            try {
                await removeAssignmentPairs(commerce.send, pair, pairs);
                done.push({ pair, pairs });
            } catch (error) {
                log(`[Data Installer] Taking ${part.length} ${list} out of shared catalog ${plan.catalog.id} failed, so what went is put back: ${error instanceof Error ? error.message : String(error)}`);
                const { stillOut, allBack } = await putBack(commerce, done, { pair, pairs }, log);
                if (allBack) return undefined;
                const out = await outNow(commerce, plan, [...done, { pair, pairs }], stillOut);
                if (sizeOf(out) === 0) return undefined;
                // All of it out after all (it went, only the answer did not come): nothing is half done.
                return { plan, name: await catalogNameNow(commerce.get, plan.catalog), out, halfDone: sizeOf(out) < sizeOf(plan) };
            }
        }
    }
    if (done.length === 0) return undefined;
    return { plan, name: await catalogNameNow(commerce.get, plan.catalog), out: membersOf(done), halfDone: false };
}

/**
 * Carry out the plans, before the removal decides again on the store as it then is. Never throws.
 * What to say is decided after the removal ran (`detachedSaid`), from what actually stayed.
 *
 * @returns each catalog something was taken out of, with what is still out
 */
export async function detachFromCatalogs(commerce: RemovalAccess, plans: readonly DetachPlan[], log: (line: string) => void): Promise<DetachOut[]> {
    const outs: DetachOut[] = [];
    for (const plan of plans) {
        const one = await detachOne(commerce, plan, log);
        if (!one) continue;
        outs.push(one);
        // Logged here, before the removal runs: one that stops later never gets to say it.
        log(`[Data Installer] Out of shared catalog ${one.name}, still in the store: ${one.out.products.length} products, ${one.out.categories.length} categories`);
    }
    return outs;
}

/**
 * What the line says, once the removal has run: each member taken out of a catalog that is still in
 * the store. One the pack did not make always is; one the pack made is when the removal then kept it
 * (a pack category kept for what it holds) or Commerce refused to delete it, so it is still recorded.
 *
 * @param stillRecorded - whether the record lists this object after the removal
 */
export function detachedSaid(outs: readonly DetachOut[], stillRecorded: (kind: string, id: string) => boolean): DetachedFrom[] {
    const stayed = (plan: DetachPlan, member: string, id: string): boolean =>
        plan.staying(member, id) || (member === PRODUCT_KIND ? PRODUCT_KINDS : [member]).some((kind) => stillRecorded(kind, id));
    return outs.flatMap(({ plan, name, out, halfDone }) => {
        const products = out.products.filter((id) => stayed(plan, PRODUCT_KIND, id)).length;
        const categories = out.categories.filter((id) => stayed(plan, CATEGORY_KIND, id)).length;
        if (products + categories === 0) return [];
        return [{ name, products, categories, ...(halfDone ? { halfDone: true as const } : {}) }];
    });
}

/** "1 product", "2 products"; "1 category", "2 categories". */
function countedOf(count: number, list: 'products' | 'categories'): PlainText {
    if (list === 'products') return count === 1 ? plain('1 product') : plainLine`${count} products`;
    return count === 1 ? plain('1 category') : plainLine`${count} categories`;
}

/** "1 product and 1 category", or the one that was taken out. */
function whatWent(one: DetachedFrom): PlainText {
    const parts = MEMBERS.filter(({ list }) => one[list] > 0).map(({ list }) => countedOf(one[list], list));
    const [first, second] = parts;
    if (first === undefined) return plain('nothing');
    return second === undefined ? first : plainLine`${first} and ${second}`;
}

/**
 * One catalog's line: "Took 1 product out of the shared catalog Gold; it stays in the store." A
 * clearing leaves out that it stays: another pack's removal, or a further one of this pack, may
 * delete it later in the same clearing.
 */
function lineOf(one: DetachedFrom, clearing: boolean): PlainText {
    const name = plainName(one.name);
    const single = one.products + one.categories === 1;
    if (one.halfDone) {
        // Whether the catalog then goes is the removal's to say (its kept line), not this line's.
        const staying = single ? plain('it stays in the store but is') : plain('they stay in the store but are');
        const out = single ? plain('it is') : plain('they are');
        const them = clearing ? out : staying;
        return plainLine`Took ${whatWent(one)} out of the shared catalog ${name}, then the rest failed and could not all be put back; ${them} no longer in that catalog.`;
    }
    if (clearing) return plainLine`Took ${whatWent(one)} out of the shared catalog ${name}.`;
    const stays = single ? plain('it stays') : plain('they stay');
    return plainLine`Took ${whatWent(one)} out of the shared catalog ${name}; ${stays} in the store.`;
}

/**
 * What the removal took out of the pack's shared catalogs, a sentence each; nothing when it took out none.
 *
 * @param clearing - the removal is part of a clearing, which may yet delete what was taken out
 */
export function detachedLine(detached: readonly DetachedFrom[], clearing = false): PlainText | undefined {
    return detached.length === 0 ? undefined : plainJoin(detached.map((one) => lineOf(one, clearing)));
}
