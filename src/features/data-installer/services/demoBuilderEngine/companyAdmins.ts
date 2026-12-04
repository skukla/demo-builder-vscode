/**
 * The customers a pack holds only as its companies' admins (DI-37). A pack's company names its admin
 * (`company_admin`), and the install makes that customer when the website has none by that email
 * (`adminId`, `companiesKind.ts`), recording it as a customer. The pack's own `customers` rows may not
 * hold it, so a comparison reading only those took every such admin for a row the pack no longer has,
 * and a reinstall of an unchanged pack asked Commerce to delete them (live, 2026-12-04; only
 * Commerce's refusal to delete a company's admin kept them).
 *
 * So a customer the pack's companies name is a row of the pack's customers too, in the one place
 * every comparison reads a pack's rows (`packRowsOf`, `storeCopies.ts`). The row is what the install
 * makes it from: an email, a first name and a last name.
 *
 * - A company and its admin are compared together: asked for companies without customers, the
 *   companies' admins are compared and no other customer (`comparedObjects`).
 * - An admin never goes while its company stays, whatever the pack calls the admin now: Commerce
 *   would refuse it (`withCompanyAdmins`). It goes with its company, after it (`removalsOf`).
 *
 * @module features/data-installer/services/demoBuilderEngine/companyAdmins
 */

import { B2B_KEYS, COMPANY_KIND, CUSTOMER_KIND, customerKey } from './b2bKeys';
import { CUSTOMERS_EXPORT_KIND, exportedCustomerKeys } from './customersExportKind';
import type { CreatedObject } from './installRecord';
import type { KindPlan } from './repeatInstall';

type Items = Record<string, unknown>;
type Admin = { email?: unknown; firstname?: unknown; lastname?: unknown };
type CompanyRow = { variables?: { input?: { company_admin?: Admin } } } | null;

/** Each company's admin as a customer's row, by its key. */
export function companyAdminRows(items: Items): Map<string, { customer: Admin }> {
    const companies = Array.isArray(items[COMPANY_KIND]) ? (items[COMPANY_KIND] as CompanyRow[]) : [];
    const rows = new Map<string, { customer: Admin }>();
    for (const company of companies) {
        const admin = company?.variables?.input?.company_admin;
        if (typeof admin?.email !== 'string') continue;
        rows.set(customerKey(admin.email), { customer: { email: admin.email, firstname: admin.firstname, lastname: admin.lastname } });
    }
    return rows;
}

const text = (value: unknown): string => String(value ?? '').trim();

/**
 * Whether the store's customer already has the name its company's row gives it. Compared by name, not
 * by the hash the record keeps: an admin made before DI-37 has none.
 */
export function namedAsAdmin(row: unknown, copy: unknown): boolean {
    const [wanted, held] = [row, copy].map((r) => (r as { customer?: Admin } | undefined)?.customer);
    return text(wanted?.firstname) === text(held?.firstname) && text(wanted?.lastname) === text(held?.lastname);
}

const adminOf = (company: CreatedObject): string | undefined => {
    const id = (company.previous as { superUserId?: number } | undefined)?.superUserId;
    return id === undefined ? undefined : String(id);
};

/** The customer ids the record's companies were made with as admins. */
const adminIds = (companies: readonly CreatedObject[]): Set<string | undefined> => new Set(companies.filter((o) => o.kind === COMPANY_KIND).map(adminOf));

/**
 * The recorded objects of a kind these items are compared with: all of them, but of customers only the
 * companies' admins when the items hold companies and no customers. Never one the pack holds only
 * in the import form (`customers_export`), whose rows are not compared. Asking for companies asks for the
 * pack's customers too (`IMPORT_DEPENDENCIES`), so none here means the pack holds none.
 */
export function comparedObjects(kind: string, items: Items, created: readonly CreatedObject[]): CreatedObject[] {
    const recorded = created.filter((o) => o.kind === kind);
    if (kind !== CUSTOMER_KIND) return recorded;
    const rows = Array.isArray(items[CUSTOMER_KIND]) ? (items[CUSTOMER_KIND] as unknown[]) : [];
    const own = new Set<string | undefined>(rows.map(B2B_KEYS[CUSTOMER_KIND]));
    const exported = new Set<string | undefined>(exportedCustomerKeys(items[CUSTOMERS_EXPORT_KIND]));
    const ofKind = recorded.filter((o) => own.has(o.key) || !exported.has(o.key));
    if (CUSTOMER_KIND in items) return ofKind;
    const ids = adminIds(created);
    const named = companyAdminRows(items);
    return ofKind.filter((o) => ids.has(o.id) || (o.key !== undefined && named.has(o.key)));
}

/** The plans with no admin taken out while the company it was made for stays. */
export function withCompanyAdmins(plans: readonly KindPlan[], created: readonly CreatedObject[]): KindPlan[] {
    const leaving = new Set(
        plans.filter((p) => p.kind === COMPANY_KIND).flatMap((p) => p.objects.filter((o) => o.outcome === 'remove' || o.outcome === 'gone').map((o) => o.object.id)),
    );
    const needed = adminIds(created.filter((o) => !leaving.has(o.id)));
    return plans.map((plan) =>
        plan.kind !== CUSTOMER_KIND
            ? plan
            : { ...plan, objects: plan.objects.map((o) => (o.outcome === 'remove' && needed.has(o.object.id) ? { ...o, outcome: 'unchanged' as const } : o)) },
    );
}
