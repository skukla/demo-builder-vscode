/**
 * The in-memory store's companies and shared catalogs (`memoryStore.testUtils.ts` is the one entry), on
 * the routes `companiesKind.ts`, `sharedCatalogKinds.ts`, `b2bReads.ts`, `b2bContainers.ts` and
 * `b2bStoreCopies.ts` read and write.
 *
 * As Commerce did live (`commerceB2bFixtures.ts`): a new store has its public catalog; a catalog's
 * companies come back as a JSON string; putting a company in a catalog moves it and its admin to the
 * catalog's customer group; deleting a catalog deletes its group; and a company's admin cannot be
 * deleted while the company stands, which the customers' part asks `isAdmin` about.
 */

import type { peoplePart } from './memoryStore.people.testUtils';
import {
    type IdSource,
    type StorePart,
    filtersOf,
    matches,
    notFound,
    page,
} from './memoryStore.routes.testUtils';
import type { CommerceCompany, CommerceSharedCatalog } from '@/types/commerceWire';

/** What one shared catalog holds. */
interface Held {
    companies: number[];
    products: string[];
    categories: number[];
}

type Members = { companies?: Array<{ id: number }>; products?: Array<{ sku: string }>; categories?: Array<{ id: number }> };

const PUBLIC_CATALOG: CommerceSharedCatalog = { id: 1, name: 'Default (General)', type: 1, customer_group_id: 1, store_id: 0, tax_class_id: 3 };

/** The companies and shared catalogs, and their routes. */
export function b2bPart(ids: IdSource, people: Pick<ReturnType<typeof peoplePart>, 'customers' | 'groups'>): StorePart & {
    companies: Map<number, CommerceCompany>;
    catalogs: Map<number, CommerceSharedCatalog>;
    held: Map<number, Held>;
    /** A category was deleted: it leaves every catalog. Not seen live for a product, so one stays listed. */
    dropCategory: (id: number) => void;
} {
    const companies = new Map<number, CommerceCompany>();
    const catalogs = new Map<number, CommerceSharedCatalog>([[1, { ...PUBLIC_CATALOG }]]);
    const held = new Map<number, Held>([[1, { companies: [], products: [], categories: [] }]]);
    const heldOf = (path: string, id: string): Held => held.get(Number(id)) ?? notFound(path);
    /** Put a company in a catalog's group, with its admin. */
    const moveTo = (companyId: number, groupId: number | undefined): void => {
        const company = companies.get(companyId);
        if (!company) return;
        companies.set(companyId, { ...company, customer_group_id: groupId });
        const admin = people.customers.get(Number(company.super_user_id));
        if (admin) people.customers.set(Number(admin.id), { ...admin, group_id: groupId });
    };
    const assign = (body: unknown, m: RegExpExecArray): boolean => {
        const into = heldOf(m[0], m[1]);
        const members = body as Members;
        for (const { id } of members.companies ?? []) {
            for (const each of held.values()) each.companies = each.companies.filter((c) => c !== id);
            into.companies.push(id);
            moveTo(id, catalogs.get(Number(m[1]))?.customer_group_id);
        }
        into.products.push(...(members.products ?? []).map((p) => p.sku));
        into.categories.push(...(members.categories ?? []).map((c) => c.id));
        return true;
    };
    return {
        companies,
        catalogs,
        held,
        dropCategory: (id) => {
            for (const each of held.values()) each.categories = each.categories.filter((c) => c !== id);
        },
        reads: [
            [
                /^company\?/u,
                (path) => {
                    const f = filtersOf(path);
                    return page(
                        [...companies.values()].filter(
                            (c) =>
                                matches(f.get('company_name'), c.company_name) &&
                                matches(f.get('company_email'), c.company_email) &&
                                matches(f.get('customer_group_id'), c.customer_group_id)
                        )
                    );
                },
            ],
            [/^company\/(\d+)$/u, (path, m) => companies.get(Number(m[1])) ?? notFound(path)],
            [
                /^hierarchy\/(\d+)$/u,
                (path, m) => {
                    const company = companies.get(Number(m[1])) ?? notFound(path);
                    // Its admin, then whoever else a suite put in it.
                    const others = [...people.customers.values()].filter((c) => Number(c.extension_attributes?.company_attributes?.company_id) === Number(m[1]) && c.id !== Number(company.super_user_id));
                    return [company.super_user_id, ...others.map((c) => c.id)].map((id, i) => ({ structure_id: i + 1, entity_id: id, entity_type: 'customer', structure_parent_id: 0 }));
                },
            ],
            [/^sharedCatalog\?/u, () => page([...catalogs.values()])],
            [/^sharedCatalog\/(\d+)$/u, (path, m) => catalogs.get(Number(m[1])) ?? notFound(path)],
            [/^sharedCatalog\/(\d+)\/companies$/u, (path, m) => JSON.stringify(heldOf(path, m[1]).companies.map(String))],
            [/^sharedCatalog\/(\d+)\/products$/u, (path, m) => heldOf(path, m[1]).products],
            [/^sharedCatalog\/(\d+)\/categories$/u, (path, m) => heldOf(path, m[1]).categories],
        ],
        writes: [
            [
                'POST',
                /^company$/u,
                (body) => {
                    const made: CommerceCompany = { ...(body as { company: CommerceCompany }).company, id: ids.next() };
                    companies.set(Number(made.id), made);
                    held.get(1)?.companies.push(Number(made.id));
                    return made;
                },
            ],
            [
                'DELETE',
                /^company\/(\d+)$/u,
                (_body, m) => {
                    companies.delete(Number(m[1]));
                    for (const each of held.values()) each.companies = each.companies.filter((c) => c !== Number(m[1]));
                    return true;
                },
            ],
            [
                'POST',
                /^sharedCatalog$/u,
                (body) => {
                    const id = ids.next();
                    catalogs.set(id, { ...(body as { sharedCatalog: CommerceSharedCatalog }).sharedCatalog, id });
                    held.set(id, { companies: [], products: [], categories: [] });
                    return id;
                },
            ],
            ['POST', /^sharedCatalog\/(\d+)\/assign\w+$/u, assign],
            [
                'POST',
                /^sharedCatalog\/(\d+)\/unassignProducts$/u,
                (body, m) => {
                    const from = heldOf(m[0], m[1]);
                    const out = ((body as Members).products ?? []).map((p) => p.sku);
                    from.products = from.products.filter((sku) => !out.includes(sku));
                    return true;
                },
            ],
            [
                // Live, 2026-12-04: takes no products out with them, and answers true for one not in it.
                'POST',
                /^sharedCatalog\/(\d+)\/unassignCategories$/u,
                (body, m) => {
                    const from = heldOf(m[0], m[1]);
                    const out = ((body as Members).categories ?? []).map((c) => c.id);
                    from.categories = from.categories.filter((id) => !out.includes(id));
                    return true;
                },
            ],
            [
                'DELETE',
                /^sharedCatalog\/(\d+)$/u,
                (_body, m) => {
                    const id = Number(m[1]);
                    for (const company of held.get(id)?.companies ?? []) {
                        held.get(1)?.companies.push(company);
                        moveTo(company, 1);
                    }
                    const group = catalogs.get(id)?.customer_group_id;
                    if (group !== undefined) people.groups.delete(group);
                    catalogs.delete(id);
                    held.delete(id);
                    return true;
                },
            ],
        ],
    };
}
