/**
 * The ERP integration's reset verb on the dashboard (plan step 05, decision 6):
 *
 * - `resetErpRecords` — close off the ERPs' orders and undo the ledgered Commerce
 *   writes (the integration's `erp/detach` with `closeOrders`, AB-16n), wipe every
 *   ERP it serves (each one's `admin/wipe`), then fill each from Commerce as it
 *   stands (`fillErpForProject`, AB-26y). Guards → progress → the calls. Commerce
 *   orders keep nothing of the ERP's after it; the ERP's order numbers continue
 *   where they were.
 *
 * Split from `erpIntegrationHandlers.ts`: reset is a single, non-resumable
 * multi-step flow with its own progress and guard machinery, a different reason
 * to change from the read/open verbs it lived beside.
 *
 * @module features/dashboard/handlers/erpResetHandlers
 */

import { guardOrBlock, type GuardableResult } from './appBuilderComponentHandlers';
import { openErpCall, shapeErpRow, type ErpCall, type ErpCallPayload } from './erpCall';
import { failedInWords } from './failedInWords';
import { OPERATION_STAGES } from '@/core/utils/operationStages';
import { PlainError, plain, plainLine, plainName, type PlainText } from '@/core/utils/plainText';
import { narrateOutcomeToModal, progressSurfaceOf } from '@/core/vscode/operationProgress';
import { withOperationProgress } from '@/core/vscode/withOperationProgress';
import { erpRefusal } from '@/features/app-builder/services/erpDowntime';
import { mergeMappings, type ErpMappingReport } from '@/features/app-builder/services/erpFillMapping';
import { ErpIntegrationClient, callErpApi } from '@/features/app-builder/services/erpIntegrationClient';
import {
    fillErpForProject,
    fillNotes,
    fillWarnings,
    type ErpFillForProjectResult,
    type FillSaid,
} from '@/features/project-creation/services/erpFillForProject';
import type { ErpDetachReport } from '@/types/erpIntegration';
import { ErrorCode } from '@/types/errorCodes';
import type { HandlerContext, HandlerResponse, MessageHandler } from '@/types/handlers';

/**
 * What a reset did: the integration's Commerce writes undone, then each ERP wiped and filled
 * again, its prices published. `mapping`: the website mappings the fills filled and kept
 * (AB-26y). `warning`: a mapping a fill could not save, prices it could not publish (AB-26z).
 * `note`: prices still being published, nothing to do.
 */
interface ErpResetReport {
    undone: ErpDetachReport;
    erps: Array<{ id: string; name: string; wiped: unknown; loaded: ErpFillForProjectResult }>;
    mapping?: ErpMappingReport;
    warning?: PlainText;
    note?: PlainText;
    /** The raw words behind `warning`, by ERP, for an agent; they reach the log too. */
    agentDetail?: string;
}

/**
 * The reset's steps, in order, none resumable part-way: the integration undoes what it wrote
 * into Commerce (its `erp/detach`), then each ERP reset deletes its records (its own
 * `admin/wipe`) and Demo Builder fills it from Commerce again (`fillErpForProject`, AB-26y),
 * which ends by publishing that ERP's prices (AB-26z). Always every ERP the integration serves:
 * a split order spans ERPs, so resetting one left half an order pointing at sales orders that
 * no longer existed (owner, 2026-09-28, AB-16n). Throws in the words of the step that stopped.
 */
async function resetErp(
    context: HandlerContext,
    call: ErpCall,
    report: (stage: string, step?: string) => void,
): Promise<ErpResetReport> {
    const stage = OPERATION_STAGES.resettingErpRecords.label;
    report(stage, "Closing off the ERPs' orders and undoing their writes in Commerce");
    const undone = await closeOffAndDetach(
        new ErpIntegrationClient(call.integration.deployedUrls, call.auth),
        call,
        (step) => report(stage, step),
    );
    if (!context.authManager) throw new PlainError(plain('Adobe sign-in required.'));
    const authManager = context.authManager;
    const erps: ErpResetReport['erps'] = [];
    const said: FillSaid[] = [];
    const mappings: Array<ErpMappingReport | undefined> = [];
    const reasons: string[] = [];
    for (const erp of call.erps) {
        const name = erp.name ?? erp.id;
        report(stage, `Wiping ${name}`);
        const wipe = await callErpApi(erp.deployedUrls, call.auth, 'POST', 'admin/wipe', undefined);
        if ('refusal' in wipe) throw new PlainError(plainLine`${plainName(name)}: ${wipe.refusal}`);
        if (!wipe.ok) throw erpRefusal(wipe, `${name}'s wipe`, plainLine`Couldn't wipe ${plainName(name)}.`, name);
        const filled = await fillErpForProject(
            call.project,
            call.id,
            {
                authManager,
                credentials: context.context?.secrets,
                getAuth: async () => call.auth,
                onProgress: (step) =>
                    report(OPERATION_STAGES.loadingErpDemoData.label, `${name}: ${step}`),
            },
            erp.id,
        );
        if (filled.status === 'failed') {
            const why = filled.reason ?? filled.detail;
            throw new PlainError(plainLine`${plainName(name)} was wiped but not filled again: ${filled.detail}`, `${name} was wiped but not filled again: ${why}`);
        }
        erps.push({
            id: erp.id,
            name,
            wiped: (wipe.body as { wiped?: unknown }).wiped,
            loaded: filled.result,
        });
        said.push({ name, warning: filled.warning, note: filled.note });
        mappings.push(filled.mapping);
        // Logged at once: a later ERP that throws would otherwise take this one's cause with it.
        if (filled.reason) {
            reasons.push(`${name}: ${filled.reason}`);
            context.logger.warn(`[ERP] ${name}: ${filled.reason}`);
        }
    }
    const warning = fillWarnings(said);
    const note = fillNotes(said);
    const mapping = mergeMappings(mappings);
    return {
        undone,
        erps,
        ...(mapping ? { mapping } : {}),
        ...(warning ? { warning } : {}),
        ...(note ? { note } : {}),
        ...(reasons.length ? { agentDetail: reasons.join('; ') } : {}),
    };
}

/**
 * Close off every order the ERPs hold, then undo their writes (AB-16n): the integration's
 * `erp/detach` with `closeOrders`. A deployment from before it would ignore the option and
 * leave orders open that point at sales orders the wipe removes, so it is asked first and
 * refused; an answer without `closed` stops the reset before any wipe. So does an answer
 * that closed SOME orders and failed on others (Commerce timed out cancelling one, say):
 * wiping then would leave exactly the half-an-order this step exists to prevent, under a
 * green toast (review, 2026-09-30). Nothing is wiped on a refusal, so the reset is simply
 * run again once the named orders are dealt with. An undo that outlives its 60-second
 * answer is followed by the client to its end (`erpActionRun`, AB-61); `onProgress` gets
 * the one line it says while it does.
 */
async function closeOffAndDetach(
    client: ErpIntegrationClient,
    call: ErpCall,
    onProgress: (step: string) => void,
): Promise<ErpDetachReport> {
    const name = call.integration.name ?? call.id;
    const named = plainName(name);
    if ((await client.status()).closesOrdersOnReset !== true) {
        throw new PlainError(plainLine`${named} cannot close off orders on a reset. Update it, then reset again.`);
    }
    const undone = await client.detach({ closeOrders: true }, onProgress);
    if (!undone.closed) {
        throw new PlainError(
            plainLine`${named} did not close off the orders; nothing was wiped. Update it, then reset again.`,
        );
    }
    const { failed } = undone.closed;
    if (failed.length > 0) {
        // The orders by number on screen; why each stayed open (Commerce's words) to the log.
        const orders = plainName(failed.map((f) => f.orderId).join(', '));
        const raw = failed.map((f) => `${f.orderId} (${f.error})`).join(', ');
        throw new PlainError(
            plainLine`${named} could not close off ${failed.length} order(s): ${orders}. Nothing was wiped; cancel or finish them in Commerce, then reset again.`,
            `${name} could not close off ${failed.length} order(s): ${raw}.`,
        );
    }
    return undone;
}

/**
 * Handle 'resetErpRecords' — undo, wipe and fill, under the guard chain and
 * wherever the SC is looking. Answers what each step did (`undone`, `wiped`,
 * `loaded`).
 *
 * Pressed on the integrations screen, so it belongs in that screen's progress
 * modal like every other card action; it was still opening a notification of its
 * own (owner, 2026-09-20).
 */
export const handleResetErpRecords: MessageHandler<ErpCallPayload & { progress?: 'modal' }> =
    narrateOutcomeToModal(
        async (context, payload): Promise<HandlerResponse> => {
            const call = await openErpCall(context, payload, plain('reset the ERP'));
            if ('error' in call) return call.error;
            if (call.integration.status !== 'deployed') {
                const error = plainLine`"${plainName(call.integration.name ?? call.id)}" is not deployed, so there is nothing to reset through.`;
                return { success: false, error, code: ErrorCode.INVALID_OPERATION };
            }

            // Always every ERP the integration serves (AB-16n): a split order spans ERPs.
            const erpName =
                call.erps.length > 1
                    ? `${call.integration.name ?? call.id}'s ERPs`
                    : (call.erp?.name ?? 'ERP');
            const result = await withOperationProgress(
                {
                    id: call.id,
                    title: `Resetting ${erpName} Records`,
                    inModal: progressSurfaceOf(payload) === 'modal',
                    cardLabel: `${erpName} records`,
                },
                async (report): Promise<GuardableResult & { report?: ErpResetReport; agentDetail?: string }> => {
                    const refused = await guardOrBlock(context, call.project, (message) =>
                        report(message),
                    );
                    if (refused) return refused;
                    try {
                        const done = await resetErp(context, call, report);
                        // The progress window's last word: prices not published (AB-26z), or still publishing.
                        return {
                            success: true,
                            report: done,
                            ...(done.warning ? { warning: done.warning } : {}),
                            ...(done.note ? { note: done.note } : {}),
                        };
                    } catch (error) {
                        // Our sentence when the step wrote one, else the stem alone; the raw words
                        // go to the log and to an agent (`failedInWords`).
                        return failedInWords(context, plain('The ERP reset did not finish'), error);
                    }
                },
            );
            if (result.blocked || !result.success) {
                return { success: false, error: result.error, ...(result.agentDetail ? { agentDetail: result.agentDetail } : {}) };
            }
            // Prices a fill could not publish, or is still publishing: said beside the report,
            // never a failed reset (AB-26z).
            const warning = result.report?.warning;
            const note = result.report?.note;
            const mapping = result.report?.mapping;
            const report = result.report && {
                undone: result.report.undone,
                erps: result.report.erps,
            };
            return {
                success: true,
                data: {
                    id: call.id,
                    erp: shapeErpRow(call.erp),
                    report,
                    ...(mapping ? { mapping } : {}),
                    ...(warning ? { warning } : {}),
                    ...(note ? { note } : {}),
                    // Inside `data` on a success: an agent tool answers `data` alone (`defaultShape`).
                    ...(result.report?.agentDetail ? { agentDetail: result.report.agentDetail } : {}),
                },
            };
        },
        (payload) => payload?.id ?? '',
    );
