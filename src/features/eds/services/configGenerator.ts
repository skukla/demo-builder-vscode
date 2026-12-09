/**
 * Config Generator for EDS Storefronts
 *
 * Generates config.json content for EDS storefronts using a bundled template.
 * This is the single source of truth for config.json generation, used by both
 * project creation and EDS Reset operations. What a project says the config
 * should carry (its params) is read in `storefrontConfigParams.ts`; this file
 * renders those params into config.json.
 *
 * ## Generation Timeline (EDS Projects)
 *
 * When a mesh component is included, config.json must be generated AFTER mesh deployment
 * because it requires the mesh endpoint. When no mesh is included, config generation uses
 * direct backend endpoints instead.
 *
 * 1. **StorefrontSetupStep (preflight)**: Creates repo, fstab.yaml, content (no mesh needed)
 * 2. **executor Phase 3**: Deploys mesh (if included) → the keyed mesh entry endpoint
 * 3. **executor Phase 4**: Generates config.json with mesh endpoint OR direct backend endpoints
 * 4. **executor Phase 5**: Syncs config.json to GitHub and publishes to CDN
 *
 * @module features/eds/services/configGenerator
 */

import configTemplate from '../config/config-template.json';
import { applyStoreAnalytics, type StoreAnalytics } from './storeAnalytics';
import { agentDetailOf, thenKnownCause } from '@/core/utils/failureSentence';
import { plain, type PlainText } from '@/core/utils/plainText';
import componentsConfig from '@/features/components/config/components.json';
import { resolveStorefrontForProject } from '@/features/components/services/storefrontResolver';
import { buildConfigGeneratorParams } from '@/features/eds/services/storefrontConfigParams';
import type { Project } from '@/types/base';
import type { DemoPackage } from '@/types/demoPackages';
import type { Logger } from '@/types/logger';

// ==========================================================
// Types
// ==========================================================

/**
 * Backend environment type for config.json generation.
 * Different environments require different headers in the config.
 *
 * - **paas**: Adobe Commerce PaaS - requires x-api-key, Magento-Environment-Id headers
 * - **accs**: Adobe Commerce Cloud Services - store codes only, no API key headers
 * - **aco**: Adobe Commerce Optimizer - AC-View-ID, AC-Price-Book-ID placeholders
 */
export type EnvironmentType = 'paas' | 'accs' | 'aco';

/**
 * Parameters for config.json generation
 */
export interface ConfigGeneratorParams {
    /** GitHub owner/org for the user's repo */
    githubOwner: string;
    /** Repository name */
    repoName: string;
    /** DA.live organization */
    daLiveOrg: string;
    /** DA.live site name */
    daLiveSite: string;
    /** Backend environment type (paas, accs, aco) - defaults to 'paas' for backward compatibility */
    environmentType?: EnvironmentType;
    /** Commerce GraphQL endpoint (mesh or direct) */
    commerceEndpoint?: string;
    /** Catalog Service endpoint */
    catalogServiceEndpoint?: string;
    /** Commerce API key (PaaS only) */
    commerceApiKey?: string;
    /** Commerce environment ID (PaaS only) */
    commerceEnvironmentId?: string;
    /** Store view code */
    storeViewCode?: string;
    /** Store code */
    storeCode?: string;
    /** Website code */
    websiteCode?: string;
    /** Customer group hash */
    customerGroup?: string;
    /** Whether AEM Assets integration is enabled */
    aemAssetsEnabled?: boolean;
    /** Selected addon IDs (e.g., ['adobe-commerce-aco']) */
    selectedAddons?: string[];
    /** Selected demo package ID (e.g., 'b2b') - drives package-level configFlags */
    selectedPackage?: string;
    /** The project's storefront row when it was built on an added demo; its flags win over the catalog's. */
    demo?: Project['demo'];
    /** The catalog; injectable for tests, defaults to the bundled one. */
    packages?: readonly DemoPackage[];
    /** The store the codes name, for config.json's analytics (EDS-123); the template's where absent. */
    analytics?: StoreAnalytics;
}

/**
 * Result of config.json generation
 */
export interface ConfigGeneratorResult {
    success: boolean;
    content?: string;
    /** What failed, for the SC; the raw words are in `agentDetail` and the log. */
    error?: PlainText;
    agentDetail?: string;
}

// ==========================================================
// Functions
// ==========================================================

/**
 * Header configuration structure for config.json
 */
interface ConfigHeaders {
    all?: Record<string, string>;
    cs?: Record<string, string>;
}

/**
 * Generate Commerce headers based on environment type.
 *
 * Different Adobe Commerce environments require different headers:
 * - **PaaS**: Full authentication headers (x-api-key, Magento-Environment-Id, store codes)
 * - **ACCS**: Store codes only (no API key headers required)
 * - **ACO**: Commerce Optimizer headers (AC-View-ID, AC-Price-Book-ID placeholders)
 *
 * @param params - Configuration parameters including environment type. Partial
 *   because only optional fields are read, so a caller holding just a store scope
 *   (the store-view product check) need not invent a repository.
 * @returns Headers object to inject into config.json
 */
export function generateHeaders(params: Partial<ConfigGeneratorParams>): ConfigHeaders {
    const storeViewCode = params.storeViewCode || 'default';
    const storeCode = params.storeCode || 'default';
    const websiteCode = params.websiteCode || 'base';
    const customerGroup = params.customerGroup || '';

    // Base headers - common store code for all environments
    const baseHeaders: ConfigHeaders = {
        all: {
            Store: storeViewCode,
        },
    };

    const environmentType = params.environmentType || 'paas';

    switch (environmentType) {
        case 'aco':
            // Adobe Commerce Optimizer - ACO-specific headers with placeholders
            return {
                ...baseHeaders,
                cs: {
                    'AC-View-ID': '{{AC_VIEW_ID}}',
                    'AC-Price-Book-ID': '{{AC_PRICE_BOOK_ID}}',
                },
            };

        case 'accs':
            // Adobe Commerce Cloud Services - store codes only, no API key
            return {
                ...baseHeaders,
                cs: {
                    'Magento-Customer-Group': customerGroup,
                    'Magento-Store-Code': storeCode,
                    'Magento-Store-View-Code': storeViewCode,
                    'Magento-Website-Code': websiteCode,
                },
            };

        case 'paas':
        default:
            // Adobe Commerce PaaS - full authentication headers
            return {
                ...baseHeaders,
                cs: {
                    'Magento-Customer-Group': customerGroup,
                    'Magento-Store-Code': storeCode,
                    'Magento-Store-View-Code': storeViewCode,
                    'Magento-Website-Code': websiteCode,
                    'x-api-key': params.commerceApiKey || '',
                    'Magento-Environment-Id': params.commerceEnvironmentId || '',
                },
            };
    }
}

/**
 * Merge a set of data-driven config flags into config.public.default.
 *
 * The single primitive behind both addon- and package-scoped flag injection:
 * each source resolves its own `configFlags` object, then this applies it.
 * No-op when there are no flags or the target object is absent.
 *
 * @param config - The config object being built
 * @param flags - The flags to merge (from an addon or package definition)
 * @param source - Human-readable origin for the debug log (e.g. "addon: x")
 * @param logger - Logger instance
 */
function injectConfigFlags(
    config: Record<string, Record<string, Record<string, unknown>>>,
    flags: Record<string, boolean> | undefined,
    source: string,
    logger: Logger,
): void {
    if (flags && config.public?.default) {
        Object.assign(config.public.default, flags);
        logger.debug(`[ConfigGenerator] Injected config flags from ${source}`);
    }
}

/**
 * Inject addon-specific config flags into the config object.
 *
 * Reads configFlags from components.json addon definitions. This is data-driven
 * — any addon with a `configuration.configFlags` object will have its flags
 * injected into config.public.default.
 */
function injectAddonConfigFlags(
    config: Record<string, Record<string, Record<string, unknown>>>,
    selectedAddons: string[],
    logger: Logger,
): void {
    const addonsConfig = (componentsConfig as Record<string, unknown>).addons as
        | Record<string, { configuration?: { configFlags?: Record<string, boolean> } }>
        | undefined;

    if (!addonsConfig) {
        return;
    }

    for (const addonId of selectedAddons) {
        injectConfigFlags(
            config,
            addonsConfig[addonId]?.configuration?.configFlags,
            `addon: ${addonId}`,
            logger,
        );
    }
}

/**
 * Inject demo-package-specific config flags into the config object.
 *
 * Reads configFlags from the project's package — its own row first, the
 * catalog second. This is data-driven — any package with a `configFlags`
 * object will have its flags injected into config.public.default. The B2B
 * package uses this to set commerce-b2b-enabled / commerce-companies-enabled,
 * which gate the auth/permissions event the commerce-account-nav block depends on.
 */
function injectPackageConfigFlags(
    config: Record<string, Record<string, Record<string, unknown>>>,
    params: ConfigGeneratorParams,
    logger: Logger,
): void {
    const resolved = resolveStorefrontForProject(
        { selectedPackage: params.selectedPackage, demo: params.demo },
        params.packages,
    );
    const label = `package: ${resolved?.package.id ?? params.selectedPackage}`;
    injectConfigFlags(config, resolved?.package.configFlags, label, logger);
}

/**
 * Generate config.json content for EDS storefront
 *
 * Uses a bundled template and replaces placeholders with the project's
 * actual configuration values. This is the single source of truth for
 * config.json generation, used by both project creation and EDS Reset.
 *
 * @param params - Configuration parameters to inject
 * @param logger - Logger instance
 * @returns Generation result with content or error
 */
export function generateConfigJson(
    params: ConfigGeneratorParams,
    logger: Logger,
): ConfigGeneratorResult {
    try {
        const environmentType = params.environmentType || 'paas';
        logger.debug(
            `[ConfigGenerator] Generating config.json from bundled template (env: ${environmentType})`,
        );

        // Deep clone the template to avoid mutating the imported object
        const config = JSON.parse(JSON.stringify(configTemplate));

        // Determine commerce endpoints based on environment type
        // PaaS has both commerce-core-endpoint (catalog service) and commerce-endpoint (mesh)
        // ACCS/ACO have commerce-endpoint only
        const commerceEndpoint = params.commerceEndpoint || '';
        const catalogServiceEndpoint =
            environmentType === 'paas'
                ? params.catalogServiceEndpoint || commerceEndpoint
                : commerceEndpoint;

        // Replace placeholders throughout the config.
        //
        // EXACTLY the placeholders config-template.json contains. Seven more
        // lived here — the store scope ({STORE_VIEW_CODE}, {STORE_CODE},
        // {WEBSITE_CODE}, {COMMERCE_API_KEY}, {COMMERCE_ENVIRONMENT_ID},
        // {CUSTOMER_GROUP}) and {DOMAIN} — and none of those tokens appears in
        // the template or anywhere else in the repo, so each was a no-op
        // split/join carrying a SECOND copy of generateHeaders' defaults.
        // The store scope reaches config.json through generateHeaders, which
        // owns those defaults; the domain reaches it as the {ORG}/{REPO} pair
        // already substituted into analytics.store-url.
        //
        // Note: {ORG} and {REPO} are used in analytics.store-url, robots.txt, and sidekick plugin URLs.
        // Site-level config (code, content, folders, cdn) lives in fstab.yaml, not config.json.
        const replacements: Record<string, string> = {
            '{ORG}': params.githubOwner,
            '{REPO}': params.repoName,
            '{COMMERCE_ENDPOINT}': commerceEndpoint,
            '{CS_ENDPOINT}': catalogServiceEndpoint,
            '{AEM_ASSETS_ENABLED}': params.aemAssetsEnabled ? 'true' : 'false',
        };

        // Convert to string, replace all placeholders, parse back.
        // Placeholders sit INSIDE JSON string literals, so each value must be
        // JSON-string-escaped before substitution — otherwise a value containing
        // a quote, backslash, or newline would corrupt the JSON and fail the parse
        // below. JSON.stringify(value).slice(1, -1) yields the escaped inner text
        // without the surrounding quotes.
        let configStr = JSON.stringify(config, null, 2);
        for (const [placeholder, value] of Object.entries(replacements)) {
            const escaped = JSON.stringify(value).slice(1, -1);
            configStr = configStr.split(placeholder).join(escaped);
        }

        // Parse back to object to handle special conversions
        const finalConfig = JSON.parse(configStr);

        // Generate environment-specific headers
        const headers = generateHeaders(params);

        // Inject dynamically generated headers into public.default.headers
        if (finalConfig.public?.default) {
            finalConfig.public.default.headers = headers;

            // Convert commerce-assets-enabled from string to boolean
            const assetsEnabled = finalConfig.public.default['commerce-assets-enabled'];
            if (assetsEnabled === 'true') {
                finalConfig.public.default['commerce-assets-enabled'] = true;
            } else {
                // Set to false explicitly - storefront code expects this property to exist
                finalConfig.public.default['commerce-assets-enabled'] = false;
            }

            applyStoreAnalytics(finalConfig.public.default.analytics, params.analytics);
            // Note: commerce-core-endpoint is preserved for ALL environment types,
            // even when it equals commerce-endpoint. The storefront uses its existence
            // to route cs headers (Magento-Website-Code, etc.) to catalog queries.
        }

        // Inject addon-specific config flags
        if (params.selectedAddons?.length) {
            injectAddonConfigFlags(finalConfig, params.selectedAddons, logger);
        }

        // Inject demo-package-specific config flags (e.g., B2B flags)
        if (params.selectedPackage || params.demo) {
            injectPackageConfigFlags(finalConfig, params, logger);
        }

        // Serialize with proper formatting
        const configContent = JSON.stringify(finalConfig, null, 2);

        logger.info(
            `[ConfigGenerator] Successfully generated config.json (env: ${environmentType})`,
        );
        logger.debug(`[ConfigGenerator] Config size: ${configContent.length} bytes`);

        return { success: true, content: configContent };
    } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        logger.error(`[ConfigGenerator] Failed to generate config.json: ${message}`);
        return {
            success: false,
            error: thenKnownCause(plain("The storefront's settings (config.json) couldn't be built."), error),
            ...agentDetailOf(error),
        };
    }
}

/**
 * Render config.json for a project that already exists.
 *
 * EDS Reset and storefront republish both regenerate a live storefront's
 * config.json from the saved project, and the two must never render from
 * different params. This is the one call they share: the params come from
 * {@link buildConfigGeneratorParams}, the render from {@link generateConfigJson}.
 *
 * @param project - The saved project whose storefront is being regenerated
 * @param logger - Logger instance
 * @returns Generation result with content or error
 */
export function generateProjectConfigJson(
    project: Project,
    logger: Logger,
): ConfigGeneratorResult {
    return generateConfigJson(buildConfigGeneratorParams(project), logger);
}
