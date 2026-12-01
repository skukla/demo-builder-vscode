/**
 * The shared foundation every ERP verb on the dashboard resolves through: the
 * pair (the integration and the ERP(s) it serves), the sign-in, and the two
 * small shapers each handler answers with.
 *
 * Split out of `erpIntegrationHandlers.ts` so the ERP verbs, the reset flow
 * (`erpResetHandlers.ts`), the settings verbs (`erpSettingsHandlers.ts`) and the
 * fill verb (`erpFillHandler.ts`) all bind to ONE resolver rather than importing
 * it through whichever file happened to hold it.
 *
 * @module features/dashboard/handlers/erpCall
 */

import { resolveComponentTarget } from './appBuilderComponentHandlers';
import { failedInWords } from './failedInWords';
import { ServiceLocator } from '@/core/di/serviceLocator';
import { getAppBuilderComponent } from '@/core/state/appBuilderComponentState';
import { plain, plainLine, plainName, type PlainText } from '@/core/utils/plainText';
import type { AppManagementAuth } from '@/features/app-builder/services/appManagementClient';
import { erpDowntimeSentence } from '@/features/app-builder/services/erpDowntime';
import {
    callErpApi,
    deriveErpActionUrl,
    type ImsCallMethod,
} from '@/features/app-builder/services/erpIntegrationClient';
import { erpListIdOf } from '@/features/app-builder/services/erpList';
import { getAppBuilderComponentCatalog } from '@/features/components/services/appBuilderComponentCatalogLoader';
import { systemsUsedBy } from '@/features/components/services/appBuilderComponentLinks';
import { resolveAppManagementAuth } from '@/features/project-creation/services/appBuilderComponentRunnerDeps';
import { openCommerce, type CommerceClient } from '@/features/project-creation/services/erpAssignProducts';
import type { ApplyOwnershipOutcome } from '@/features/project-creation/services/erpOwnershipReconcile';
import type { AppBuilderComponentState, Project } from '@/types/base';
import { ErrorCode } from '@/types/errorCodes';
import type { HandlerContext, HandlerResponse } from '@/types/handlers';

/** Everything a verb needs before it acts, or the refusal that stops it. */
export interface ErpCall {
    id: string;
    project: Project;
    integration: AppBuilderComponentState;
    /** The ERP named in the call, else the integration's first. */
    erp?: ErpRow;
    /** Every ERP the integration serves, in link order (AB-16). */
    erps: ErpRow[];
    auth: AppManagementAuth;
}

export type ErpRow = AppBuilderComponentState & { id: string };

/** What an ERP verb is sent: the integration's id, and which of its ERPs when it serves several. */
export interface ErpCallPayload {
    id?: string;
    /** An ERP's component id (`demo-erp-2`) or its list id (`acme`, as get_erp_status answers it); absent = the integration's first. */
    erp?: string;
}

/**
 * Resolve the target, the pair and the sign-in once, for every verb: the
 * integration row (must be an integration that deploys erp actions), its bound
 * ERP row from the catalog, and the IMS identity the actions take. A missing
 * sign-in is a typed AUTH_REQUIRED, never a dialog, so the agent surface can
 * serve both headless.
 */
export async function openErpCall(
    context: HandlerContext,
    payload: ErpCallPayload | undefined,
    needsAuthFor: PlainText,
): Promise<ErpCall | { error: HandlerResponse }> {
    const target = await resolveComponentTarget(context, payload?.id);
    if (!target.ok) return { error: target.error };
    const { id, project } = target;
    const integration = getAppBuilderComponent(project, id);
    if (!integration || integration.kind !== 'integration') {
        return {
            error: {
                success: false,
                error: plainLine`Integration "${plainName(id)}" not found.`,
                code: ErrorCode.PROJECT_NOT_FOUND,
            },
        };
    }
    if (!deriveErpActionUrl(integration.deployedUrls, 'status')) {
        const error = plainLine`"${plainName(integration.name ?? id)}" has no ERP (it deploys no erp actions).`;
        return { error: { success: false, error, code: ErrorCode.INVALID_OPERATION } };
    }
    const auth = await resolveAppManagementAuth(project, ServiceLocator.getAuthenticationService());
    if (!auth) {
        return {
            error: {
                success: false,
                error: plainLine`Adobe sign-in required to ${needsAuthFor}.`,
                code: ErrorCode.AUTH_REQUIRED,
            },
        };
    }
    const erps = erpsOf(project, id);
    const named = payload?.erp?.trim();
    // By component id, else by list id: get_erp_status answers the list id and the settings
    // tools asked for the component id, so an agent following both was refused (2026-10-09).
    const catalog = getAppBuilderComponentCatalog();
    const erp = named
        ? (erps.find((row) => row.id === named) ?? erps.find((row) => erpListIdOf(project, row.id, catalog) === named))
        : erps[0];
    if (named && !erp) {
        const listed = erps.map((row) => row.id).join(', ') || 'none';
        const error = plainLine`"${plainName(integration.name ?? id)}" serves no ERP "${plainName(named)}" (its ERPs: ${plainName(listed)}).`;
        return { error: { success: false, error, code: ErrorCode.CONFIG_INVALID } };
    }
    return { id, project, integration, auth, erp, erps };
}

/** One call to the ERP's own route: the verb, the route under its action, and the JSON body. */
export interface ErpRouteRequest {
    method: ImsCallMethod;
    route: string;
    body?: unknown;
}

/**
 * Call one of the ERP's own routes as the named ERP (else the integration's first), with the
 * sign-in: its parsed answer, or the refusal in words. Never throws. Shared by the agent's
 * ERP API verbs and the card's demo controls, so both reach an ERP the same way.
 *
 * @param verb - what the sign-in is needed for, in the refusal's words
 */
export async function callOwnErp(
    context: HandlerContext,
    payload: ErpCallPayload | undefined,
    request: ErpRouteRequest,
    verb: PlainText,
): Promise<{ call: ErpCall; erp: ErpRow; body: unknown } | { error: HandlerResponse }> {
    const call = await openErpCall(context, payload, verb);
    if ('error' in call) return call;
    const erp = call.erp;
    if (!erp) {
        const error = plainLine`"${plainName(call.id)}" has no ERP in this project.`;
        return { error: { success: false, error, code: ErrorCode.INVALID_OPERATION } };
    }
    const { method, route, body } = request;
    try {
        const answer = await callErpApi(erp.deployedUrls, call.auth, method, route, body);
        if ('refusal' in answer) {
            const { refusal, agentDetail } = answer;
            return { error: { success: false, error: refusal, ...(agentDetail ? { agentDetail } : {}), code: ErrorCode.CONFIG_INVALID } };
        }
        if (!answer.ok) {
            // The ERP's own answer goes to the agent and the log; the screen gets our sentence.
            const answered = `The ERP answered ${answer.status} for ${method} ${route}: ${answer.detail}`;
            const down = erpDowntimeSentence(answer, erp.name ?? erp.id);
            if (down) return { error: stoppedWith(context, down, answered) };
            return { error: failedInWords(context, plain("The ERP didn't accept the request"), answered) };
        }
        return { call, erp, body: answer.body };
    } catch (error) {
        return { error: failedInWords(context, plain('Could not reach the ERP'), error) };
    }
}

/** The ERPs this integration serves in the project, in link order: its own first, then any added (AB-16). */
export function erpsOf(project: Project, integrationId: string): ErpRow[] {
    return systemsUsedBy(project, integrationId, getAppBuilderComponentCatalog()).flatMap(
        (erpId) => {
            const state = getAppBuilderComponent(project, erpId);
            return state ? [{ id: erpId, ...state }] : [];
        },
    );
}

/**
 * The ERP row as an agent or the flyout reads it: name, status, its screen's URL, and
 * the list id — the value a product's `erp_owner` takes to route to this ERP (AB-51).
 * Nothing else showed it (2026-09-30): the setup checklist told the SC to set
 * erp_owner and no surface said to what.
 */
export function shapeErpRow(erp: ErpCall['erp']) {
    if (!erp) return undefined;
    return {
        id: erp.id,
        name: erp.name ?? erp.id,
        listId: erp.listId,
        status: erp.status,
        url: erp.url,
        lastDeployed: erp.lastDeployed,
    };
}

/**
 * The project's signed Commerce client for an ERP door, or the refusal in the SC's words with the
 * agent's beside it (`RestRefusal`). Shared by "Assign products" and the attribute-set fix.
 *
 * @param verb - what the sign-in is needed for, in the refusal's words
 */
export async function openErpCommerce(context: HandlerContext, call: ErpCall, verb: PlainText): Promise<{ commerce: CommerceClient } | { error: HandlerResponse }> {
    if (!context.authManager) {
        return { error: { success: false, error: plainLine`Adobe sign-in required to ${verb}.`, code: ErrorCode.AUTH_REQUIRED } };
    }
    const commerce = await openCommerce(call.project, context.authManager, context.context?.secrets);
    if ('refusal' in commerce) {
        return { error: { success: false, error: commerce.shown, agentDetail: commerce.refusal, code: ErrorCode.CONFIG_INVALID } };
    }
    return { commerce };
}

/**
 * Log the raw words an ownership pass kept beside its sentences (`ApplyOwnershipOutcome`): its
 * failure's, its notes', and each fill's (a stop, or prices or a mapping that did not land). A
 * screen shows the sentences only, so without this the raw words would reach no one. Shared by
 * every ERP door that runs the pass.
 */
export function logOwnershipReasons(context: HandlerContext, applied: ApplyOwnershipOutcome): void {
    const fills = applied.status === 'applied' ? applied.fills : [];
    const reasons = [
        ...(applied.status === 'failed' ? [applied.reason] : (applied.reasons ?? [])),
        ...fills.map((fill) => (fill.reason ? `${fill.name}: ${fill.reason}` : undefined)),
    ];
    for (const reason of reasons) if (reason) context.logger.warn(`[ERP] ${reason}`);
}

/** A step that stopped: our sentence for the screen, the raw words to the log and an agent. */
export function stoppedWith(context: HandlerContext, error: PlainText, reason: string | undefined): { success: false; error: PlainText; agentDetail?: string } {
    if (reason) context.logger.warn(`[ERP] ${reason}`);
    return { success: false, error, ...(reason ? { agentDetail: reason } : {}) };
}

export function errorText(error: unknown): string {
    return error instanceof Error ? error.message : String(error);
}

