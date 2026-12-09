/**
 * What goes with each thing that keeps part of a datapack in the store, and whether it may go at all
 * (DI-40): the same answers Clear Demo Data gives for the datapack's websites, asked of one thing.
 *
 * | The thing | Goes | Stays |
 * |---|---|---|
 * | a company | with everyone in it (`decideCompanies`) | someone in it is on another website, has an order there, or is on another project's install record |
 * | a customer | alone; with their company when they are in one that is not the datapack's | on another website |
 * | a product | with the variants only it sells (`decideProducts`); a variant, with the product it is part of | on another website too, or on none |
 * | a cart rule | its coupons go with it (`decideCartRules`) | on another website too |
 * | a coupon of the datapack's rule | Commerce deletes it with the rule | |
 * | a category under the datapack's | when everything in it goes too (`decideRemovals` asks) | a rule that stays names it, or a category of the datapack's is under it |
 * | a shared catalog on the datapack's group | never: only a catalog made outside the Admin can be on it | always |
 *
 * Whatever another project's install record lists stays, and what the store had before this datapack.
 * Each list is read once, and only when a thing of its kind is asked about. Reads only.
 *
 * @module features/data-installer/services/demoDataWipe/holderFamilies
 */

import { COMPANY_KIND, CUSTOMER_KIND } from '../demoBuilderEngine/b2bKeys';
import { CART_RULE_KIND } from '../demoBuilderEngine/cartRulesKind';
import { CATEGORY_KIND } from '../demoBuilderEngine/categoriesKind';
import { COUPON_KIND } from '../demoBuilderEngine/couponsKind';
import type { InstallRecord } from '../demoBuilderEngine/installRecord';
import { readOrNull, segment } from '../demoBuilderEngine/kindContext';
import { PRODUCT_KIND } from '../demoBuilderEngine/productKinds';
import type { StoreCategory } from '../demoBuilderEngine/productLookups';
import { keyOfObject } from '../demoBuilderEngine/removers';
import type { HeldBy } from '../importRequest';
import { categoriesNamedBy, decideCartRules } from './wipeCartRules';
import { companyIdOf, decideCompanies } from './wipeCompanies';
import { decideCustomers } from './wipeCustomers';
import { readScopeProducts, wholeCustomerIds } from './wipePlan';
import { decideProducts, isShown } from './wipeProducts';
import type { WipeCategory } from './wipeReads';
import { recordedIds, recordedOnInstance } from './wipeRecorded';
import type { WipeScope } from './wipeScope';
import type { CommerceCoupon } from '@/types/commerceSalesRule';
import type { CommerceCompany, CommerceGet, CommerceProduct } from '@/types/commerceWire';

/** One thing the question names, with everything that goes with it. */
export interface HolderFamily {
    kind: string;
    id: string;
    name: string;
    /** How many more go with it: a company's customers, a product's variants. */
    others: number;
    /** It and what goes with it, each by kind and id; never anything of the datapack's. */
    members: HeldBy[];
    /** The datapack's company they are the admin of: Commerce deletes them only once it is gone. */
    adminOf?: string;
    /** A category, as the store has it: its place in the tree orders the deletes. */
    category?: WipeCategory;
}

/** What judging is handed. */
export interface FamilyInputs {
    get: CommerceGet;
    /** The datapack's websites. */
    scope: WipeScope;
    /** Whether the removal takes this itself: it is on the datapack's record. */
    onRecord: (kind: string, id: string) => boolean;
    /** The install records whose things stay: other projects', and what the store had first. */
    recorded: readonly InstallRecord[];
    /** Whether the SC agreed to lose it; anything may go while the list is being made. */
    agreed: (held: HeldBy) => boolean;
}

/** One key for a thing: Commerce matches SKUs whatever their case. */
export const heldKey = ({ kind, id }: HeldBy): string =>
    keyOfObject(kind, kind === PRODUCT_KIND ? id.toLowerCase() : id);

function once<T>(read: () => Promise<T>): () => Promise<T> {
    let answer: Promise<T> | undefined;
    return () => (answer ??= read());
}

/** The product, with the variants only it sells; for a variant, the products it is part of and theirs. */
function productFamily(
    all: readonly CommerceProduct[],
    product: CommerceProduct,
    onRecord: (sku: string) => boolean,
): CommerceProduct[] {
    const linksOf = (p: CommerceProduct): string[] =>
        (p.extension_attributes?.configurable_product_links ?? []).map(String);
    const parentsOf = (p: CommerceProduct): CommerceProduct[] =>
        all.filter((parent) => linksOf(parent).includes(String(p.id)));
    const heads = isShown(product)
        ? [product]
        : parentsOf(product).filter((parent) => !onRecord(parent.sku));
    // A variant of the datapack's own product goes alone: the rest of it is the datapack's.
    if (heads.length === 0) return [product];
    const variants = all.filter((p) => {
        const parents = parentsOf(p);
        const onlyTheirs =
            parents.length > 0 && parents.every((parent) => heads.includes(parent));
        return onlyTheirs && !isShown(p) && !onRecord(p.sku);
    });
    return [...new Set([...heads, ...variants, product])];
}

/** Each kind's own judge. */
class Families {
    private readonly recorded;
    private readonly onInstance;
    private readonly customers;
    private readonly rules;
    private readonly products;

    constructor(private readonly inputs: FamilyInputs) {
        const { get, scope } = inputs;
        this.recorded = recordedIds(inputs.recorded);
        this.onInstance = recordedOnInstance(inputs.recorded);
        this.customers = once(() => decideCustomers(get, scope, this.recorded.customers));
        this.rules = once(() => decideCartRules(get, scope, this.recorded));
        this.products = once(async () => {
            const all = await readScopeProducts(get, scope);
            return {
                all,
                going: new Set(decideProducts(all, scope, this.recorded.products).remove),
            };
        });
    }

    /** One thing on its own. */
    private alone(
        kind: string,
        id: string,
        name: string,
        more: Partial<HolderFamily> = {},
    ): HolderFamily {
        return { kind, id, name, others: 0, members: [{ kind, id }], ...more };
    }

    private async company(id: string): Promise<HolderFamily | undefined> {
        const { get, scope, onRecord } = this.inputs;
        const decided = await decideCompanies(get, {
            scope,
            companyIds: [Number(id)],
            wholeCustomerIds: wholeCustomerIds(await this.customers()),
            recorded: this.onInstance,
        });
        const [going] = decided.remove;
        if (!going) return undefined;
        const people = going.memberIds
            .filter((member) => !onRecord(CUSTOMER_KIND, member))
            .map((member) => ({ kind: CUSTOMER_KIND, id: member }));
        return this.alone(COMPANY_KIND, id, going.name, {
            others: people.length,
            members: [{ kind: COMPANY_KIND, id }, ...people],
        });
    }

    private async customer(id: string): Promise<HolderFamily | undefined> {
        const { get, onRecord } = this.inputs;
        const { remove, inCompany } = await this.customers();
        const them = [...remove, ...inCompany].find((c) => String(c.id) === id);
        if (!them) return undefined;
        const companyId = String(companyIdOf(them));
        if (companyId === '0') return this.alone(CUSTOMER_KIND, id, them.email);
        if (!onRecord(COMPANY_KIND, companyId)) return this.company(companyId);
        const admin = (await readOrNull<CommerceCompany>(get, `company/${segment(companyId)}`))
            ?.super_user_id;
        return this.alone(
            CUSTOMER_KIND,
            id,
            them.email,
            String(admin) === id ? { adminOf: companyId } : {},
        );
    }

    private async product(sku: string): Promise<HolderFamily | undefined> {
        const { all, going } = await this.products();
        const found = all.find((p) => p.sku.toLowerCase() === sku.toLowerCase());
        if (!found) return undefined;
        const family = productFamily(all, found, (id) => this.inputs.onRecord(PRODUCT_KIND, id));
        if (!family.every((p) => going.has(p))) return undefined;
        const members = family.map((p) => ({ kind: PRODUCT_KIND, id: p.sku }));
        return this.alone(PRODUCT_KIND, family[0].sku, family[0].name || family[0].sku, {
            others: family.length - 1,
            members,
        });
    }

    private async cartRule(id: string): Promise<HolderFamily | undefined> {
        const rule = (await this.rules()).remove.find((r) => String(r.rule_id) === id);
        return rule && this.alone(CART_RULE_KIND, id, rule.name ?? id);
    }

    private async coupon(id: string): Promise<HolderFamily | undefined> {
        if (this.recorded.coupons.has(id)) return undefined;
        const coupon = await readOrNull<CommerceCoupon>(this.inputs.get, `coupons/${segment(id)}`);
        return coupon ? this.alone(COUPON_KIND, id, coupon.code ?? id) : undefined;
    }

    private async category(id: string): Promise<HolderFamily | undefined> {
        if (
            this.recorded.categories.has(id) ||
            categoriesNamedBy((await this.rules()).staying).has(id)
        )
            return undefined;
        const category = await readOrNull<StoreCategory>(
            this.inputs.get,
            `categories/${segment(id)}`,
        );
        const under = (category?.children ?? '').split(',').map((child) => child.trim());
        if (!category || under.some((child) => this.inputs.onRecord(CATEGORY_KIND, child)))
            return undefined;
        return this.alone(CATEGORY_KIND, id, category.name ?? id, { category });
    }

    async of({ kind, id }: HeldBy): Promise<HolderFamily | undefined> {
        // The datapack's own, staying for what it holds itself.
        if (this.inputs.onRecord(kind, id)) return undefined;
        const family = await this.judge(kind, id);
        return family?.members.every(this.inputs.agreed) ? family : undefined;
    }

    private async judge(kind: string, id: string): Promise<HolderFamily | undefined> {
        if (kind === COMPANY_KIND) return this.company(id);
        if (kind === CUSTOMER_KIND) return this.customer(id);
        if (kind === PRODUCT_KIND) return this.product(id);
        if (kind === CART_RULE_KIND) return this.cartRule(id);
        if (kind === COUPON_KIND) return this.coupon(id);
        return kind === CATEGORY_KIND ? this.category(id) : undefined;
    }
}

/**
 * Asks each thing that keeps part of a datapack what would go with it.
 *
 * @returns for one thing, its family; undefined when it stays
 */
export function holderFamilies(
    inputs: FamilyInputs,
): (held: HeldBy) => Promise<HolderFamily | undefined> {
    const families = new Families(inputs);
    return (held) => families.of(held);
}
