/**
 * What keeps part of a datapack in the store, and taking it out once the SC agreed (DI-40; owner,
 * 2026-12-04: "the uninstallation process would offer to take care of everything for the end user, and if
 * the end user agrees, then everything is removed").
 *
 * **Finding it** asks the uninstall's own decision (`decideRemovals`, with what it takes out of a shared
 * catalog first, `planDetach`) what it would keep and for what (`KeptContainer.heldBy`), asks each of
 * those what would go with it (`holderFamilies.ts`), and asks the decision again as if they were gone,
 * until nothing new comes up. What would free nothing is left out: a company whose catalog stays for
 * another reason is not offered. Reads only.
 *
 * **Taking it out** starts from what the SC agreed to, asks again what may go with each on the store as it
 * then is, and deletes that through the clearing's own run (`runWipe`): companies, their customers, products,
 * cart rules, categories. It goes even when something added later keeps the same part of the datapack (live,
 * 2026-12-04). Two wait for the next uninstall then: a category that now holds the later thing, and a coupon,
 * which goes only with its rule. Then the uninstall runs as it always does, and decides on what is left: a
 * thing that was not agreed to, or that Commerce refused to delete, keeps its part, and the note says so.
 * Uninstalling again finishes the job.
 *
 * Commerce does not record who made a thing, so nothing here is deleted unless the SC was shown it by name.
 *
 * @module features/data-installer/services/demoDataWipe/removalHolders
 */

import { madeByEngine } from '../demoBuilderEngine/adoptedObjects';
import { COMPANY_KIND, CUSTOMER_KIND } from '../demoBuilderEngine/b2bKeys';
import { skusInStore } from '../demoBuilderEngine/bulkProducts';
import { CART_RULE_KIND } from '../demoBuilderEngine/cartRulesKind';
import { detachingOf, planDetach } from '../demoBuilderEngine/catalogDetach';
import { CATEGORY_KIND } from '../demoBuilderEngine/categoriesKind';
import { COUPON_KIND } from '../demoBuilderEngine/couponsKind';
import {
    type CreatedObject,
    type InstallRecord,
    removalOrder,
} from '../demoBuilderEngine/installRecord';
import { PRODUCT_KIND, PRODUCT_KINDS } from '../demoBuilderEngine/productKinds';
import {
    type KeptContainer,
    type RemovalAccess,
    decideRemovals,
    keptObjects,
    keyOfObject,
} from '../demoBuilderEngine/removers';
import { STORE_CONFIG_KIND } from '../demoBuilderEngine/storeConfigKind';
import type { AlsoLeaving, HeldBy } from '../importRequest';
import { type HolderFamily, heldKey, holderFamilies } from './holderFamilies';
import { categoryOrder } from './wipeCategories';
import type { WipePlan } from './wipePlan';
import { readWipeStructure } from './wipeReads';
import { runWipe } from './wipeRun';
import { type WipeScope, resolveWipeScope } from './wipeScope';
import type { PlainText } from '@/core/utils/plainText';
import type { RemovalHolder } from '@/features/data-installer/removalChanges';
import type { CommerceGet } from '@/types/commerceWire';

/** What finding is handed. */
export interface HolderInputs {
    /** The record being uninstalled, with the ones earlier datapacks left (`readRemovalRecord`). */
    record: InstallRecord;
    /** The websites it is on, by code: what may go is judged by them, as Clear Demo Data judges it. */
    websites: readonly string[];
    /** Other projects' records: what they list stays. */
    others: readonly InstallRecord[];
    /** What the SC agreed to lose; absent while the list is being made. */
    agreed?: readonly HeldBy[];
    log: (line: string) => void;
}

/** What keeps part of the datapack in the store, and may go. */
export interface FoundHolders {
    scope: WipeScope;
    /** As the question names them. */
    shown: RemovalHolder[];
    /** Each of them and what goes with it. */
    families: HolderFamily[];
}

/** Every thing the families take, each once. */
export const membersOf = (families: readonly HolderFamily[]): HeldBy[] => [
    ...new Map(families.flatMap((f) => f.members).map((m) => [heldKey(m), m])).values(),
];

const idsOf = (families: readonly HolderFamily[], kind: string): string[] =>
    membersOf(families)
        .filter((m) => m.kind === kind)
        .map((m) => m.id);

/** These families as gone, for the decision. A category is in the removal itself, so what is in it is asked too. */
const leavingOf = (families: readonly HolderFamily[]): AlsoLeaving => ({
    skus: idsOf(families, PRODUCT_KIND),
    customers: idsOf(families, CUSTOMER_KIND),
    companies: idsOf(families, COMPANY_KIND),
    cartRules: idsOf(families, CART_RULE_KIND),
    coupons: idsOf(families, COUPON_KIND),
});

const objectKey = ({ kind, id }: HeldBy): string => keyOfObject(kind, id);

/** A family found, and the containers of the datapack's it was found holding. */
interface Found {
    family: HolderFamily;
    holding: Map<string, KeptContainer>;
}

/** One finding: the datapack's objects, and what was found to hold them. */
class Finding {
    private readonly found = new Map<string, Found>();
    private readonly asked = new Map<string, Promise<HolderFamily | undefined>>();

    constructor(
        private readonly get: CommerceGet,
        private readonly objects: readonly CreatedObject[],
        private readonly familyOf: (held: HeldBy) => Promise<HolderFamily | undefined>,
        /** What the SC agreed to lose; absent while the list is being made. */
        private readonly agreed: readonly HeldBy[] | undefined,
        private readonly log: (line: string) => void,
    ) {}

    private get families(): HolderFamily[] {
        return [...this.found.values()].map((f) => f.family);
    }

    /** What the uninstall would keep with the families found gone. Categories newest found first: a child before its parent. */
    private async kept(): Promise<KeptContainer[]> {
        const categories = this.families
            .filter((f) => f.kind === CATEGORY_KIND)
            .map(({ kind, id }): CreatedObject => ({ kind, id }))
            .reverse();
        const objects = [...categories, ...this.objects];
        const alsoLeaving = leavingOf(this.families);
        const plans = await planDetach(this.get, objects, alsoLeaving, this.log);
        return (
            await decideRemovals(this.get, objects, { alsoLeaving, detaching: detachingOf(plans) })
        ).kept;
    }

    /**
     * Take in one thing: one that holds a container, or one that was agreed to. A variant of two products
     * brings both and is in neither's own family, so what a known family is found with joins it.
     *
     * @returns whether more goes now than before
     */
    private async take(held: HeldBy, container?: KeptContainer): Promise<boolean> {
        const key = heldKey(held);
        const asked = this.asked.get(key) ?? this.familyOf(held);
        this.asked.set(key, asked);
        const family = await asked;
        if (!family) return false;
        const familyKey = objectKey(family);
        const known = this.found.get(familyKey);
        const members = membersOf(known ? [known.family, family] : [family]);
        const holding = known?.holding ?? new Map<string, KeptContainer>();
        if (container) holding.set(objectKey(container.object), container);
        this.found.set(familyKey, {
            family: { ...(known?.family ?? family), members, others: members.length - 1 },
            holding,
        });
        return members.length > (known?.family.members.length ?? 0);
    }

    /** Whether deleting this one depends on what it holds: anything while the list is made, then only a coupon. */
    private goesWithWhatItHolds({ kind }: HolderFamily): boolean {
        return this.agreed === undefined || kind === COUPON_KIND;
    }

    /** Leave out what holds only what stays anyway, and the admin of a company of the datapack's that stays. */
    private async prune(kept: KeptContainer[]): Promise<void> {
        for (let now = kept; ; now = await this.kept()) {
            const staying = new Set(keptObjects(now).map(objectKey));
            const idle = [...this.found].filter(
                ([key, f]) =>
                    staying.has(key) ||
                    (this.goesWithWhatItHolds(f.family) &&
                        [...f.holding.keys()].every((k) => staying.has(k))) ||
                    staying.has(objectKey({ kind: COMPANY_KIND, id: f.family.adminOf ?? '' })),
            );
            if (idle.length === 0) return;
            idle.forEach(([key]) => this.found.delete(key));
        }
    }

    async run(): Promise<Found[]> {
        for (const held of this.agreed ?? []) if (held.kind !== COUPON_KIND) await this.take(held);
        let kept = await this.kept();
        for (;;) {
            let more = false;
            for (const container of kept) {
                for (const held of container.heldBy ?? [])
                    more = (await this.take(held, container)) || more;
            }
            if (!more) break;
            kept = await this.kept();
        }
        if (this.found.size > 0) await this.prune(kept);
        return [...this.found.values()];
    }
}

/** The order the question names them in, which is the order they go. */
const KIND_ORDER = [
    COMPANY_KIND,
    CUSTOMER_KIND,
    PRODUCT_KIND,
    CART_RULE_KIND,
    COUPON_KIND,
    CATEGORY_KIND,
];

/** One as the question names it: where it was found, except a company, whose customers say more. */
function shownOf({ family, holding }: Found): RemovalHolder {
    const { kind, name, others } = family;
    const [container] = holding.values();
    const where =
        kind === COMPANY_KIND || !container
            ? {}
            : { where: { kind: container.kind, name: container.name } };
    return { kind, name, ...(others > 0 ? { others } : {}), ...where };
}

/** Each path read once: every round asks the same of the store. */
function readOnce(get: CommerceGet): CommerceGet {
    const reads = new Map<string, Promise<unknown>>();
    return (path) => {
        const read = reads.get(path) ?? get(path);
        reads.set(path, read);
        return read;
    };
}

/**
 * What keeps part of this datapack in the store and may go with it, read only.
 *
 * @throws what a read throws: the caller then offers nothing, and the uninstall keeps what it must
 */
export async function findHolders(store: CommerceGet, inputs: HolderInputs): Promise<FoundHolders> {
    const get = readOnce(store);
    const { record, others, agreed } = inputs;
    const scope = resolveWipeScope(await readWipeStructure(get), inputs.websites);
    const objects = madeByEngine(removalOrder(record)).filter((o) => o.kind !== STORE_CONFIG_KIND);
    const ours = new Set(objects.map(heldKey));
    const kindsOf = (kind: string): readonly string[] =>
        kind === PRODUCT_KIND ? PRODUCT_KINDS : [kind];
    const may = new Set((agreed ?? []).map(heldKey));
    const before: InstallRecord = { ...record, created: record.created.filter((o) => o.adopted) };
    const familyOf = holderFamilies({
        get,
        scope,
        onRecord: (kind, id) => kindsOf(kind).some((k) => ours.has(heldKey({ kind: k, id }))),
        recorded: [...others, before],
        agreed: (held) => agreed === undefined || may.has(heldKey(held)),
    });
    const found = (await new Finding(get, objects, familyOf, agreed, inputs.log).run()).sort(
        (a, b) => KIND_ORDER.indexOf(a.family.kind) - KIND_ORDER.indexOf(b.family.kind),
    );
    return { scope, shown: found.map(shownOf), families: found.map((f) => f.family) };
}

/** The clearing's plan for these families alone: nothing else of the websites is in it. */
function planFor({ scope, families }: FoundHolders): WipePlan {
    const companies = families.filter((f) => f.kind === COMPANY_KIND);
    const admins = families.flatMap((f) => (f.adminOf ? [[f.id, f.adminOf] as const] : []));
    const inCompany = companies.flatMap((f) =>
        f.members.filter((m) => m.kind === CUSTOMER_KIND).map((m) => [m.id, f.id] as const),
    );
    return {
        websiteCodes: scope.websites.map((w) => w.code),
        scopeKey: scope.key,
        check: {
            websites: scope.websites,
            rows: [],
            records: {},
            total: families.length,
            token: '',
        },
        deleteSkus: idsOf(families, PRODUCT_KIND),
        takeOff: [],
        ...categoryOrder(families.flatMap((f) => (f.category ? [f.category] : []))),
        customerIds: idsOf(families, CUSTOMER_KIND),
        companyIds: [
            ...new Set([...companies.map((f) => f.id), ...admins.map(([, company]) => company)]),
        ],
        memberOf: Object.fromEntries([...inCompany, ...admins]),
        groups: [],
        attributeSets: [],
        attributes: [],
        settings: [],
        listSettings: [],
        ruleIds: idsOf(families, CART_RULE_KIND),
        ruleTakeOff: [],
        orders: [],
        alreadyClosed: 0,
        unreadDetails: {},
    };
}

/** What taking them out came to. */
export interface HoldersRemoved {
    /** What Commerce would not delete, a line each, in plain words; the Debug Logs have its own. */
    refused: PlainText[];
    /**
     * What the uninstall counts as gone: a product stays listed in a shared catalog after its delete, and a
     * coupon goes with its rule.
     */
    leaving: AlsoLeaving;
}

/**
 * Take out what the SC agreed to, as far as it may still go.
 *
 * @param fresh - reads the store as it is now, never what the list was made from
 * @param progress - told how far it has got
 */
export async function removeHolders(
    commerce: RemovalAccess,
    fresh: CommerceGet,
    inputs: HolderInputs & { agreed: readonly HeldBy[] },
    progress: (line: string) => void,
): Promise<HoldersRemoved> {
    const found = await findHolders(fresh, inputs);
    if (found.families.length === 0) return { refused: [], leaving: {} };
    inputs.log(
        `[Data Installer] Removing what the SC agreed to: ${membersOf(found.families)
            .map((m) => `${m.kind} ${m.id}`)
            .join(', ')}`,
    );
    const outcome = await runWipe(
        { get: fresh, send: commerce.send },
        planFor(found),
        (stage, step) => progress(step ?? stage),
    );
    for (const failed of outcome.failed)
        inputs.log(
            `[Data Installer] Could not ${failed.what.replace('1', String(failed.count))}: ${failed.first}`,
        );
    const skus = idsOf(found.families, PRODUCT_KIND);
    const still = skus.length > 0 ? await skusInStore(fresh, skus) : new Set<string>();
    return {
        refused: outcome.failed.map((f) => f.shown),
        leaving: {
            skus: skus.filter((sku) => !still.has(sku.toLowerCase())),
            coupons: idsOf(found.families, COUPON_KIND),
        },
    };
}
