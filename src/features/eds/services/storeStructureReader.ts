/**
 * Headless store-structure read.
 *
 * The core behind the `get_store_structure` MCP tool. Answers "what websites,
 * stores and store views exist on this project's Commerce instance, and does
 * the scope the project is configured for actually resolve against them?"
 *
 * The wizard asks the same question through `handleDiscoverStoreStructure`, but
 * it builds its request from webview form fields the user is still typing. This
 * path has no form: every input comes from the saved project, so an agent gets
 * the structure for the project as it stands on disk.
 *
 * Read-only by construction — it issues one discovery request and creates
 * nothing.
 *
 * @module features/eds/services/storeStructureReader
 */

import { selectDiscoveryService } from './accsDiscoveryConfig';
import { discoverStoreStructure } from './commerceStoreDiscovery';
import { extractConfigParams } from './storefrontConfigParams';
import {
    ACCS_GRAPHQL_ENDPOINT,
    PAAS_URL,
} from '@/core/config/envVarKeys';
import { plain, type PlainText } from '@/core/utils/plainText';
import { validateURL } from '@/core/validation/URLValidator';
import {
    resolvePaasAdminPair,
    type CommercePairDeps,
    type SecretReader,
} from '@/features/components/services/commerceCredentialStore';
import { lookupComponentConfigValue } from '@/features/components/services/envVarHelpers';
import type { Project } from '@/types/base';
import type { CommerceStoreStructure, StoreDiscoveryParams } from '@/types/commerceStore';

/** Whether a configured scope code was found in the discovered structure. */
export type ScopeResolution = 'ok' | 'missing' | 'not-configured';

/** The scope the project is configured for, and whether each part resolves. */
export interface StoreScopeReport {
    configured: {
        websiteCode?: string;
        storeCode?: string;
        storeViewCode?: string;
    };
    resolution: {
        websiteCode: ScopeResolution;
        storeCode: ScopeResolution;
        storeViewCode: ScopeResolution;
    };
}

/** Everything the tool returns on success. */
export interface StoreStructureReport extends StoreScopeReport, CommerceStoreStructure {
    backendType: 'paas' | 'accs';
}

/** Success carries the report; failure carries a message the caller can surface. */
export type StoreStructureOutcome =
    | { success: true; data: StoreStructureReport }
    | { success: false; error: PlainText; agentDetail?: string; authRequired?: boolean };

/**
 * Reduce a full URL to its origin, rejecting anything that fails the SSRF guard.
 *
 * Discovery only ever needs the origin; taking it here (rather than passing a
 * full GraphQL URL through) keeps the request identical to the wizard's.
 */
function toSafeOrigin(rawUrl: string | undefined): string | undefined {
    if (!rawUrl) return undefined;
    let parsed: URL;
    try {
        parsed = new URL(rawUrl);
    } catch {
        return undefined;
    }
    // The protocol check lives in validateURL below and nowhere else. A second
    // copy here read the same allowlist off a different value, and could only
    // ever agree with it: the origin is built from `parsed.protocol`, so a
    // scheme this line rejected was a scheme validateURL rejected too.
    const origin = `${parsed.protocol}//${parsed.host}`;
    try {
        validateURL(origin, ['http', 'https']);
    } catch {
        return undefined;
    }
    return origin;
}

/** A request builder either produced params, or the reason it could not. */
type RequestFailure = { error: PlainText; authRequired?: boolean };
type DiscoveryRequest = StoreDiscoveryParams | RequestFailure;

/**
 * Build the PaaS discovery request from the project's saved admin credentials.
 */
async function buildPaasRequest(
    configs: Record<string, Record<string, string | boolean | number | undefined>>,
    deps: CommercePairDeps,
): Promise<DiscoveryRequest> {
    const baseUrl = toSafeOrigin(lookupComponentConfigValue(configs, PAAS_URL));
    if (!baseUrl) {
        return { error: plain('Project has no usable Commerce URL configured.') };
    }

    const pair = await resolvePaasAdminPair(deps, configs);
    if (!pair) {
        return {
            error: plain('Project has no Commerce admin credentials saved. Add them in Configure → Connection, then retry.'),
        };
    }

    return { backendType: 'paas', baseUrl, ...pair };
}

/**
 * Build the ACCS discovery request, which proxies through a configured
 * discovery service and authenticates with the caller's IMS token.
 */
function buildAccsRequest(
    configs: Record<string, Record<string, string | boolean | number | undefined>>,
    orgId: string | undefined,
    imsToken: string | undefined,
): DiscoveryRequest {
    const accsEndpoint = lookupComponentConfigValue(configs, ACCS_GRAPHQL_ENDPOINT);
    const baseUrl = toSafeOrigin(accsEndpoint);
    if (!baseUrl || !accsEndpoint) {
        return { error: plain('Project has no usable ACCS GraphQL endpoint configured.') };
    }

    if (!imsToken) {
        return { error: plain('Adobe sign-in required to read store structure.'), authRequired: true };
    }

    const selection = selectDiscoveryService(orgId);
    if (!selection.ok) {
        return {
            error:
                selection.reason === 'none-configured'
                    ? plain('No ACCS discovery service is configured, so store structure cannot be read.')
                    : plain('The configured ACCS discovery service URL is not a valid HTTPS URL.'),
        };
    }

    return {
        backendType: 'accs',
        baseUrl,
        accsGraphqlEndpoint: accsEndpoint,
        imsToken,
        discoveryServiceUrl: selection.serviceUrl,
    };
}

/** Classify one configured code against the codes that actually exist. */
function resolveCode(configured: string | undefined, available: string[]): ScopeResolution {
    if (!configured) return 'not-configured';
    return available.includes(configured) ? 'ok' : 'missing';
}

/**
 * Compare the project's configured scope against the discovered structure.
 *
 * This is the part an agent cannot get anywhere else: a project can point at a
 * website or store view that no longer exists (or never did), and every
 * downstream symptom — empty PDPs, empty catalogs — looks like something else.
 */
function buildScopeReport(project: Project, structure: CommerceStoreStructure): StoreScopeReport {
    const params = extractConfigParams(project);
    const configured = {
        websiteCode: params.websiteCode || undefined,
        storeCode: params.storeCode || undefined,
        storeViewCode: params.storeViewCode || undefined,
    };

    return {
        configured,
        resolution: {
            websiteCode: resolveCode(
                configured.websiteCode,
                structure.websites.map((w) => w.code),
            ),
            storeCode: resolveCode(
                configured.storeCode,
                structure.storeGroups.map((g) => g.code),
            ),
            storeViewCode: resolveCode(
                configured.storeViewCode,
                structure.storeViews.map((v) => v.code),
            ),
        },
    };
}

/**
 * Read an ACCS instance's store list before a project exists, for a creation that has no
 * saved one (EDS-123): config.json's analytics names the store from it. The same request
 * `readStoreStructure` makes for a saved ACCS project, and as read-only.
 *
 * @param accsEndpoint - the ACCS GraphQL endpoint the creation records
 * @param orgId - the Adobe organization, which picks the discovery service
 * @param imsToken - the caller's IMS token
 * @returns the store list, or why it could not be read
 */
export async function readAccsStoreList(
    accsEndpoint: string,
    orgId: string | undefined,
    imsToken: string | undefined,
): Promise<{ success: true; data: CommerceStoreStructure } | { success: false; error: PlainText }> {
    const request = buildAccsRequest({ backend: { [ACCS_GRAPHQL_ENDPOINT]: accsEndpoint } }, orgId, imsToken);
    if ('error' in request) return { success: false, error: request.error };
    const result = await discoverStoreStructure(request);
    return result.success ? { success: true, data: result.data } : { success: false, error: result.error };
}

/**
 * Read the project's Commerce store structure and check its configured scope.
 *
 * @param project - The project whose Commerce backend to inspect
 * @param options - `imsToken` is required for ACCS projects, ignored for PaaS
 * @returns The structure plus a scope report, or why the read was not possible
 */
export async function readStoreStructure(
    project: Project,
    options: { imsToken?: string; secrets?: SecretReader } = {},
): Promise<StoreStructureOutcome> {
    const environmentType = extractConfigParams(project).environmentType;
    if (environmentType !== 'paas' && environmentType !== 'accs') {
        return {
            success: false,
            error: plain("This project's Commerce backend has no websites or store views to read."),
            agentDetail: `Store structure is not available for a ${environmentType ?? 'unknown'} backend.`,
        };
    }

    const configs = (project.componentConfigs ?? {}) as Record<
        string,
        Record<string, string | boolean | number | undefined>
    >;

    const request =
        environmentType === 'paas'
            ? await buildPaasRequest(configs, {
                  ...(options.secrets ? { secrets: options.secrets } : {}),
                  ...(project.path ? { projectId: project.path } : {}),
              })
            : buildAccsRequest(configs, project.adobe?.organization, options.imsToken);

    if ('error' in request) {
        return { success: false, error: request.error, authRequired: request.authRequired };
    }

    const result = await discoverStoreStructure(request);
    if (!result.success) return result;

    return {
        success: true,
        data: {
            backendType: environmentType,
            ...result.data,
            ...buildScopeReport(project, result.data),
        },
    };
}
