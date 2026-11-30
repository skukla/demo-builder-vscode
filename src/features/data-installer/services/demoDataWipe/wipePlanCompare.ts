/**
 * Does a plan made at run time take anything the list the SC saw did not? And if so, what (DI-21)?
 * Split out of `wipePlan.ts`, which makes the plans.
 *
 * @module features/data-installer/services/demoDataWipe/wipePlanCompare
 */

import { erpStoresAsked } from './wipeErp';
import type { OrderStep } from './wipeOrders';
import { returnsOf, type WipePlan } from './wipePlan';
import { andList } from '@/core/utils/andList';

const orderIds = (plan: WipePlan, step: (o: OrderStep) => boolean) => plan.orders.filter(step).map((o) => o.id);

/** One kind of write, named as the SC reads it (one, many), and every id a plan would write to of it. */
type Writes = [names: readonly [string, string], ids: (plan: WipePlan) => readonly string[]];

/** Every id a plan would write to, a list per kind: what `withinPlan` compares. */
const WRITES: readonly Writes[] = [
    [['product', 'products'], (p) => p.deleteSkus],
    [['product on a website', 'products on a website'], (p) => p.takeOff.map((t) => `${t.sku}@${t.websiteId}`)],
    [['category', 'categories'], (p) => p.categoryIds],
    [['customer', 'customers'], (p) => p.customerIds],
    [['company', 'companies'], (p) => p.companyIds],
    [['customer group', 'customer groups'], (p) => p.groups.map((g) => String(g.groupId))],
    [['shared catalog', 'shared catalogs'], (p) => p.groups.flatMap((g) => (g.catalog ? [String(g.catalog.id)] : []))],
    [['attribute set', 'attribute sets'], (p) => p.attributeSets.map((s) => String(s.id))],
    [['attribute', 'attributes'], (p) => p.attributes.map((a) => a.code)],
    [['website setting', 'website settings'], (p) => [...p.settings.map((s) => `${s.websiteCode}/${s.path}`), ...(p.setBack ?? [])]],
    [['cart rule', 'cart rules'], (p) => p.ruleIds],
    [['cart rule on a website', 'cart rules on a website'], (p) => p.ruleTakeOff.map((t) => `${t.id}@${t.websiteIds.join(',')}`)],
    [['order to cancel', 'orders to cancel'], (p) => orderIds(p, (o) => o.action === 'cancel')],
    [['order to refund', 'orders to refund'], (p) => orderIds(p, (o) => o.action === 'refund')],
    [['order to invoice', 'orders to invoice'], (p) => orderIds(p, (o) => o.invoice)],
    [['order on hold', 'orders on hold'], (p) => orderIds(p, (o) => o.unhold)],
    [['return', 'returns'], (p) => returnsOf(p.orders).map((r) => r.id)],
    [['ERP store to bring in line', 'ERP stores to bring in line'], (p) => erpStoresAsked(p.erp)],
];

/** Of one kind, the ids the plan made now would write to that the plan shown would not. */
const added = (ids: Writes[1], shown: WipePlan, now: WipePlan): string[] =>
    ids(now).filter((id) => !ids(shown).includes(id));

/**
 * Whether a plan made now takes nothing the plan the SC saw did not: the same websites, and every id
 * it would delete, take off, clear, set back, cancel, invoice, refund, release or close was in the
 * one shown, and the ERP integration is asked about no store the list said it would not be (it was
 * held then). Things gone or closed since are fine. So is a website setting the datapack's removal
 * put back (`setBack`): the removal changes settings only that way (`putBackSettings`, by the record's
 * `previous`), so a value the list saw as the default's may differ from it again (store-wide ones
 * included, on each website cleared: `settingsPutBack`); everything else the removal deletes, or keeps
 * on its record, which the re-plan respects.
 */
export function withinPlan(shown: WipePlan, now: WipePlan): boolean {
    return now.scopeKey === shown.scopeKey && WRITES.every(([, ids]) => added(ids, shown, now).length === 0);
}

/**
 * What the plan made now holds that the list shown did not, in words: "4 website settings and 1
 * customer" (DI-21). Empty when the websites themselves changed: no count of things says that.
 */
export function newSince(shown: WipePlan, now: WipePlan): string {
    if (now.scopeKey !== shown.scopeKey) return '';
    return andList(
        WRITES.flatMap(([[one, many], ids]) => {
            const n = added(ids, shown, now).length;
            return n > 0 ? [`${n.toLocaleString('en-US')} ${n === 1 ? one : many}`] : [];
        }),
    );
}
