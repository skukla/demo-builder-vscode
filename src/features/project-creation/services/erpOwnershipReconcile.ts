/**
 * Apply ownership across every ERP an integration serves (AB-70): the one pass that runs
 * after anything changes who owns what — an ERP added, one removed, a rule changed in
 * Settings, a Load demo data — so the SC never resets by hand to make the ERPs match the
 * rules.
 *
 * Per ERP, in order: its rule is checked against the store as it stands (a per-website rule
 * naming a website Commerce no longer has is said by name); it is filled with every product
 * it now owns (the fill adds and updates, never removes); the products it holds but no longer
 * owns are marked discontinued there (a real ERP discontinues, it does not delete). When a
 * removal leaves one ERP, its rule goes back to everything first, so a single-ERP project
 * looks as it did before the second ERP was added. What the SC still has to do is said in
 * words: an ERP that owns nothing, how many products belong to no ERP, and how many two
 * rules both claim (the integration refuses their orders until one rule changes).
 *
 * Who owns what is decided across every ERP's rule, by the integration's precedence
 * (`ownersAcross`, AB-72): a product rule first, then the ERP on everything for what nobody
 * claimed, then website rules. An ERP's rule alone says what it matches, not what it owns.
 *
 * Why: on 2026-10-09 adding a second ERP by attribute gave it zero products, and the first
 * ERP was told its products would "change at its next load", which a load cannot do.
 *
 * @module features/project-creation/services/erpOwnershipReconcile
 */

import { fillEveryErp, type ErpFillForProjectDeps, type ErpFillOutcomes } from './erpFillForProject';
import { readErpOwnershipOptionsForProject, saveErpOwnership } from './erpOwnershipSync';
import { failureSentence } from '@/core/utils/failureSentence';
import { plain, plainAnd, plainLine, plainName, type PlainText } from '@/core/utils/plainText';
import { ErpIntegrationClient } from '@/features/app-builder/services/erpIntegrationClient';
import { erpListIdOf } from '@/features/app-builder/services/erpList';
import { describeOwns, overlapsIn, ownersAcross } from '@/features/app-builder/services/erpOwnership';
import { DISCONTINUED, SELLABLE, listErpProducts, setErpProductStatus } from '@/features/app-builder/services/erpProducts';
import { getAppBuilderComponentCatalog } from '@/features/components/services/appBuilderComponentCatalogLoader';
import { systemsUsedBy } from '@/features/components/services/appBuilderComponentLinks';
import type { Project } from '@/types/base';
import type { ErpOwnershipOptions, ErpOwnsEntry, ErpOwnsRule } from '@/types/erpOwnership';
import { toError } from '@/types/typeGuards';

/** What changed before the pass runs; a removal is the one moment a rule is widened. */
export type OwnershipMoment = 'add' | 'remove' | 'settings' | 'load' | 'assign';

/** One ERP as the pass saw it: its rule, what it owns now, what was marked, what to say. */
export interface OwnershipErpReport {
    /** The ERP's component id (`demo-erp-2`). */
    erp: string;
    /** Its id in the integration's list, the value `erp_owner` takes. */
    listId: string;
    name: string;
    owns: ErpOwnsRule;
    /** How many Commerce products its rule owns now. */
    ownsNow: number;
    /** Products it held but no longer owns, marked discontinued there. */
    discontinued: number;
    /** Products it owns again that the pass had discontinued, sellable again. */
    restored: number;
    /** What did not go right for this ERP, in words; the pass stands. */
    note?: PlainText;
}

export type ApplyOwnershipOutcome =
    | {
          status: 'applied';
          erps: OwnershipErpReport[];
          fills: ErpFillOutcomes;
          /** Commerce products no ERP's rule owns. */
          unowned: number;
          /** What the SC still has to do, and what the pass changed on its own. */
          notes: PlainText[];
          /** The raw words behind any note, for an agent and the log; never shown. */
          reasons?: string[];
      }
    /** `detail` in an SC's words; `reason` the raw words behind it, for an agent and the log. */
    | { status: 'failed'; detail: PlainText; reason?: string };

/** An ERP the integration serves, with its component id beside its list id. */
interface ErpRow {
    erp: string;
    listId: string;
    name: string;
    owns: ErpOwnsRule;
}

const EVERYTHING: ErpOwnsRule = { mode: 'all' };

/** The ERPs with their rules, the component id found for each list id. */
function rowsOf(project: Project, integrationId: string, options: ErpOwnershipOptions): ErpRow[] {
    const catalog = getAppBuilderComponentCatalog();
    const byListId = new Map(
        systemsUsedBy(project, integrationId, catalog).flatMap((componentId) => {
            const listId = erpListIdOf(project, componentId, catalog);
            return listId ? [[listId, componentId] as const] : [];
        }),
    );
    return options.erps.flatMap((entry) => {
        const erp = byListId.get(entry.erp);
        return erp ? [{ erp, listId: entry.erp, name: entry.name, owns: entry.owns }] : [];
    });
}

/** The ERPs (component ids) that own any of the moved products now. */
function gainersOf(rows: readonly ErpRow[], owners: ReadonlyMap<string, readonly string[]>, moved: readonly string[]): string[] {
    return rows
        .filter((row) => moved.some((sku) => (owners.get(sku) ?? []).includes(row.listId)))
        .map((row) => row.erp);
}

/** A per-website rule's websites Commerce no longer has, said by name; nothing for the rest. */
function deadWebsitesNote(row: ErpRow, websites: ReadonlyArray<{ code: string }>): PlainText | undefined {
    if (row.owns.mode !== 'websites') return undefined;
    const known = new Set(websites.map((site) => site.code));
    const dead = (row.owns.websites ?? []).filter((code) => !known.has(code));
    if (dead.length === 0) return undefined;
    const all = dead.length === (row.owns.websites ?? []).length;
    const sites = dead.length > 1 ? plain('websites') : plain('website');
    const nothing = all ? plain(', so it owns nothing') : plain('');
    return plainLine`${plainName(row.name)}'s rule names ${sites} ${plainName(dead.join(', '))}, which Commerce no longer has${nothing}.`;
}

/**
 * The note for an ERP owning nothing by `erp_owner`. Exported so the add, which offers
 * "Assign products" as its next step, can leave out the note that says the same.
 */
export function assignProductsNote(name: string): PlainText {
    return plainLine`${plainName(name)} owns no products yet: use Assign Products on its card to give it some.`;
}

/**
 * What the SC does for an ERP whose rule owns no product. For an `erp_owner` rule that is
 * "Assign products" on its card (AB-74), which tags the products and runs this pass again;
 * any other attribute is still tagged in Commerce.
 */
function ownsNothingNote(row: ErpRow): PlainText {
    const name = plainName(row.name);
    if (row.owns.mode === 'attribute') {
        const [code, value] = (row.owns.attribute ?? 'erp_owner=').split('=');
        if (code === 'erp_owner') return assignProductsNote(row.name);
        const tag = plainName(`${code}=${value}`);
        return plainLine`${name} owns no products yet: tag products with ${tag} in Commerce, then Fill ERPs from Commerce.`;
    }
    const owns = plainName(describeOwns(row.owns).replace(/^products /u, ''));
    return plainLine`${name} owns no products: no Commerce product is ${owns}.`;
}

/** What the status pass did for one ERP, what did not go right, and the raw words behind it. */
interface StatusPassResult {
    discontinued: number;
    restored: number;
    note?: PlainText;
    reason?: string;
}

/** One status change the pass makes: the SKU and the status it gets. */
interface StatusChange {
    sku: string;
    to: typeof DISCONTINUED | typeof SELLABLE;
}

/**
 * The status changes an ERP's held products need: what it no longer owns becomes
 * discontinued; what it owns again, and the pass had discontinued, becomes sellable
 * (measured 2026-10-09: a removal gave Tailspin ERP everything back and 278 products it
 * owned again stayed discontinued, because an import never resets a status). A parent
 * carries no sales status and is left; `blocked` is the ERP user's own decision and is
 * never touched either way.
 */
function statusChangesFor(
    held: readonly { sku: string; type?: string; salesStatus?: string }[],
    owned: ReadonlySet<string>,
): StatusChange[] {
    return held.flatMap((product): StatusChange[] => {
        if (product.type === 'configurable') return [];
        const isOwned = owned.has(product.sku);
        if (!isOwned && product.salesStatus !== DISCONTINUED) return [{ sku: product.sku, to: DISCONTINUED }];
        if (isOwned && product.salesStatus === DISCONTINUED) return [{ sku: product.sku, to: SELLABLE }];
        return [];
    });
}

/** "1 product", "3 products". */
const products = (count: number): PlainText => (count === 1 ? plain('1 product') : plainLine`${count} products`);

/** The pass's note when a status change is refused: what is left, and why when it is known. */
function statusRefusedNote(row: ErpRow, left: StatusChange[], error: unknown): PlainText {
    const toMark = left.filter((change) => change.to === DISCONTINUED).length;
    const toRestore = left.length - toMark;
    const parts = [
        ...(toMark ? [plainLine`${products(toMark)} it no longer owns could not be marked discontinued`] : []),
        ...(toRestore ? [plainLine`${products(toRestore)} it owns again could not be made sellable`] : []),
    ];
    return failureSentence(plainLine`${plainName(row.name)}: ${plainAnd(parts)}`, error);
}

/**
 * Whether the changes would discontinue EVERY product the ERP holds and sells today: the ERP's
 * whole catalogue taken away at once.
 */
function emptiesTheErp(held: readonly { type?: string; salesStatus?: string }[], changes: readonly StatusChange[]): boolean {
    const selling = held.filter((product) => product.type !== 'configurable' && product.salesStatus !== DISCONTINUED).length;
    const marking = changes.filter((change) => change.to === DISCONTINUED).length;
    return selling > 0 && marking === selling;
}

/**
 * The note when an add would have emptied an ERP (Tailspin, 2026-10-22): adding an ERP never
 * asks to take another's whole catalogue away, so a pass that would is a rule gone wrong, and
 * nothing is marked.
 */
function wouldEmptyNote(row: ErpRow, count: number): PlainText {
    const held = count === 1 ? plain('the 1 product') : plainLine`the ${count} products`;
    return plainLine`${plainName(row.name)}'s rule now gives it none of ${held} it holds, so none were marked discontinued: an add does not take an existing ERP's products away. Check its rule in the ERP settings.`;
}

/**
 * Apply the status changes an ERP's held products need, one at a time (the ERP's PATCH takes
 * one SKU). The first refusal stops the pass for that ERP and is the note. On an add, changes
 * that would discontinue every product the ERP sells are refused whole (`emptiesTheErp`).
 */
async function reconcileStatuses(
    row: ErpRow,
    owned: ReadonlySet<string>,
    deps: ErpFillForProjectDeps,
    scope: { project: Project; moment: OwnershipMoment },
): Promise<StatusPassResult> {
    const auth = await deps.getAuth();
    const urls = scope.project.appBuilderComponents?.[row.erp]?.deployedUrls;
    const none = { discontinued: 0, restored: 0 };
    const name = plainName(row.name);
    if (!auth) return { ...none, note: plainLine`${name}: Adobe sign-in required to change product statuses.` };
    let held;
    try {
        held = await listErpProducts(urls, auth, deps.fetchImpl);
    } catch (error) {
        const note = failureSentence(plainLine`${name}'s products could not be read`, error);
        return { ...none, note, reason: toError(error).message };
    }
    const changes = statusChangesFor(held, owned);
    if (scope.moment === 'add' && emptiesTheErp(held, changes)) {
        return { ...none, note: wouldEmptyNote(row, changes.filter((change) => change.to === DISCONTINUED).length) };
    }
    const done = { ...none };
    for (const [index, change] of changes.entries()) {
        const verb = change.to === DISCONTINUED ? 'discontinued' : 'sellable again';
        deps.onProgress?.(`Marking ${index + 1} of ${changes.length} products ${verb}`);
        try {
            await setErpProductStatus(urls, auth, change.sku, change.to, deps.fetchImpl);
            if (change.to === DISCONTINUED) done.discontinued += 1;
            else done.restored += 1;
        } catch (error) {
            return { ...done, note: statusRefusedNote(row, changes.slice(index), error), reason: toError(error).message };
        }
    }
    return done;
}

/**
 * Every listed ERP's rule as the pass applies it: the integration's list (an ERP listed there
 * claims products whether or not this project has its component), with the rule the pass
 * widened where it did.
 */
function rulesOf(options: ErpOwnershipOptions, rows: readonly ErpRow[]): ErpOwnsEntry[] {
    return options.erps.map((entry) => ({
        erp: entry.erp,
        owns: rows.find((row) => row.listId === entry.erp)?.owns ?? entry.owns,
    }));
}

/** The SKUs one ERP owns, read off what `ownersAcross` answered. */
function ownedBy(owners: ReadonlyMap<string, readonly string[]>, listId: string): Set<string> {
    const owned = new Set<string>();
    for (const [sku, claimed] of owners) if (claimed.includes(listId)) owned.add(sku);
    return owned;
}

/** The ERPs in words: "both X and Y", or "X, Y and Z". */
function namesOf(listIds: readonly string[], options: ErpOwnershipOptions): PlainText {
    const names = listIds.map((listId) => plainName(options.erps.find((entry) => entry.erp === listId)?.name ?? listId));
    return names.length === 2 ? plainLine`both ${plainAnd(names)}` : plainAnd(names);
}

/**
 * The products two rules both claim, said by count and by the ERPs' names: the integration
 * refuses an order line claimed by two ERPs, so the SC has to change one rule.
 */
function overlapNotes(owners: ReadonlyMap<string, readonly string[]>, options: ErpOwnershipOptions): PlainText[] {
    return overlapsIn(owners).map(({ erps, count }) => {
        const claimed = count === 1 ? plain('1 product is') : plainLine`${count} products are`;
        const them = count === 1 ? plain('it') : plain('them');
        return plainLine`${claimed} claimed by ${namesOf(erps, options)}; orders for ${them} are refused until one rule changes.`;
    });
}

/**
 * The widening a removal does: one ERP left and not on everything → everything, saved on its
 * list entry. Any other moment leaves the rules as the SC set them.
 */
async function widenLastErp(
    project: Project,
    integrationId: string,
    rows: ErpRow[],
    moment: OwnershipMoment,
    deps: ErpFillForProjectDeps,
): Promise<PlainText | undefined> {
    if (moment !== 'remove' || rows.length !== 1 || rows[0].owns.mode === 'all') return undefined;
    const auth = await deps.getAuth();
    if (!auth) return undefined;
    const integration = project.appBuilderComponents?.[integrationId];
    const client = new ErpIntegrationClient(integration?.deployedUrls, auth, deps.fetchImpl);
    await saveErpOwnership(client, [{ erp: rows[0].listId, owns: EVERYTHING }]);
    rows[0].owns = EVERYTHING;
    return plainLine`${plainName(rows[0].name)} owns every product again.`;
}

/**
 * Apply ownership across every ERP the integration serves. Never throws: a store or an
 * integration that could not be read is a `failed` outcome with the reason; anything that
 * did not go right for one ERP is its note, and the pass stands.
 *
 * @param project - the project the integration is in
 * @param integrationId - the ERP integration
 * @param deps - the auth service, the sign-in, progress
 * @param moment - what changed: a removal widens the last ERP's rule, nothing else does
 */
export async function applyErpOwnership(
    project: Project,
    integrationId: string,
    deps: ErpFillForProjectDeps,
    moment: OwnershipMoment,
): Promise<ApplyOwnershipOutcome> {
    const auth = await deps.getAuth();
    if (!auth) return { status: 'failed', detail: plain('Adobe sign-in required.') };
    deps.onProgress?.('Reading which products each ERP owns');
    let options: ErpOwnershipOptions;
    try {
        const read = await readErpOwnershipOptionsForProject(project, integrationId, auth, deps.authManager, deps.credentials, deps.fetchImpl);
        if ('refusal' in read) return { status: 'failed', detail: read.shown, reason: read.refusal };
        options = read;
    } catch (error) {
        const detail = failureSentence(plain("Demo Builder couldn't read which products each ERP owns"), error);
        return { status: 'failed', detail, reason: toError(error).message };
    }
    const rows = rowsOf(project, integrationId, options);
    if (rows.length === 0) return { status: 'failed', detail: plain('The integration has no ERP in this project.') };
    const notes: PlainText[] = [];
    const reasons: string[] = [];
    try {
        const widened = await widenLastErp(project, integrationId, rows, moment, deps);
        if (widened) notes.push(widened);
    } catch (error) {
        notes.push(failureSentence(plainLine`${plainName(rows[0].name)}'s rule was not set back to everything`, error));
        reasons.push(toError(error).message);
    }
    for (const row of rows) {
        const dead = deadWebsitesNote(row, options.websites);
        if (dead) notes.push(dead);
    }
    const owners = ownersAcross(options.products, rulesOf(options, rows));
    // Products that moved go only to the ERPs that own them now (owner, 2026-10-19: moving one
    // product re-sent every ERP's every product); where they left, the statuses below mark them.
    const fillOnly = deps.onlySkus ? gainersOf(rows, owners, deps.onlySkus) : undefined;
    const fills = await fillEveryErp(project, integrationId, fillOnly ? { ...deps, fillOnly } : deps);
    const erps: OwnershipErpReport[] = [];
    for (const row of rows) {
        const owned = ownedBy(owners, row.listId);
        const onProgress = (step: string) => deps.onProgress?.(rows.length > 1 ? `${row.name}: ${step}` : step);
        const marked = await reconcileStatuses(row, owned, { ...deps, onProgress }, { project, moment });
        // The catch-all owning nothing (an empty store, or every product claimed) is not an action
        // item; a rule that matches nothing is.
        if (owned.size === 0 && row.owns.mode !== 'all') {
            const note = ownsNothingNote(row);
            // Not "use Assign Products" after an assignment or its undo: an ERP left with nothing
            // is what the SC just chose (owner, 2026-10-19). A rule on another attribute still says.
            if (moment !== 'assign' || note !== assignProductsNote(row.name)) notes.push(note);
        }
        if (marked.note) notes.push(marked.note);
        if (marked.reason) reasons.push(`${row.name}: ${marked.reason}`);
        if (marked.restored > 0) {
            const again = marked.restored === 1 ? plain('1 product is') : plainLine`${marked.restored} products are`;
            notes.push(plainLine`${plainName(row.name)}: ${again} sellable again.`);
        }
        erps.push({
            ...row,
            ownsNow: owned.size,
            discontinued: marked.discontinued,
            restored: marked.restored,
            ...(marked.note ? { note: marked.note } : {}),
        });
    }
    const unowned = [...owners.values()].filter((claimed) => claimed.length === 0).length;
    if (unowned > 0) {
        notes.push(unowned === 1 ? plain('1 product belongs to no ERP.') : plainLine`${unowned} products belong to no ERP.`);
    }
    notes.push(...overlapNotes(owners, options));
    return { status: 'applied', erps, fills, unowned, notes, ...(reasons.length ? { reasons } : {}) };
}
