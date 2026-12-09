/**
 * The store config.json's `analytics` section names (EDS-123).
 *
 * The bundled template names the stock store ("Main Website", ids 1), and until 2026-12-07 that
 * was published whatever store the headers named: a Bodea storefront's headers said Bodea while
 * its analytics said Main Website. The ids and names come from the project's store list (saved by
 * store discovery, or read for an agent's creation), found by the scope codes the headers use.
 * No Commerce read is made here.
 *
 * @module features/eds/services/storeAnalytics
 */

import type { CommerceStoreStructure } from '@/types/commerceStore';

/** The website, store and store view config.json's `analytics` section names. */
export interface StoreAnalytics {
    websiteId: number;
    websiteName: string;
    storeId: number;
    storeName: string;
    storeViewId: number;
    storeViewName: string;
}

/** The scope codes, as the config params carry them. */
interface ScopeCodes {
    websiteCode?: string;
    storeCode?: string;
    storeViewCode?: string;
}

/** Each analytics part, under the key config.json gives it. */
const ANALYTICS_KEYS: Record<keyof StoreAnalytics, string> = {
    websiteId: 'website-id',
    websiteName: 'website-name',
    storeId: 'store-id',
    storeName: 'store-name',
    storeViewId: 'store-view-id',
    storeViewName: 'store-view-name',
};

/**
 * The website, store and store view the scope codes name in the store list. All three or
 * none: a half-written section would name two different stores, which is the defect this
 * fixes, so a list missing any of them leaves the template's values whole.
 *
 * @param structure - the project's store list, if any
 * @param codes - the scope codes config.json's headers carry
 * @returns the store, or undefined when the list does not hold all three
 */
export function storeAnalyticsOf(
    structure: CommerceStoreStructure | undefined,
    codes: ScopeCodes,
): StoreAnalytics | undefined {
    if (!structure) return undefined;
    const website = structure.websites.find((one) => one.code === codes.websiteCode);
    const store = structure.storeGroups.find((one) => one.code === codes.storeCode);
    const view = structure.storeViews.find((one) => one.code === codes.storeViewCode);
    if (!website || !store || !view) return undefined;
    return {
        websiteId: website.id,
        websiteName: website.name,
        storeId: store.id,
        storeName: store.name,
        storeViewId: view.id,
        storeViewName: view.name,
    };
}

/**
 * Write the project's store over the template's analytics values.
 *
 * @param analytics - config.json's `analytics` object, changed in place
 * @param store - the store to write, if any
 */
export function applyStoreAnalytics(
    analytics: Record<string, unknown> | undefined,
    store: StoreAnalytics | undefined,
): void {
    if (!analytics || !store) return;
    for (const [part, key] of Object.entries(ANALYTICS_KEYS)) {
        analytics[key] = store[part as keyof StoreAnalytics];
    }
}
