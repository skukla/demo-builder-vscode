/**
 * Fill one project's ERP from Commerce (AB-26y): the one path both callers take, the add
 * (once the integration's Commerce install stands) and "Load demo data" (the tile and the
 * `load_erp_demo_data` tool). It finds the ERP the integration serves, the signed-in identity
 * both apps take, and the project's Commerce credential, then runs `fillErp`. Once the ERP is
 * filled, the integration publishes that ERP's customer prices into each company's shared
 * catalog (`erp/prices`, AB-26z), so every fill (a reset's, Load demo data's, an add's) ends
 * with the buyer's prices in Commerce.
 *
 * A composition file: it wires the Commerce client, the integration's client and the ERP's
 * import into `fillErp`, which knows none of them.
 *
 * @module features/project-creation/services/erpFillForProject
 */

import { mapAfterFill } from './erpMappingAfterFill';
import { publishPricesAfterFill, type ErpPricesPublished } from './erpPricesAfterFill';
import { otherErpNames, readErpRules } from './erpRules';
import { failureSentence } from '@/core/utils/failureSentence';
import { PlainError, plain, plainJoin, plainLine, plainName, type PlainText } from '@/core/utils/plainText';
import { buildCommerceEndpoints } from '@/features/ai/server/commerceEndpointsTool';
import {
    requestRest,
    resolveRestTargetFor,
    type RestMethod,
    type RestRefusal,
    type RestRoute,
    type RestTarget,
} from '@/features/ai/server/commerceRestClient';
import type { CredentialStore } from '@/features/ai/server/savedRestCredential';
import type { AppManagementAuth } from '@/features/app-builder/services/appManagementClient';
import { catalogEntryFor } from '@/features/app-builder/services/componentEntry';
import { listIdOf } from '@/features/app-builder/services/deployInputs';
import { erpRefusal } from '@/features/app-builder/services/erpDowntime';
import {
    fillErp,
    type ErpFillDeps,
    type ErpFillResult,
} from '@/features/app-builder/services/erpFill';
import type { ErpMappingReport } from '@/features/app-builder/services/erpFillMapping';
import type { CommercePost } from '@/features/app-builder/services/erpFillPricing';
import { CommerceReadError } from '@/features/app-builder/services/erpFillReaders';
import {
    ErpIntegrationClient,
    callErpApi,
} from '@/features/app-builder/services/erpIntegrationClient';
import { mergeKeyMap } from '@/features/app-builder/services/erpList';
import type { AuthenticationService } from '@/features/authentication/services/authenticationService';
import { getAppBuilderComponentCatalog } from '@/features/components/services/appBuilderComponentCatalogLoader';
import { systemsUsedBy } from '@/features/components/services/appBuilderComponentLinks';
import type { Project } from '@/types/base';
import type { CommerceGet, CommerceSend } from '@/types/commerceWire';

export interface ErpFillForProjectDeps {
    authManager: AuthenticationService;
    /**
     * Where the workspace credential is kept across reloads (VS Code SecretStorage). Required,
     * so no caller can skip it: without it every reload read the credential from Adobe
     * Console again, about two minutes on Tailspin (2026-10-18).
     */
    credentials: CredentialStore | undefined;
    /** The signed-in identity the integration's and the ERP's actions take. */
    getAuth: () => Promise<AppManagementAuth | undefined>;
    onProgress?: (step: string) => void;
    fetchImpl?: typeof fetch;
    /**
     * Only these ERPs (component ids) are filled; absent, every ERP is. An assignment fills the
     * one ERP gaining products and leaves the rest (owner, 2026-10-19: moving three products
     * refilled all three ERPs from Commerce).
     */
    fillOnly?: readonly string[];
    /** Products that moved: only these are sent, and the mapping is left (`ErpFillDeps.onlySkus`). */
    onlySkus?: readonly string[];
}

/** What one fill put in the ERP, and the prices published after it (absent when none were). */
export type ErpFillForProjectResult = ErpFillResult & { prices?: ErpPricesPublished };

export type ErpFillOutcome =
    /**
     * `erpId`: the filled ERP's component id. `warning`: what did not go right after the fill
     * and the SC must act on (mapping not saved, prices not published); the fill stands.
     * `note`: what the SC need only know (prices still being published). `mapping`: absent
     * when the step was skipped.
     */
    | {
          status: 'filled';
          result: ErpFillForProjectResult;
          erpId: string;
          warning?: PlainText;
          note?: PlainText;
          mapping?: ErpMappingReport;
          reason?: string;
      }
    /** `detail` (and `warning`) in an SC's words; `reason` the raw words behind it, for an agent and the log. */
    | { status: 'failed'; detail: PlainText; reason?: string };

/** One Commerce REST call over the project's signed client; parsed body, or CommerceReadError. */
async function commerceReply(
    method: RestMethod,
    target: RestTarget,
    path: string,
    body: unknown,
    fetchImpl: typeof fetch,
    via?: RestRoute,
): Promise<unknown> {
    // The bulk route only when asked: every other call is sent exactly as before.
    const answer = via
        ? await requestRest(method, target, path, body, fetchImpl, via)
        : await requestRest(method, target, path, body, fetchImpl);
    const route = path.split('?')[0];
    if ('failed' in answer)
        throw new CommerceReadError(`Commerce did not respond to ${route}: ${answer.failed}`);
    if (!answer.ok) {
        throw new CommerceReadError(
            `Commerce answered ${answer.status} for ${route}: ${answer.text.slice(0, 200)}`,
            answer.status,
        );
    }
    return answer.text ? (JSON.parse(answer.text) as unknown) : null;
}

/** A GET over the project's signed Commerce client, answering the parsed body. */
function commerceGet(target: RestTarget, fetchImpl: typeof fetch): CommerceGet {
    return (path) => commerceReply('GET', target, path, undefined, fetchImpl);
}

/** A refusal without the agent tools' "Error: " lead, its SC sentence kept (`RestRefusal`). */
const withoutErrorPrefix = (rest: RestRefusal): RestRefusal => ({ ...rest, refusal: rest.refusal.replace(/^Error: /u, '') });

/**
 * A GET over the project's signed Commerce client, or why there is none (no credential, no
 * sign-in). Shared with the "Add another ERP" ownership read (AB-64), which reads Commerce
 * the way the fill does.
 */
export async function commerceGetForProject(
    project: Project,
    authManager: AuthenticationService,
    credentials: CredentialStore | undefined,
    fetchImpl: typeof fetch = globalThis.fetch,
): Promise<CommerceGet | RestRefusal> {
    const rest = await resolveRestTargetFor(project, authManager, undefined, fetchImpl, credentials);
    if ('refusal' in rest) return withoutErrorPrefix(rest);
    return commerceGet(rest, fetchImpl);
}

/**
 * A GET and a write over the project's signed Commerce client, or why there is none: what
 * "Assign products" and the attribute-set fix write with (AB-74). The write takes the bulk
 * route when asked (`V1/async/bulk`), and waits as long as every signed call does
 * (`requestRest`: TIMEOUTS.LONG, past the 120 s a product save took on ACCS).
 *
 * @param storeView - the Store header for every call; absent, the project's own store view
 */
export async function commerceClientForProject(
    project: Project,
    authManager: AuthenticationService,
    credentials: CredentialStore | undefined,
    fetchImpl: typeof fetch = globalThis.fetch,
    storeView?: string,
): Promise<{ get: CommerceGet; send: CommerceSend } | RestRefusal> {
    const rest = await resolveRestTargetFor(project, authManager, storeView, fetchImpl, credentials);
    if ('refusal' in rest) return withoutErrorPrefix(rest);
    return {
        get: commerceGet(rest, fetchImpl),
        send: (method, path, body, route) => commerceReply(method, rest, path, body, fetchImpl, route),
    };
}

/** A POST over the same signed client, for the reads Commerce only answers to a POST (tier prices). */
function commercePost(target: RestTarget, fetchImpl: typeof fetch): CommercePost {
    return (path, body) => commerceReply('POST', target, path, body, fetchImpl);
}

/** The ERP's import at its own URLs; throws our sentence when it refuses, its words the message. */
function erpImport(
    erpUrls: Record<string, string> | undefined,
    auth: AppManagementAuth,
    fetchImpl: typeof fetch,
) {
    return async (body: unknown): Promise<void> => {
        const answer = await callErpApi(erpUrls, auth, 'POST', 'admin/import', body, fetchImpl);
        if ('refusal' in answer) throw new PlainError(answer.refusal);
        if (!answer.ok)
            throw erpRefusal(answer, "The ERP's import", plain("The ERP didn't take the import."));
    };
}

/** The ERP one fill is for: its component id, and its id in the integration's list. */
interface FillTarget {
    componentId: string;
    listId: string;
}

/**
 * Which ERP a fill is for: the one named (it must be one the integration uses), else the
 * integration's first. Its list id is what the integration's settings and key map know it by
 * (`listIdOf`, AB-51). An ERP whose listing cannot be read has no such id, and filling it
 * under a guessed one would let its pairs replace another ERP's in the key map (AB-16g). That
 * is a refusal, in words.
 */
function fillTarget(
    project: Project,
    integrationId: string,
    erpComponentId: string | undefined,
): FillTarget | { refusal: PlainText } | undefined {
    const catalog = getAppBuilderComponentCatalog();
    const used = systemsUsedBy(project, integrationId, catalog);
    const componentId = erpComponentId ?? used[0];
    if (!componentId || !used.includes(componentId)) return undefined;
    const entry = catalogEntryFor(project, componentId, catalog);
    if (!entry?.listedAs) {
        return { refusal: plainLine`Cannot tell which ERP "${plainName(componentId)}" is in the integration's list, so its pairs could replace another ERP's. Redeploy it, then load demo data again.` };
    }
    return { componentId, listId: listIdOf(project, entry) };
}

/**
 * Fill one ERP an integration serves in this project. Never throws: a missing ERP, sign-in or
 * credential, and a fill that stops, are a `failed` outcome with the reason.
 *
 * The key map the integration keeps covers every ERP it serves, and a PUT replaces it whole,
 * so this ERP's pairs are merged into the map the integration holds (`mergeKeyMap`).
 *
 * Then the unset website mappings are filled (`mapAfterFill`, AB-26y) and the ERP's prices
 * published (`publishPricesAfterFill`); either failing is the `warning`, a publish still
 * running the `note`, and the fill stands.
 *
 * @param project - the project the integration is in
 * @param integrationId - the integration whose ERP is filled
 * @param deps - the auth service, the sign-in, progress
 * @param erpComponentId - which of its ERPs (AB-16); absent = its first
 * @returns what went in, or why nothing did
 */
export async function fillErpForProject(
    project: Project,
    integrationId: string,
    deps: ErpFillForProjectDeps,
    erpComponentId?: string,
): Promise<ErpFillOutcome> {
    const fetchImpl = deps.fetchImpl ?? globalThis.fetch;
    const integration = project.appBuilderComponents?.[integrationId];
    const target = fillTarget(project, integrationId, erpComponentId);
    if (target && 'refusal' in target) return { status: 'failed', detail: target.refusal };
    const erp = target ? project.appBuilderComponents?.[target.componentId] : undefined;
    if (!integration || !target || !erp) {
        const which = erpComponentId ? plainLine`"${plainName(erpComponentId)}" ` : plain('');
        return { status: 'failed', detail: plainLine`"${plainName(integrationId)}" has no ERP ${which}in this project.` };
    }
    const auth = await deps.getAuth();
    if (!auth) return { status: 'failed', detail: plain('Adobe sign-in required.') };
    const rest = await resolveRestTargetFor(project, deps.authManager, undefined, fetchImpl, deps.credentials);
    if ('refusal' in rest) return { status: 'failed', detail: rest.shown, reason: withoutErrorPrefix(rest).refusal };
    const integrationClient = new ErpIntegrationClient(integration.deployedUrls, auth, fetchImpl);
    const fillDeps: ErpFillDeps = {
        get: commerceGet(rest, fetchImpl),
        post: commercePost(rest, fetchImpl),
        settings: (codes) => integrationClient.resolvedSettings(codes, target.listId),
        listId: target.listId,
        // The other ERPs' rules (AB-72): what this ERP owns is decided across every rule.
        otherErps: () => readErpRules(integrationClient, otherErpNames(project, integrationId, target.listId)),
        importRecords: erpImport(erp.deployedUrls, auth, fetchImpl),
        saveKeyMap: async (entries) => {
            if (!integrationClient.keepsKeyMap()) return false;
            const current = await integrationClient.readKeyMap();
            await integrationClient.replaceKeyMap(mergeKeyMap(current, target.listId, entries));
            return true;
        },
        onProgress: deps.onProgress,
        ...(deps.onlySkus ? { onlySkus: deps.onlySkus } : {}),
        // The ERP's default sales organisation is the project's website's, not the store's first.
        homeWebsite: buildCommerceEndpoints(project).scope.websiteCode,
    };
    let result: ErpFillResult;
    try {
        result = await fillErp(fillDeps, project.name);
    } catch (error) {
        // Our words for this step, then a cause the house knows: never the data installer's Commerce
        // translator, which would blame Commerce for the ERP's own refusals.
        const detail = failureSentence(plain("Commerce's records were not all copied into the ERP"), error);
        return { status: 'failed', detail, reason: error instanceof Error ? error.message : String(error) };
    }
    // Before the prices: the integration publishes a price to the websites its mapping names.
    // A move changes no website, so the mapping is left as it is.
    const mapped = deps.onlySkus ? {} : await mapAfterFill({
        erp: { ...target, deployedUrls: erp.deployedUrls },
        client: integrationClient,
        get: fillDeps.get,
        auth,
        fetchImpl,
        onProgress: deps.onProgress,
    });
    const priced = await publishPricesAfterFill(integrationClient, target.listId, deps.onProgress);
    const warning = plainJoin([mapped.note, priced.warning].filter((line): line is PlainText => Boolean(line)));
    return {
        status: 'filled',
        result: priced.prices ? { ...result, prices: priced.prices } : result,
        erpId: target.componentId,
        ...(mapped.mapping ? { mapping: mapped.mapping } : {}),
        ...(warning ? { warning } : {}),
        ...(priced.note ? { note: priced.note } : {}),
        ...(mapped.reason || priced.reason ? { reason: [mapped.reason, priced.reason].filter(Boolean).join('; ') } : {}),
    };
}

/** Each ERP's fill, by its component id and name. */
export type ErpFillOutcomes = Array<ErpFillOutcome & { erp: string; name: string }>;

/**
 * Fill every ERP an integration serves, one at a time (AB-16): Load demo data and a reset on
 * the integration cover the whole list. One that fails does not stop the next.
 *
 * @param project - the project the integration is in
 * @param integrationId - the integration
 * @param deps - the auth service, the sign-in, progress (each step names the ERP)
 * @returns each ERP's outcome, in link order
 */
export async function fillEveryErp(
    project: Project,
    integrationId: string,
    deps: ErpFillForProjectDeps,
): Promise<ErpFillOutcomes> {
    const outcomes: ErpFillOutcomes = [];
    const erps = systemsUsedBy(project, integrationId, getAppBuilderComponentCatalog())
        .filter((erp) => !deps.fillOnly || deps.fillOnly.includes(erp));
    for (const erp of erps) {
        const name = project.appBuilderComponents?.[erp]?.name ?? erp;
        const onProgress = (step: string) =>
            deps.onProgress?.(erps.length > 1 ? `${name}: ${step}` : step);
        outcomes.push({
            ...(await fillErpForProject(project, integrationId, { ...deps, onProgress }, erp)),
            erp,
            name,
        });
    }
    return outcomes;
}

/**
 * Several fills as one outcome: filled when every ERP was, else each failure named by its
 * ERP. No ERP at all is a failure, as a single fill of none is. A fill's warning or note is not
 * carried here: the fill's own progress step has said it (`publishPricesAfterFill`).
 *
 * @param outcomes - each ERP's fill
 * @returns one outcome
 */
export function summarizeFills(
    outcomes: ErpFillOutcomes,
): { status: 'filled' } | { status: 'failed'; detail: PlainText; reason?: string } {
    if (outcomes.length === 0)
        return { status: 'failed', detail: plain('The integration has no ERP in this project.') };
    const failed = outcomes.flatMap((outcome) =>
        outcome.status === 'failed' ? [{ outcome, name: plainName(outcome.name) }] : [],
    );
    if (failed.length === 0) return { status: 'filled' };
    const detail = plainJoin(failed.map(({ outcome, name }) => plainLine`${name}: ${outcome.detail}`));
    const reasons = failed.flatMap(({ outcome }) => (outcome.reason ? [`${outcome.name}: ${outcome.reason}`] : []));
    return { status: 'failed', detail, ...(reasons.length ? { reason: reasons.join('; ') } : {}) };
}

/** One filled ERP's name with what its fill said, for `fillWarnings` and `fillNotes`. */
export interface FillSaid {
    name: string;
    warning?: PlainText;
    note?: PlainText;
}

/**
 * The fills' lines of one kind as one text: one ERP's as it is, several each after its ERP's
 * name, since "prices were not published" means nothing without saying for which.
 */
function fillLines(fills: FillSaid[], kind: 'warning' | 'note'): PlainText | undefined {
    const said = fills.flatMap((fill) => {
        const line = fill[kind];
        if (!line) return [];
        return [fills.length > 1 ? plainLine`${plainName(fill.name)}: ${line}` : line];
    });
    return said.length > 0 ? plainJoin(said) : undefined;
}

/**
 * The fills' warnings as one text: what the SC must act on (prices not published).
 *
 * @param fills - each filled ERP's name and what its fill said
 * @returns the warnings, or undefined when there are none
 */
export function fillWarnings(fills: FillSaid[]): PlainText | undefined {
    return fillLines(fills, 'warning');
}

/**
 * The fills' notes as one text: what the SC need only know (prices still being published).
 *
 * @param fills - each filled ERP's name and what its fill said
 * @returns the notes, or undefined when there are none
 */
export function fillNotes(fills: FillSaid[]): PlainText | undefined {
    return fillLines(fills, 'note');
}
