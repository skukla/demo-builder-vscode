/**
 * Commerce Store Discovery Service
 *
 * Fetches store hierarchy (websites, store groups, store views) from the
 * Commerce REST API. Supports both PaaS (admin token auth) and ACCS
 * (IMS OAuth auth) backends.
 *
 * Uses native fetch() + AbortSignal.timeout() — same pattern as
 * edsHandlers.ts ACCS validation.
 *
 * @module features/eds/services/commerceStoreDiscovery
 */

import { getLogger } from '@/core/logging/debugLogger';
import { agentDetailOf, rawWords } from '@/core/utils/failureSentence';
import { plain, PlainError, plainOf, type PlainText } from '@/core/utils/plainText';
import { TIMEOUTS } from '@/core/utils/timeoutConfig';
import { validateURL } from '@/core/validation/URLValidator';
import { normalizeUrl } from '@/core/validation/Validator';
import type {
    CommerceStoreStructure,
    CommerceWebsite,
    CommerceStoreGroup,
    CommerceStoreView,
    StoreDiscoveryParams,
    StoreDiscoveryResult,
} from '@/types/commerceStore';

// ==========================================================
// PaaS Authentication
// ==========================================================

/**
 * Obtain an admin Bearer token from PaaS Commerce.
 *
 * POST /rest/V1/integration/admin/token
 * Body: { "username": "...", "password": "..." }
 * Returns: plain-text token string (JSON-encoded)
 */
export async function getAdminToken(
    baseUrl: string,
    username: string,
    password: string,
): Promise<string> {
    const url = `${normalizeUrl(baseUrl)}/rest/V1/integration/admin/token`;

    const response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password }),
        signal: AbortSignal.timeout(TIMEOUTS.NORMAL),
    });

    if (!response.ok) {
        if (response.status === 401) {
            throw new PlainError(plain('Invalid admin credentials. Check username and password.'));
        }
        throw new PlainError(
            plain("Couldn't sign in to Commerce as an admin."),
            `Admin token request failed: ${response.status} ${response.statusText}`,
        );
    }

    // Response is a JSON-encoded string (e.g., "abc123token")
    const token = await response.json();
    if (typeof token !== 'string' || !token) {
        throw new PlainError(plain('Unexpected token format from Commerce API'));
    }

    return token;
}

// ==========================================================
// Store Structure Fetching
// ==========================================================

/** A store read that Commerce or the discovery service refused; the status stays in the log. */
const COULDNT_READ_STORES = plain("Couldn't read the websites and store views from Commerce.");

/**
 * Fetch a single store API resource with the given headers.
 */
async function fetchStoreResource<T>(url: string, headers: Record<string, string>): Promise<T> {
    const response = await fetch(url, {
        method: 'GET',
        headers,
        signal: AbortSignal.timeout(TIMEOUTS.NORMAL),
    });

    if (!response.ok) {
        if (response.status === 401 || response.status === 403) {
            throw new PlainError(
                plain('Access denied. Your credentials may lack Commerce access permissions.'),
                `Access denied (${response.status}). Your credentials may lack Commerce access permissions.`,
            );
        }
        throw new PlainError(
            COULDNT_READ_STORES,
            `Store API request failed: ${response.status} ${response.statusText}`,
        );
    }

    const data = await response.json();

    // Store endpoints return arrays — reject unexpected shapes
    if (!Array.isArray(data)) {
        throw new PlainError(
            plain("Commerce sent back its websites and store views in a form Demo Builder couldn't read."),
            `Unexpected response format from ${url} (expected array)`,
        );
    }

    return data as T;
}

/**
 * Fetch store structure from PaaS Commerce.
 *
 * Uses Bearer token from getAdminToken().
 * Endpoints: GET /rest/V1/store/websites, /storeGroups, /storeViews
 */
export async function fetchStoreStructurePaas(
    baseUrl: string,
    token: string,
): Promise<CommerceStoreStructure> {
    const base = normalizeUrl(baseUrl);
    const headers = {
        'Authorization': `Bearer ${token}`,
        'Content-Type': 'application/json',
    };

    const [websites, storeGroups, storeViews] = await Promise.all([
        fetchStoreResource<CommerceWebsite[]>(`${base}/rest/V1/store/websites`, headers),
        fetchStoreResource<CommerceStoreGroup[]>(`${base}/rest/V1/store/storeGroups`, headers),
        fetchStoreResource<CommerceStoreView[]>(`${base}/rest/V1/store/storeViews`, headers),
    ]);

    return { websites, storeGroups, storeViews };
}

// ==========================================================
// Discovery Service (ACCS proxy)
// ==========================================================

/**
 * Fetch store structure via an ACCS Discovery Service (App Builder action).
 *
 * The service validates the caller's IMS token, generates its own Commerce
 * token using S2S credentials in the Commerce org, and returns the store
 * structure. This enables cross-org access without sharing credentials.
 *
 * @param serviceUrl - Discovery service action URL
 * @param imsToken - Caller's IMS token for authentication
 * @param accsGraphqlEndpoint - ACCS GraphQL endpoint (passed to service for tenant resolution)
 */
async function fetchViaDiscoveryService(
    serviceUrl: string,
    imsToken: string,
    accsGraphqlEndpoint: string,
): Promise<CommerceStoreStructure> {
    const url = `${normalizeUrl(serviceUrl)}?accsEndpoint=${encodeURIComponent(accsGraphqlEndpoint)}`;

    const response = await fetch(url, {
        method: 'GET',
        headers: {
            'Authorization': `Bearer ${imsToken}`,
            'Content-Type': 'application/json',
        },
        signal: AbortSignal.timeout(TIMEOUTS.NORMAL),
    });

    if (!response.ok) {
        // Capture status + body so the caller can distinguish 401 (token rejected),
        // 403 (caller not authorized — e.g. email-domain allowlist), 5xx (service
        // bug) at log-read time. Without this, the service's own `error` field is
        // surfaced verbatim — which today often reads "Token is invalid or expired"
        // for many distinct underlying causes, making field diagnosis impossible
        // without access to the service's own logs.
        //
        // Format: "<HTTP status> <statusText> — <body.error or stringified body>".
        // The previous behavior is preserved as a substring when body.error is set
        // (callers grepping for the old message keep working).
        const rawBody = await response.text().catch(() => '');
        let parsedError = '';
        try {
            const parsed = JSON.parse(rawBody);
            if (parsed && typeof parsed === 'object') {
                parsedError = (parsed as { error?: string }).error ?? '';
            }
        } catch {
            // Body wasn't JSON — fall through to using rawBody directly
        }
        const detail = parsedError || rawBody || '(empty body)';
        throw new PlainError(
            COULDNT_READ_STORES,
            `${response.status} ${response.statusText} — ${detail}`,
        );
    }

    const body = await response.json() as { success: boolean; data?: CommerceStoreStructure; error?: string };

    if (!body.success || !body.data) {
        throw new PlainError(COULDNT_READ_STORES, body.error || 'Discovery service returned no data');
    }

    return body.data;
}

// ==========================================================
// Orchestrator
// ==========================================================

/**
 * Drop the admin scope from a discovered structure.
 *
 * The admin scope is a consistent ID-0 trio on a real instance — website
 * `0:admin`, group `0:default`, view `0:admin` (measured live, 2026-08-14).
 * It is technically a website and nobody can use it: no storefront, not
 * editable in the backoffice. Filtered HERE, at the seam, so every consumer —
 * dropdowns, counts, the discovery log — sees the same user-real structure;
 * the dropdown used to filter locally while the log counted raw, and the two
 * numbers disagreed in front of the user.
 *
 * Keyed on id 0, not code: the admin GROUP's code is 'default', which collides
 * with the real 'default' store view.
 */
function stripAdminScope(data: CommerceStoreStructure): CommerceStoreStructure {
    return {
        ...data,
        websites: data.websites.filter((website) => Number(website.id) !== 0),
        storeGroups: data.storeGroups.filter((group) => Number(group.id) !== 0),
        storeViews: data.storeViews.filter((view) => Number(view.id) !== 0),
    };
}

/**
 * A read that failed: the sentence the error carries, else `fallback`. The status and body behind it
 * go to the log and to an agent.
 */
function refused(error: unknown, fallback: PlainText): StoreDiscoveryResult {
    const raw = rawWords(error);
    if (raw) getLogger().warn(`[Store Discovery] ${raw}`);
    return { success: false, error: plainOf(error) ?? fallback, ...agentDetailOf(error) };
}

/**
 * Discover store structure from Commerce REST API.
 *
 * Dispatches to PaaS or ACCS path based on backendType.
 * Returns a discriminated union result — success or error.
 */
export async function discoverStoreStructure(
    params: StoreDiscoveryParams,
): Promise<StoreDiscoveryResult> {
    // Validate inputs before network calls (outside try/catch to avoid misclassification)
    if (params.backendType !== 'paas' && params.backendType !== 'accs') {
        return {
            success: false,
            error: plain('Stores can only be read from Commerce as a Cloud Service or Commerce PaaS.'),
            agentDetail: `Unsupported backend type: ${params.backendType}`,
        };
    }

    try {
        validateURL(params.baseUrl, ['https']);
    } catch (error) {
        return refused(error, plain('The Commerce URL is not a valid HTTPS address.'));
    }

    try {
        if (params.backendType === 'paas') {
            if (!params.username || !params.password) {
                return { success: false, error: plain('Fill in the Admin Username and Admin Password fields above, then try again.') };
            }

            const token = await getAdminToken(params.baseUrl, params.username, params.password);
            const data = await fetchStoreStructurePaas(params.baseUrl, token);
            return { success: true, data: stripAdminScope(data) };
        }

        // ACCS path — uses discovery service
        if (!params.discoveryServiceUrl || !params.imsToken) {
            return { success: false, error: plain('Discovery service not configured or IMS token missing.') };
        }

        try {
            validateURL(params.discoveryServiceUrl, ['https']);
        } catch (error) {
            return refused(error, plain('The discovery service URL is not a valid HTTPS address.'));
        }

        const accsEndpoint = params.accsGraphqlEndpoint || params.baseUrl;
        const data = await fetchViaDiscoveryService(
            params.discoveryServiceUrl,
            params.imsToken,
            accsEndpoint,
        );
        return { success: true, data: stripAdminScope(data) };
    } catch (error) {
        // Structural checks (error.name, instanceof) instead of substring
        // matches. The substring approach used to collide with service-response
        // error messages that happen to contain "timeout" or "fetch failed" in
        // the body text — those collisions swallowed the HTTP status code we
        // now go out of our way to preserve in fetchViaDiscoveryService.
        //
        // AbortSignal.timeout() fails with the name TimeoutError (measured on
        // Node's fetch); a caller's own abort fails with AbortError. Node's fetch
        // surfaces network failures (DNS, connect, ECONNREFUSED) as TypeError
        // with the literal message "fetch failed" — the underlying cause sits
        // on err.cause but the type + message pair is sufficient to classify.
        const err = error as Error;

        if (err.name === 'TimeoutError' || err.name === 'AbortError') {
            return { success: false, error: plain('Connection timed out. Check the Commerce URL and try again.') };
        }

        if (err instanceof TypeError && err.message === 'fetch failed') {
            return { success: false, error: plain('Cannot reach the Commerce instance. Check the URL and ensure the server is running.') };
        }

        return refused(err, COULDNT_READ_STORES);
    }
}
