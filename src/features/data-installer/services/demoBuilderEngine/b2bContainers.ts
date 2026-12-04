/**
 * The container rule for the customer and B2B kinds (datapack-engine step 08; owner 2026-10-29,
 * as step 05's for categories and sets): a company, shared catalog or customer group this engine
 * made is kept while it holds anything the engine did not make or is not taking out in the same
 * removal. `decideRemovals` (`removers.ts`) asks here, so a whole-pack removal, a reinstall and the
 * preview decide one way.
 *
 * | Container | What it holds | Read | Captured live? |
 * |---|---|---|---|
 * | a company | its customers, but its own admin (`super_user_id` from `GET company/{id}`, else `previous.superUserId`) | `GET hierarchy/{id}`, nodes with `entity_type` `customer` | yes, 2026-10-30 (`HIERARCHY_27_DB08`, and two levels `HIERARCHY_28_DB08`) |
 * | a shared catalog | companies, products, categories beyond what it held when made (`previous.held`) | `readHeld` | yes, 2026-10-30 (`CATALOG_19_…_DB08`) |
 * | a customer group | customers (deleting it would move them to another group), companies, shared catalogs and cart rules that use it (`demoUses.ts`'s definition of use) | `GET customers/search` (`group_id`), `GET company` (`customer_group_id`), the catalog list, `GET salesRules/search` (`customer_group_ids`; a store without the route answers 404, read as none) | catalog list only |
 *
 * **A shared catalog and its customer group are one unit** (live, 2026-10-30, scratch-1028):
 * making a catalog on a group renames the group to the catalog's name, and deleting the catalog
 * deletes the group too, moving its customers to "Default (General)". So the two go or stay
 * together: the catalog's group is read from `GET sharedCatalog/{id}`, field `customer_group_id`
 * (typed to the list item's shape, which was captured; this read itself was not), and if either
 * holds something of the SC's, both are kept, in one line. A catalog whose group is not going with
 * it is kept, since deleting it would take that group too.
 *
 * **A kept company keeps its admin, its catalog and that catalog's group** (live, 2026-10-30,
 * scratch-1028): Commerce refuses to delete a company's admin while the company stands
 * (`DELETE_COMPANY_ADMIN_REFUSED_DB08`), and unassigning a company from its shared catalog moves it,
 * and every customer in it, to group 1 (General). So the company's admin customer, when the same
 * removal lists it, and the catalog its recorded company assignment names, with that catalog's
 * group, are kept with it, in its one line. The assignment itself stays by `decideRemovals`' rule:
 * an assignment stays while a side it links stays and neither goes.
 *
 * Every kept container is named as the store calls it now: `GET company/{id}` (`company_name`),
 * `GET sharedCatalog/{id}` (`name`), `GET customerGroups/{id}` (`code`), else the record's key.
 *
 * A read that fails keeps the container, rather than delete what might be the SC's.
 *
 * **What a clearing deletes next counts as going** (DI-24): Clear Demo Data runs this removal first
 * and hands it the customers, companies, catalogs, groups, categories, cart rules and products its
 * wipe deletes right after (`Taking.has`, `Taking.leaving`). A container holding only those is taken,
 * since kept it would stay on the record and the wipe leaves alone whatever a record lists.
 *
 * @module features/data-installer/services/demoBuilderEngine/b2bContainers
 */

import type { HeldBy } from '../importRequest';
import { CATALOG_CATEGORIES_KIND, CATALOG_COMPANIES_KIND, CATALOG_KIND, CATALOG_PRODUCTS_KIND, COMPANY_KIND, CUSTOMER_GROUP_KIND, CUSTOMER_KIND } from './b2bKeys';
import { filterBy, readCatalogs, readHeld } from './b2bReads';
import { CART_RULE_KIND } from './cartRulesKind';
import { CATEGORY_KIND } from './categoriesKind';
import { companyMembers } from './companiesKind';
import type { CreatedObject } from './installRecord';
import { readOrNull, segment } from './kindContext';
import { PRODUCT_KIND } from './productKinds';
import type { KeptContainer, KeptPartner } from './removers';
import { splitPair } from './sharedCatalogKinds';
import { type PlainText, plain, plainAnd, plainLine, plainName } from '@/core/utils/plainText';
import { CommerceReadError, readAllPages } from '@/features/app-builder/services/erpFillReaders';
import type { CommerceSalesRule } from '@/types/commerceSalesRule';
import type { CommerceCompany, CommerceCompanyRow, CommerceCustomer, CommerceGet, CommerceSharedCatalog } from '@/types/commerceWire';
import type { SharedCatalogHeld } from '@/types/storePreparation';

const NOT_FOUND = 404;

/**
 * What the same removal is taking: whether an object is in it, that object, and those of a kind.
 * `has` also answers yes for what a clearing deletes right after (`alsoLeaving`, DI-24); `leaving`
 * answers only for those, and no for one this removal keeps (it stays on the record, so the clearing
 * leaves it too). `find` and `of` name only the record's own objects.
 */
export interface Taking {
    has(kind: string, id: string): boolean;
    find(kind: string, id: string): CreatedObject | undefined;
    of(kind: string): CreatedObject[];
    leaving(kind: string, id: string): boolean;
    /**
     * Whether the uninstall would take this member out of this shared catalog first, rather than delete
     * it (DI-25, `catalogDetach.ts`): asked only to learn whether the emptied catalog would go.
     */
    detaching?(catalogId: string, memberKind: string, id: string): boolean;
}

/** What a container holds of the SC's, each by kind and id; empty when nothing. */
type Finding = { held: HeldBy[] } | { unread: true };

/** Each kind a container can hold, in the order its line says them. */
const HELD_WORDS: ReadonlyArray<readonly [kind: string, one: PlainText, many: PlainText]> = [
    [PRODUCT_KIND, plain('product'), plain('products')],
    [CATEGORY_KIND, plain('category'), plain('categories')],
    [CUSTOMER_KIND, plain('customer'), plain('customers')],
    [COMPANY_KIND, plain('company'), plain('companies')],
    [CATALOG_KIND, plain('shared catalog'), plain('shared catalogs')],
    [CART_RULE_KIND, plain('cart rule'), plain('cart rules')],
];

const heldOf = (kind: string, ids: ReadonlyArray<string | number | undefined>): HeldBy[] => ids.map((id) => ({ kind, id: String(id) }));

/** "holds 1 customer and 2 cart rules you added". */
function holding(held: readonly HeldBy[]): PlainText {
    const parts = HELD_WORDS.flatMap(([kind, one, many]) => {
        const n = held.filter((h) => h.kind === kind).length;
        return n === 0 ? [] : [plainLine`${n} ${n === 1 ? one : many}`];
    });
    return plainLine`holds ${plainAnd(parts)} you added`;
}
const heldIn = (finding: Finding): HeldBy[] => ('unread' in finding ? [] : finding.held);
const holds = (finding: Finding): boolean => 'unread' in finding || finding.held.length > 0;

/** Read what a container holds; a 404 is "nothing" (it is gone), any other failure "unread". */
async function find(read: () => Promise<HeldBy[]>): Promise<Finding> {
    try {
        return { held: await read() };
    } catch (error) {
        if (error instanceof CommerceReadError && error.status === NOT_FOUND) return { held: [] };
        return { unread: true };
    }
}

/** A thing's name in the store now, or the record's key when it cannot be read. */
async function nameNow(get: CommerceGet, path: string, field: string, fallback: string): Promise<string> {
    try {
        const value = (await readOrNull<Record<string, unknown>>(get, path))?.[field];
        return typeof value === 'string' && value !== '' ? value : fallback;
    } catch {
        return fallback;
    }
}

const fallbackName = (object: CreatedObject): string => object.key ?? object.id;

/** The company's members that are not its admin and not going with it. */
async function companyHolds(get: CommerceGet, object: CreatedObject, taking: Taking, admin: number | undefined): Promise<HeldBy[]> {
    const members = await companyMembers(get, object.id);
    return heldOf(CUSTOMER_KIND, members.filter((id) => id !== admin && !taking.has(CUSTOMER_KIND, String(id))));
}

const EMPTY: SharedCatalogHeld = { companies: [], products: [], categories: [] };

/**
 * What a catalog holds beyond what it held when made: a member goes when its assignment is taken with
 * the catalog, or when the member itself leaves with a clearing (DI-24).
 */
async function catalogHolds(get: CommerceGet, object: CreatedObject, taking: Taking): Promise<HeldBy[]> {
    const beyond = await catalogBeyond(get, object, taking);
    return [...heldOf(PRODUCT_KIND, beyond.products), ...heldOf(CATEGORY_KIND, beyond.categories), ...heldOf(COMPANY_KIND, beyond.companies)];
}

/**
 * What a catalog holds beyond what it held when made, by member, as `catalogHolds` counts it: what
 * keeps it on a removal. A member being taken out of it first (`Taking.detaching`, DI-25) is not held.
 * Read also by the uninstall's detach (`catalogDetach.ts`), so one rule says what a catalog holds.
 */
export async function catalogBeyond(get: CommerceGet, object: CreatedObject, taking: Taking): Promise<{ products: string[]; categories: string[]; companies: string[] }> {
    const now = await readHeld(get, Number(object.id));
    const before = (object.previous as { held?: SharedCatalogHeld } | undefined)?.held ?? EMPTY;
    const beyond = <T>(list: T[], had: T[], pairKind: string, memberKind: string): string[] =>
        list
            .filter((m) => !had.includes(m) && !taking.has(pairKind, `${object.id}/${m}`) && !taking.leaving(memberKind, String(m)))
            .map(String)
            .filter((m) => !taking.detaching?.(object.id, memberKind, m));
    return {
        products: beyond(now.products, before.products, CATALOG_PRODUCTS_KIND, PRODUCT_KIND),
        categories: beyond(now.categories, before.categories, CATALOG_CATEGORIES_KIND, CATEGORY_KIND),
        companies: beyond(now.companies, before.companies, CATALOG_COMPANIES_KIND, COMPANY_KIND),
    };
}

/** A shared catalog's name as the store calls it now, else the record's key. */
export const catalogNameNow = (get: CommerceGet, object: CreatedObject): Promise<string> =>
    nameNow(get, `sharedCatalog/${segment(object.id)}`, 'name', fallbackName(object));

/** Every cart rule; a store without the route (404) has none. */
async function readRules(get: CommerceGet): Promise<CommerceSalesRule[]> {
    try {
        return await readAllPages<CommerceSalesRule>(get, 'salesRules/search');
    } catch (error) {
        if (error instanceof CommerceReadError && error.status === NOT_FOUND) return [];
        throw error;
    }
}

async function groupHolds(get: CommerceGet, object: CreatedObject, taking: Taking): Promise<HeldBy[]> {
    const id = Number(object.id);
    const customers = (await readAllPages<CommerceCustomer>(get, 'customers/search', filterBy('group_id', id))).filter((c) => !taking.has(CUSTOMER_KIND, String(c.id)));
    const companies = (await readAllPages<CommerceCompanyRow>(get, 'company', filterBy('customer_group_id', id))).filter((c) => !taking.has(COMPANY_KIND, String(c.id)));
    const catalogs = (await readCatalogs(get)).filter((c) => c.customer_group_id === id && !taking.has(CATALOG_KIND, String(c.id)));
    // A rule the removal is not taking would lose the group it applies to.
    const rules = (await readRules(get)).filter((r) => (r.customer_group_ids ?? []).map(Number).includes(id) && !taking.has(CART_RULE_KIND, String(r.rule_id)));
    return [
        ...heldOf(CUSTOMER_KIND, customers.map((c) => c.id)),
        ...heldOf(COMPANY_KIND, companies.map((c) => c.id)),
        ...heldOf(CATALOG_KIND, catalogs.map((c) => c.id)),
        ...heldOf(CART_RULE_KIND, rules.map((r) => r.rule_id)),
    ];
}

/** Whether a kind is one of the containers this file decides. */
export const isB2bContainer = (kind: string): boolean => kind === COMPANY_KIND || kind === CATALOG_KIND || kind === CUSTOMER_GROUP_KIND;

/** Why a container was kept, and what of the SC's keeps it. */
interface Why {
    reason: PlainText;
    heldBy?: HeldBy[];
}

const kept = (object: CreatedObject, kind: KeptContainer['kind'], name: string, { reason, heldBy = [] }: Why, partners: KeptPartner[] = []): KeptContainer => ({
    object,
    kind,
    name,
    count: 0,
    holds: 'thing',
    reason,
    ...(heldBy.length > 0 ? { heldBy } : {}),
    ...(partners.length > 0 ? { with: partners } : {}),
});

/** "the shared catalog holds 1 product you added", or that it could not be read. */
function said(subject: 'shared catalog' | 'customer group', finding: Finding, unread: 'what is in' | 'who uses'): PlainText[] {
    if ('unread' in finding) return [plainLine`Demo Builder could not read ${plain(unread)} the ${plain(subject)}`];
    return finding.held.length > 0 ? [plainLine`the ${plain(subject)} ${holding(finding.held)}`] : [];
}

/** Two reasons as one: "a, and b"; one alone as it is. */
function bothReasons([first, second]: readonly PlainText[]): PlainText {
    return second ? plainLine`${first}, and ${second}` : first;
}

/** A catalog's customer group, when the same removal is taking it, named as the store calls it. */
async function groupGoing(get: CommerceGet, groupId: number | undefined, taking: Taking): Promise<KeptPartner | undefined> {
    const group = groupId ? taking.find(CUSTOMER_GROUP_KIND, String(groupId)) : undefined;
    if (!group) return undefined;
    return { object: group, kind: 'customer group', name: await nameNow(get, `customerGroups/${segment(group.id)}`, 'code', fallbackName(group)) };
}

/** A shared catalog and the group it uses, decided as one (see the module comment). */
async function catalogUnit(get: CommerceGet, object: CreatedObject, taking: Taking): Promise<KeptContainer | undefined> {
    let catalog: CommerceSharedCatalog | null;
    try {
        catalog = await readOrNull<CommerceSharedCatalog>(get, `sharedCatalog/${segment(object.id)}`);
    } catch {
        return kept(object, 'shared catalog', fallbackName(object), { reason: plain('Demo Builder could not read it') });
    }
    if (!catalog) return undefined;
    const name = catalog.name || fallbackName(object);
    const own = await find(() => catalogHolds(get, object, taking));
    const groupId = catalog.customer_group_id;
    const alone: Why = { reason: 'unread' in own ? plain('Demo Builder could not read what is in it') : plainLine`it ${holding(own.held)}`, heldBy: heldIn(own) };
    if (!groupId) return holds(own) ? kept(object, 'shared catalog', name, alone) : undefined;
    const group = await groupGoing(get, groupId, taking);
    // Not on the record, but the clearing deletes the group next: the catalog is decided on what it holds.
    if (!group && taking.leaving(CUSTOMER_GROUP_KIND, String(groupId))) return holds(own) ? kept(object, 'shared catalog', name, alone) : undefined;
    if (!group) {
        const groupName = await nameNow(get, `customerGroups/${segment(groupId)}`, 'code', String(groupId));
        return kept(object, 'shared catalog', name, holds(own) ? alone : { reason: plainLine`deleting it would delete the customer group ${plainName(groupName)} too, which is staying` });
    }
    const theirs = await find(() => groupHolds(get, group.object, taking));
    if (!holds(own) && !holds(theirs)) return undefined;
    const reason = bothReasons([...said('shared catalog', own, 'what is in'), ...said('customer group', theirs, 'who uses')]);
    return kept(object, 'shared catalog', name, { reason, heldBy: [...heldIn(own), ...heldIn(theirs)] }, [group]);
}

/** The catalog the company's recorded assignment puts it in, when the same removal is taking it, with its group. */
async function companyCatalog(get: CommerceGet, company: CreatedObject, taking: Taking): Promise<KeptPartner[]> {
    const pair = taking.of(CATALOG_COMPANIES_KIND).find((o) => splitPair(o.id).ref === company.id);
    const catalog = pair ? taking.find(CATALOG_KIND, splitPair(pair.id).catalogId) : undefined;
    if (!catalog) return [];
    let read: CommerceSharedCatalog | null = null;
    try {
        read = await readOrNull<CommerceSharedCatalog>(get, `sharedCatalog/${segment(catalog.id)}`);
    } catch {
        // Unread: the catalog is kept by its record's name; its group is then decided on its own.
    }
    const group = await groupGoing(get, read?.customer_group_id, taking);
    return [{ object: catalog, kind: 'shared catalog', name: read?.name || fallbackName(catalog) }, ...(group ? [{ ...group, as: plain("that catalog's customer group") }] : [])];
}

/** A company, with its admin, its catalog and that catalog's group when it is kept (see the module comment). */
async function companyUnit(get: CommerceGet, object: CreatedObject, taking: Taking): Promise<KeptContainer | undefined> {
    let company: CommerceCompany | null | undefined;
    try {
        company = await readOrNull<CommerceCompany>(get, `company/${segment(object.id)}`);
    } catch {
        company = undefined;
    }
    const admin = company?.super_user_id ?? (object.previous as { superUserId?: number } | undefined)?.superUserId;
    const finding = await find(() => companyHolds(get, object, taking, admin));
    if (!holds(finding)) return undefined;
    const adminObject = admin === undefined ? undefined : taking.find(CUSTOMER_KIND, String(admin));
    const partners: KeptPartner[] = [
        ...(adminObject ? [{ object: adminObject, kind: 'customer' as const, name: fallbackName(adminObject), as: plain('its admin') }] : []),
        ...(await companyCatalog(get, object, taking)),
    ];
    const reason = 'unread' in finding ? plain('Demo Builder could not read who is in it') : plainLine`it ${holding(finding.held)}`;
    return kept(object, 'company', company?.company_name || fallbackName(object), { reason, heldBy: heldIn(finding) }, partners);
}

/** A customer group on its own: kept while customers, companies or catalogs not going with it use it. */
async function groupAlone(get: CommerceGet, object: CreatedObject, taking: Taking): Promise<KeptContainer | undefined> {
    const finding = await find(() => groupHolds(get, object, taking));
    if (!holds(finding)) return undefined;
    const name = await nameNow(get, `customerGroups/${segment(object.id)}`, 'code', fallbackName(object));
    const reason = 'unread' in finding ? plain('Demo Builder could not read who uses it') : plainLine`it ${holding(finding.held)}`;
    return kept(object, 'customer group', name, { reason, heldBy: heldIn(finding) });
}

/**
 * What a company, catalog or group holds that is not being taken out with it, or undefined. The
 * answer may carry what is kept with it (`with`): a catalog's group; a company's admin, catalog and
 * that catalog's group.
 */
export async function b2bHeldByOthers(get: CommerceGet, object: CreatedObject, taking: Taking): Promise<KeptContainer | undefined> {
    if (object.kind === CATALOG_KIND) return catalogUnit(get, object, taking);
    if (object.kind === COMPANY_KIND) return companyUnit(get, object, taking);
    if (object.kind === CUSTOMER_GROUP_KIND) return groupAlone(get, object, taking);
    return undefined;
}
