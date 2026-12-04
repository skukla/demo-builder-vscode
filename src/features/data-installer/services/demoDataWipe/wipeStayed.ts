/**
 * What the list the SC saw meant to remove and the plan made at run time no longer does, though it is
 * still in the store (DI-35): a keep rule decides on the store as it is then, so a listed thing may
 * stay. It is said as a write Commerce refused is, on its row and in the answer, never a plain Done.
 * A type that could be read for the list and not at run time is said the same way: none of it was
 * written to, and what was left of it is not known. Nothing gone since is here.
 *
 * @module features/data-installer/services/demoDataWipe/wipeStayed
 */

import { ATTRIBUTE_SET_KIND } from '../demoBuilderEngine/attributeSetsKind';
import { ATTRIBUTE_KIND } from '../demoBuilderEngine/attributesKind';
import {
    CATALOG_KIND,
    COMPANY_KIND,
    CUSTOMER_GROUP_KIND,
    CUSTOMER_KIND,
} from '../demoBuilderEngine/b2bKeys';
import { CART_RULE_KIND } from '../demoBuilderEngine/cartRulesKind';
import { CATEGORY_KIND } from '../demoBuilderEngine/categoriesKind';
import { PRODUCT_KIND } from '../demoBuilderEngine/productKinds';
import { ORDERS, WEBSITE_SETTINGS } from './clearCheck';
import type { WipePlan } from './wipePlan';
import type { WipeOutcome } from './wipeRun';
import { lookAgainAt } from './wipeUnfinished';
import { plain, plainLine, type PlainText } from '@/core/utils/plainText';

type Failed = WipeOutcome['failed'];

/** Each type with a row: the clearing's step it goes by (`clearRunRows.ts`), and its name in a sentence. */
const KINDS: Readonly<Record<string, { step: string; many: PlainText }>> = {
    [ORDERS]: { step: 'orders', many: plain('orders') },
    [COMPANY_KIND]: { step: 'companies', many: plain('companies') },
    [CUSTOMER_KIND]: { step: 'customers', many: plain('customers') },
    [PRODUCT_KIND]: { step: 'products', many: plain('products') },
    [CART_RULE_KIND]: { step: 'cartRules', many: plain('cart rules') },
    [CATALOG_KIND]: { step: 'catalogs', many: plain('shared catalogs') },
    [CUSTOMER_GROUP_KIND]: { step: 'customerGroups', many: plain('customer groups') },
    [CATEGORY_KIND]: { step: 'categories', many: plain('categories') },
    [ATTRIBUTE_SET_KIND]: { step: 'attributeSets', many: plain('attribute sets') },
    [ATTRIBUTE_KIND]: { step: 'attributes', many: plain('attributes') },
    [WEBSITE_SETTINGS]: { step: 'settings', many: plain('website settings') },
};

/** " Could not remove 2 of the products (ZZ-1: why)." for each, or nothing. */
export const couldNot = (failed: Failed): string =>
    failed.map((f) => ` Could not ${f.what.replace('1', String(f.count))} (${f.first}).`).join('');

/**
 * The names the list removes that the plan made now keeps. A name the list also kept (two categories
 * called Sale) counts only for the ones kept beyond those.
 */
function keptSince(shown: WipePlan, now: WipePlan, kind: string): string[] {
    const listed = shown.check.records[kind];
    if (!listed) return [];
    const before = [...listed.kept];
    return (now.check.records[kind]?.kept ?? []).filter((name) => {
        const at = before.indexOf(name);
        if (at >= 0) before.splice(at, 1);
        return at < 0 && listed.removed.includes(name);
    });
}

/** Whether the list removes something of a type the plan made now could not read. */
const unreadNow = (shown: WipePlan, now: WipePlan, kind: string): boolean =>
    now.unreadDetails[kind] !== undefined && (shown.check.records[kind]?.removed.length ?? 0) > 0;

/** One type's line, when something of it stayed or could not be read again. */
function saidOf(shown: WipePlan, now: WipePlan, kind: string): Failed {
    const { step, many } = KINDS[kind];
    if (unreadNow(shown, now, kind)) {
        return [
            {
                what: plainLine`check the ${many} again`,
                count: shown.check.records[kind].removed.length,
                first: now.unreadDetails[kind],
                step,
                shown: plainLine`Couldn't check the ${many} again, so what was left of them stayed.`,
            },
        ];
    }
    const names = keptSince(shown, now, kind);
    if (names.length === 0) return [];
    return [
        {
            what: plainLine`remove 1 of the ${many}`,
            count: names.length,
            first: `${names[0]}: still in use, or part of a datapack`,
            step,
            shown: plainLine`Couldn't remove ${names.length} of the ${many}: still in use, or part of a datapack.`,
        },
    ];
}

/**
 * The outcome with everything listed that stayed said on it, and each group, set and attribute of those
 * noted for the next clearing: nothing else may lead to it any more (`wipeUnfinished.ts`).
 *
 * @param shown - the list the SC saw
 * @param now - the plan made at run time, which was carried out
 */
export function withStayed(outcome: WipeOutcome, shown: WipePlan, now: WipePlan): WipeOutcome {
    const said = Object.keys(KINDS).flatMap((kind) => saidOf(shown, now, kind));
    if (said.length === 0) return outcome;
    const stayed = (kind: string, name: string): boolean =>
        unreadNow(shown, now, kind) || keptSince(shown, now, kind).includes(name);
    const again = lookAgainAt(
        {
            scopeKey: now.scopeKey,
            groups: shown.groups.filter((g) => stayed(CUSTOMER_GROUP_KIND, g.groupName)),
            attributeSets: shown.attributeSets.filter((s) => stayed(ATTRIBUTE_SET_KIND, s.name)),
            attributes: shown.attributes.filter((a) => stayed(ATTRIBUTE_KIND, a.code)),
        },
        outcome.unfinished,
    );
    const any = again.groups.length + again.sets.length + again.attributes.length > 0;
    return {
        ...outcome,
        failed: [...outcome.failed, ...said],
        sentence: `${outcome.sentence}${couldNot(said)}`,
        ...(any ? { unfinished: again } : {}),
    };
}
