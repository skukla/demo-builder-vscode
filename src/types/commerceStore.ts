/**
 * Commerce Store Structure Types
 *
 * Types for auto-discovering Commerce store hierarchy (websites, store groups,
 * store views) from the REST API. Used by the store discovery service to
 * populate dropdowns in place of manual text entry.
 *
 * @module types/commerceStore
 */

import type { PlainText } from '@/core/utils/plainText';

// ==========================================================
// Commerce REST API Response Types
// ==========================================================

/**
 * Commerce website — top-level entity that owns payment, shipping, tax, and pricing config.
 * Maps to REST API: GET /V1/store/websites
 */
export interface CommerceWebsite {
    /** Unique website ID */
    id: number;

    /** Website code used in storefront configuration (e.g., 'base', 'citisignal') */
    code: string;

    /** Human-readable website name */
    name: string;
}

/**
 * Commerce store group — intermediate entity that owns root category.
 * Maps to REST API: GET /V1/store/storeGroups
 *
 * Property names match the Commerce REST API response format (snake_case).
 */
export interface CommerceStoreGroup {
    /** Unique store group ID */
    id: number;

    /** Store group code (e.g., 'citisignal_store') */
    code: string;

    /** Human-readable store group name */
    name: string;

    /** Parent website ID — used for cascading filters */
    website_id: number;

    /** Root category ID assigned to this store group */
    root_category_id: number;
}

/**
 * Commerce store view — leaf entity representing a language/locale.
 * Maps to REST API: GET /V1/store/storeViews
 *
 * Property names match the Commerce REST API response format (snake_case).
 */
export interface CommerceStoreView {
    /** Unique store view ID */
    id: number;

    /** Store view code used in storefront configuration (e.g., 'citisignal_us') */
    code: string;

    /** Human-readable store view name */
    name: string;

    /** Parent store group ID — used for cascading filters */
    store_group_id: number;

    /** Grandparent website ID — denormalized for convenience */
    website_id: number;

    /**
     * Whether this store view is active. Commerce's REST API sends the
     * integers 1/0, not booleans — read from a real bodea manifest
     * 2026-08-23, after the boolean-only declaration had every project
     * load warning "is_active must be boolean" three times per view.
     * Consumers check truthiness, which both shapes satisfy.
     */
    is_active: boolean | number;
}

// ==========================================================
// Aggregated Structure
// ==========================================================

/**
 * Complete Commerce store hierarchy fetched from REST API.
 * Contains all websites, store groups, and store views.
 */
export interface CommerceStoreStructure {
    /** All websites in the Commerce instance */
    websites: CommerceWebsite[];

    /** All store groups across all websites */
    storeGroups: CommerceStoreGroup[];

    /** All store views across all store groups */
    storeViews: CommerceStoreView[];
}

// ==========================================================
// Discovery Service Types
// ==========================================================

/**
 * Parameters for store discovery — dispatches to PaaS or ACCS path.
 */
export interface StoreDiscoveryParams {
    /** Commerce backend type determines auth strategy */
    backendType: 'paas' | 'accs';

    /** Base URL for the Commerce instance (e.g., 'https://mystore.com') */
    baseUrl: string;

    /** PaaS only: admin username for token authentication */
    username?: string;

    /** PaaS only: admin password for token authentication */
    password?: string;

    /** ACCS only: IMS access token (for discovery service authentication) */
    imsToken?: string;

    /** ACCS only: Full GraphQL endpoint URL (discovery service extracts tenant ID) */
    accsGraphqlEndpoint?: string;

    /** ACCS only: Discovery service URL (App Builder action) */
    discoveryServiceUrl?: string;
}

/**
 * Discriminated union result from store discovery.
 * Success contains the full hierarchy; failure contains an error message.
 */
export type StoreDiscoveryResult =
    | { success: true; data: CommerceStoreStructure }
    /** `error` is for the SC; the raw words, when there are any, are in `agentDetail` and the log. */
    | { success: false; error: PlainText; agentDetail?: string };

// ==========================================================
// Store View Product Check (EDS-46)
// ==========================================================

/** The three codes that name one store view, as Catalog Service headers read them. */
export interface StoreViewCodes {
    websiteCode: string;
    storeCode: string;
    storeViewCode: string;
}

/**
 * What an anonymous Catalog Service search found for one store view.
 *
 * - `found` — at least one product a guest can see
 * - `none` — the search ran and returned no products
 * - `no-index` — the scope has no search index, so a guest sees nothing
 * - `unknown` — the check could not answer (not ACCS, no endpoint, timeout,
 *   network or HTTP error). Never shown as a claim.
 */
export type StoreViewProducts = 'found' | 'none' | 'no-index' | 'unknown';

/**
 * The one sentence both surfaces say when a store view will show guests nothing:
 * the store pickers (wizard and Configure) and `create_project`'s answer.
 */
export const NO_GUEST_PRODUCTS_WARNING = "Guests won't see any products in this store view.";

/** Whether a check's answer is one that warrants the warning. `unknown` never does. */
export function warnsOfNoProducts(verdict: StoreViewProducts | undefined): boolean {
    return verdict === 'none' || verdict === 'no-index';
}
