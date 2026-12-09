/**
 * Storefront Staleness Detector
 *
 * Detects changes in EDS storefront configuration that require republishing config.json.
 * Simplified version - no class needed since operations are synchronous string comparisons.
 *
 * @module features/eds/services/storefront/storefrontStalenessDetector
 */

import {
    PAAS_GRAPHQL_ENDPOINT,
    PAAS_CATALOG_SERVICE_ENDPOINT,
    PAAS_ENVIRONMENT_ID,
    PAAS_STORE_VIEW_CODE,
    PAAS_STORE_CODE,
    PAAS_WEBSITE_CODE,
    PAAS_CUSTOMER_GROUP,
    CATALOG_API_KEY,
    ACCS_GRAPHQL_ENDPOINT,
    ACCS_WEBSITE_CODE,
    ACCS_STORE_CODE,
    ACCS_STORE_VIEW_CODE,
    ACCS_CUSTOMER_GROUP,
} from '@/core/config/envVarKeys';
import { getLogger } from '@/core/logging/debugLogger';
import { normalizeIfUrl } from '@/core/validation/Validator';
import { mergeComponentConfigs } from '@/features/eds/services/storefrontConfigParams';
import type { Project } from '@/types/base';
import { isEdsProject } from '@/types/typeGuards';

// ==========================================================
// Types
// ==========================================================

/**
 * Storefront state tracking (published configuration)
 */
export interface StorefrontState {
    envVars: Record<string, string>;
    lastPublished: Date | null;
}

/**
 * Detected changes requiring storefront republish
 */
export interface StorefrontChanges {
    hasChanges: boolean;
    changedEnvVars: string[];
}

// ==========================================================
// Constants
// ==========================================================

/**
 * Environment variables that affect config.json generation.
 * Changes to these require republishing the storefront config.
 *
 * Both backend namespaces are tracked: PaaS projects store the codes under the
 * ADOBE_COMMERCE_* keys, ACCS projects (the default Commerce demos) under the
 * ACCS_* keys. configGenerator reads whichever set matches the backend, so a
 * change to either must mark the storefront stale and prompt a republish.
 */
const STOREFRONT_CONFIG_ENV_VARS = [
    // PaaS backend config
    //
    // The two endpoints were MISSING here until 2026-08-04 while configGenerator
    // read both on the PaaS path — so changing either changed what config.json
    // would contain, the storefront was never marked stale, no republish was
    // prompted, and the deployed site kept querying the old backend. Nothing
    // errored. The ACCS arm was complete, which is why the common path hid it.
    // `storefrontStalenessDetector-generatorCoupling.test.ts` now fails when the
    // generator reads a key this list does not watch.
    PAAS_GRAPHQL_ENDPOINT,
    PAAS_CATALOG_SERVICE_ENDPOINT,
    PAAS_ENVIRONMENT_ID,
    CATALOG_API_KEY,
    PAAS_STORE_VIEW_CODE,
    PAAS_STORE_CODE,
    PAAS_WEBSITE_CODE,
    PAAS_CUSTOMER_GROUP,
    // ACCS backend config
    ACCS_GRAPHQL_ENDPOINT,
    ACCS_WEBSITE_CODE,
    ACCS_STORE_CODE,
    ACCS_STORE_VIEW_CODE,
    ACCS_CUSTOMER_GROUP,
    'AEM_ASSETS_ENABLED',
];

// ==========================================================
// Functions
// ==========================================================

/**
 * Every component's config as ONE lookup, merged exactly as config.json is
 * generated from it: the backend owns the Commerce store scope, so a stale copy
 * on the mesh never wins (storefrontConfigParams mergeComponentConfigs).
 *
 * Until 2026-10-09 this file had its own merge, last component wins. On a project
 * whose mesh still carried an old copy of the store scope, a website change on the
 * backend then read as "no change" here while config.json would have shipped it,
 * so the republish prompt never came: the 2026-08-10 empty-PDP failure, by another
 * door. Both the comparison and the recording read this one merge.
 */
function mergedForStorefront(
    project: Project,
    componentConfigs: Record<string, unknown>,
): Record<string, unknown> {
    // A component whose config is missing or scalar contributes nothing, as before.
    const objects: Parameters<typeof mergeComponentConfigs>[0] = {};
    for (const [componentId, config] of Object.entries(componentConfigs)) {
        if (config && typeof config === 'object') {
            objects[componentId] = config as Record<string, string | boolean | number | undefined>;
        }
    }
    return mergeComponentConfigs(objects, undefined, project.componentSelections?.backend);
}

/**
 * Get storefront-related environment variables from component config
 */
export function getStorefrontEnvVars(
    componentConfig: Record<string, unknown>,
): Record<string, string> {
    const result: Record<string, string> = {};

    // No `key in componentConfig` pre-check: an absent key reads as undefined,
    // which the null/undefined test below already rejects. The two guards could
    // never disagree, so the outer one decided nothing.
    for (const key of STOREFRONT_CONFIG_ENV_VARS) {
        const value = componentConfig[key];
        if (value !== undefined && value !== null) {
            result[key] = String(value);
        }
    }

    return result;
}

/**
 * Get current storefront state from project
 */
export function getCurrentStorefrontState(project: Project): StorefrontState | null {
    if (!project.edsStorefrontState) {
        return null;
    }

    return {
        envVars: project.edsStorefrontState.envVars || {},
        lastPublished: project.edsStorefrontState.lastPublished
            ? new Date(project.edsStorefrontState.lastPublished)
            : null,
    };
}

/**
 * Detect if storefront configuration has changed since last publish
 *
 * Requires edsStorefrontState to be initialized (set during initial publish).
 * Projects without state won't trigger staleness detection.
 */
export function detectStorefrontChanges(
    project: Project,
    newComponentConfigs: Record<string, unknown>,
): StorefrontChanges {
    const logger = getLogger();

    // Check if this is an EDS project
    if (!isEdsProject(project)) {
        return { hasChanges: false, changedEnvVars: [] };
    }

    // Get current published state - required for comparison
    const currentState = getCurrentStorefrontState(project);
    if (!currentState) {
        logger.debug('[Storefront Staleness] No edsStorefrontState - skipping detection');
        return { hasChanges: false, changedEnvVars: [] };
    }

    // Merge ALL new componentConfigs for cross-boundary values
    const newEnvVars = getStorefrontEnvVars(mergedForStorefront(project, newComponentConfigs));

    // Compare each storefront env var
    const changedEnvVars: string[] = [];
    for (const key of STOREFRONT_CONFIG_ENV_VARS) {
        // A `.env` file is written without a URL's trailing slash, and the mesh's settings are read back
        // from one, so an address typed with one is the same address (EDS-76).
        const oldValue = normalizeIfUrl(currentState.envVars[key] || '');
        const newValue = normalizeIfUrl(newEnvVars[key] || '');

        // Names only, in the line below: one of these is an API key.
        if (oldValue !== newValue) changedEnvVars.push(key);
    }

    const hasChanges = changedEnvVars.length > 0;

    if (hasChanges) {
        logger.debug(
            `[Storefront Staleness] Detected ${changedEnvVars.length} changed env vars:`,
            changedEnvVars,
        );
    } else {
        logger.debug('[Storefront Staleness] No storefront-relevant env vars changed');
    }

    return { hasChanges, changedEnvVars };
}

/**
 * Record what was ACTUALLY published, so staleness stays detectable.
 *
 * ⚠️ Pass the configs the published `config.json` was GENERATED FROM — captured
 * before the push — never `project.componentConfigs` read at call time.
 *
 * Why: this state is the only baseline `detectStorefrontChanges` compares
 * against. If it records the project's current values rather than the published
 * ones, the detector compares a value to itself, finds no change, and the
 * storefront can never be reported stale again — no prompt, no republish, no
 * badge. It fails silent and permanent.
 *
 * That happened on 2026-08-10. `storefrontRepublishService` generated from
 * `project.componentConfigs` at step 2, spent ~4s pushing to GitHub and the CDN,
 * then read `project.componentConfigs` AGAIN at step 5 — by which time a
 * concurrent Configure save had reassigned it (`configure.ts`,
 * `project.componentConfigs = sanitizedConfigs`). The old Commerce scope went to
 * the CDN; the new one was recorded as published. The storefront then queried a
 * website with no products, every PDP rendered an empty block, and nothing in
 * the UI could detect it.
 *
 * @param project - The project to update
 * @param publishedComponentConfigs - Snapshot of the configs used to GENERATE
 *   the config.json that was just published
 */
export function updateStorefrontState(
    project: Project,
    publishedComponentConfigs: Record<string, unknown>,
): void {
    // Merge all configs for cross-boundary values
    const envVars = getStorefrontEnvVars(mergedForStorefront(project, publishedComponentConfigs));

    project.edsStorefrontState = {
        envVars,
        lastPublished: new Date().toISOString(),
        userDeclinedUpdate: undefined,
        declinedAt: undefined,
    };
}

/**
 * What the storefront is right after a publish: `stale` when the project's settings changed while it
 * ran, since the live site has the ones it started with (EDS-76).
 *
 * @param project - the project, its published settings just recorded ({@link updateStorefrontState})
 */
export function statusAfterPublish(project: Project): 'published' | 'stale' {
    return detectStorefrontChanges(project, project.componentConfigs ?? {}).hasChanges ? 'stale' : 'published';
}

// Note: isEdsProject is imported from @/types/typeGuards (single source of truth)
// Re-exported from this module for convenience
