/**
 * "Assign products" on an ERP's card, and its undo (AB-74): `getErpAssignOptions` (what the
 * modal opens with), `assignErpProducts` (preview without `confirm`; with it, the bulk write
 * of `erp_owner`, followed to its end, then the ownership pass) and `undoErpAssignment` (the
 * same, putting back the values recorded before). The agent's `assign_erp_products` dispatches
 * into the same handler. What is recorded and for how long is said in
 * `erpAssignProducts.ts`.
 *
 * Guards → progress → the work, the shape `loadErpDemoData` has. A refusal before the work is
 * an answer, never a dialog, so the agent surface can serve it headless.
 *
 * @module features/dashboard/handlers/erpAssignHandlers
 */

import { guardOrBlock, postComponentsSnapshot, type GuardableResult } from './appBuilderComponentHandlers';
import { openErpCall, shapeErpRow, type ErpCall } from './erpCall';
import { failedInWords } from './failedInWords';
import { openProjectCommerce } from './openProjectCommerce';
import { logOwnershipReasons } from './ownershipReasons';
import { setAppBuilderComponent } from '@/core/state/appBuilderComponentState';
import { thenKnownCause } from '@/core/utils/failureSentence';
import { OPERATION_STAGES } from '@/core/utils/operationStages';
import { plain, plainJoin, plainLine, plainList, plainName, type PlainText } from '@/core/utils/plainText';
import { narrateOutcomeToModal, progressSurfaceOf } from '@/core/vscode/operationProgress';
import { withOperationProgress, type ReportStage } from '@/core/vscode/withOperationProgress';
import { productBulkFollow } from '@/features/app-builder/services/commerceBulk';
import { selectionProblem } from '@/features/app-builder/services/erpAssignSelection';
import {
    assignmentRecord,
    planErpAssignment,
    planUndo,
    readErpAssignOptions,
    writeOwnerValues,
    type CommerceClient,
    type ErpAssignDeps,
    type ErpAssignTarget,
} from '@/features/project-creation/services/erpAssignProducts';
import { applyErpOwnership } from '@/features/project-creation/services/erpOwnershipReconcile';
import type { AppBuilderComponentState } from '@/types/base';
import type { CommerceBulkOutcome, ErpAssignmentRecord, ErpAssignPreview, ErpProductSelection } from '@/types/erpAssign';
import { ErrorCode } from '@/types/errorCodes';
import type { HandlerContext, HandlerResponse, MessageHandler } from '@/types/handlers';
import type { ErpAssignRequestPayload } from '@/types/webviewRequests';

/** The ERP, the integration, Commerce and the sign-in, resolved; or the refusal. */
interface Opened {
    call: ErpCall;
    target: ErpAssignTarget;
    deps: ErpAssignDeps;
    erpState: AppBuilderComponentState;
}

/** Resolve the named, deployed ERP and open Commerce. `verb` words the sign-in refusal. */
async function openAssign(
    context: HandlerContext,
    payload: ErpAssignRequestPayload | undefined,
    verb: PlainText,
): Promise<Opened | { error: HandlerResponse }> {
    if (!payload?.erp) {
        const error = plain('Choose the ERP to assign products to.');
        return { error: { success: false, error, agentDetail: 'Name the ERP (erp) to assign products to.', code: ErrorCode.CONFIG_INVALID } };
    }
    const call = await openErpCall(context, payload, verb);
    if ('error' in call) return call;
    const erp = call.erp;
    if (!erp || erp.status !== 'deployed' || call.integration.status !== 'deployed') {
        const integration = plainName(call.integration.name ?? call.id);
        const error = plainLine`"${integration}" and ${erpNamed(erp, plain('the ERP'))} must both be deployed to ${verb}.`;
        return { error: { success: false, error, code: ErrorCode.INVALID_OPERATION } };
    }
    const opened = await openProjectCommerce(context, call.project, verb);
    if ('error' in opened) return opened;
    const { commerce } = opened;
    return {
        call,
        target: { project: call.project, integrationId: call.id, erpId: erp.id },
        deps: { auth: call.auth, commerce },
        erpState: erp,
    };
}

/** The ERP by the name the SC gave it, else the words given. */
function erpNamed(erp: { name?: string } | undefined, otherwise: PlainText): PlainText {
    return erp?.name ? plainName(erp.name) : otherwise;
}

/** A read that threw, as an answer in our words; the raw reason goes to the log. */
function readFailed(context: HandlerContext, verb: PlainText, error: unknown): HandlerResponse {
    return failedInWords(context, plainLine`Could not ${verb}`, error);
}

const ASSIGN_PRODUCTS = plain('assign products');
const READ_THE_PRODUCTS = plain('read the products');
const UNDO_THE_ASSIGNMENT = plain('undo the assignment');

/** Handle 'getErpAssignOptions' — what the modal opens with. Reads only. */
export const handleGetErpAssignOptions: MessageHandler<ErpAssignRequestPayload> = async (context, payload) => {
    const opened = await openAssign(context, payload, ASSIGN_PRODUCTS);
    if ('error' in opened) return opened.error;
    try {
        return { success: true, data: await readErpAssignOptions(opened.target, opened.deps) };
    } catch (error) {
        return readFailed(context, READ_THE_PRODUCTS, error);
    }
};

/** What did not go right in the write, in words; the write that did land stands. */
function bulkNotes(context: HandlerContext, outcome: CommerceBulkOutcome): PlainText[] {
    const notes: PlainText[] = [];
    if (outcome.failed.length > 0) {
        // Commerce's own words go to the log, not the note; a cause the house knows is said.
        context.logger.warn(`[ERP] Commerce refused ${outcome.failed.length} product saves; first: ${outcome.failed[0].message}`);
        const [refused, total] = [outcome.failed.length, outcome.total];
        notes.push(thenKnownCause(plainLine`Commerce refused ${refused} of ${total} product saves.`, outcome.failed[0].message));
    }
    if (outcome.timedOut) {
        notes.push(plainLine`${outcome.open} product saves were still queued in Commerce when Demo Builder stopped waiting; they finish by themselves. Run Fill ERPs from Commerce once they have.`);
    }
    return notes;
}

/** The preview's leftovers, in words: what was not written and why. */
function previewNotes(preview: ErpAssignPreview): PlainText[] {
    const notes: PlainText[] = [];
    if (preview.outsideSets.count > 0) {
        const sets = plainName(preview.outsideSets.sets.map((set) => set.name).join(', '));
        const count = preview.outsideSets.count;
        notes.push(plainLine`${count} products were not written: their attribute set (${sets}) has no erp_owner. Add it, then assign again.`);
    }
    if (preview.unknownSkus.length > 0) {
        const skus = plainList(preview.unknownSkus.slice(0, 5).map((sku) => plainName(sku)));
        const more = preview.unknownSkus.length > 5 ? plain(' and more') : plain('');
        notes.push(plainLine`Commerce has no enabled product for ${skus}${more}.`);
    }
    return notes;
}

/** Save the ERP's record (or remove it) on the project. */
async function saveErpRecord(context: HandlerContext, opened: Opened, record: AppBuilderComponentState['erpAssignment']): Promise<void> {
    const { erpAssignment: _old, ...rest } = opened.erpState;
    const next: AppBuilderComponentState = record ? { ...rest, erpAssignment: record } : rest;
    await context.stateManager.saveProject(setAppBuilderComponent(opened.target.project, opened.target.erpId, next));
}

type AssignOutcome = GuardableResult & {
    warning?: PlainText;
    note?: PlainText;
    written?: number;
    bulk?: CommerceBulkOutcome;
    preview?: ErpAssignPreview;
    ownership?: unknown;
};

/**
 * The ownership pass after a write, and its notes; the write stands whatever it says. Only the
 * products written are sent, and only to the ERPs that own them now; every ERP still has its
 * products marked sellable or discontinued.
 */
async function passAfterWrite(
    context: HandlerContext,
    opened: Opened,
    report: ReportStage,
    moved: readonly string[],
): Promise<{ notes: PlainText[]; ownership?: unknown }> {
    if (!context.authManager) return { notes: [] };
    const applied = await applyErpOwnership(
        opened.target.project,
        opened.call.id,
        {
            authManager: context.authManager,
            credentials: context.context?.secrets,
            getAuth: async () => opened.call.auth,
            onProgress: (step) => report(OPERATION_STAGES.updatingErps.label, step),
            onlySkus: moved,
        },
        'assign',
    );
    logOwnershipReasons(context, applied);
    if (applied.status === 'failed') return { notes: [plainLine`The ERPs were not filled with what they now own: ${applied.detail} Use Fill ERPs from Commerce.`] };
    return {
        notes: applied.notes,
        ownership: { erps: applied.erps.map((erp) => ({ erp: erp.erp, name: erp.name, owns: erp.ownsNow })), unowned: applied.unowned },
    };
}

/**
 * The progress reporter, writing each step to the Debug Logs too: the run was otherwise in no
 * log, and what an assignment did could only be read from the code (2026-10-19).
 */
function logged(context: HandlerContext, title: string, report: ReportStage): ReportStage {
    return (stage, step, position) => {
        context.logger.debug(`[ERP] ${title}: ${step ? `${stage}: ${step}` : stage}`);
        report(stage, step, position);
    };
}

/** The confirmed assignment: plan, write, follow, record, then the ownership pass. */
async function runAssign(
    context: HandlerContext,
    opened: Opened,
    payload: ErpAssignRequestPayload,
    selection: ErpProductSelection,
    report: ReportStage,
): Promise<AssignOutcome> {
    const refused = await guardOrBlock(context, opened.target.project, (message) => report(message), progressSurfaceOf(payload));
    if (refused) return refused;
    report(OPERATION_STAGES.assigningErpProducts.label, 'Reading the products and each ERP\'s rule');
    const plan = await planErpAssignment(opened.target, opened.deps, selection);
    if ('refusal' in plan) return { success: false, error: plan.refusal };
    const { preview, toWrite, value } = plan;
    if (toWrite.length === 0) {
        const notes = previewNotes(preview);
        return { success: true, preview, written: 0, note: plainJoin([plainLine`Nothing to write: ${preview.alreadyTagged} of the ${preview.matched} products already belong to ${plainName(String(opened.call.erp?.name))}.`, ...notes]) };
    }
    const stage = OPERATION_STAGES.assigningErpProducts.label;
    // '' is the catch-all ERP's: the tag is cleared, and the product falls to it.
    report(stage, value ? `Writing erp_owner=${value} on ${toWrite.length} products` : `Clearing erp_owner on ${toWrite.length} products`);
    const bulk = await writeOwnerValues(opened.deps.commerce, toWrite.map((row) => ({ sku: row.sku, value })), productBulkFollow((step) => report(stage, step)));
    await saveErpRecord(context, opened, assignmentRecord(toWrite, value, new Date().toISOString()));
    const pass = await passAfterWrite(context, opened, report, toWrite.map((row) => row.sku));
    const warning = plainJoin([...bulkNotes(context, bulk), ...previewNotes(preview), ...pass.notes]);
    return { success: true, preview, bulk, written: bulk.complete, ownership: pass.ownership, ...(warning ? { warning } : {}) };
}

/** The answer an operation gives, once the modal has had its end. */
function answerOf(opened: Opened, outcome: AssignOutcome, extra: Record<string, unknown> = {}): HandlerResponse {
    if (outcome.blocked || !outcome.success) return { success: false, error: outcome.error, code: outcome.code };
    return {
        success: true,
        data: {
            id: opened.call.id,
            erp: shapeErpRow(opened.call.erp),
            confirmed: true,
            ...extra,
            ...(outcome.preview ? { preview: outcome.preview } : {}),
            written: outcome.written ?? 0,
            ...(outcome.bulk ? { bulk: { uuid: outcome.bulk.uuid, total: outcome.bulk.total, complete: outcome.bulk.complete, failed: outcome.bulk.failed.length, open: outcome.bulk.open, timedOut: outcome.bulk.timedOut } } : {}),
            ...(outcome.ownership ? { ownership: outcome.ownership } : {}),
            ...(outcome.warning ? { warning: outcome.warning } : {}),
            ...(outcome.note ? { note: outcome.note } : {}),
        },
    };
}

/**
 * Handle 'assignErpProducts' — without `confirm`, the preview: how many products the selection
 * matches, a few SKUs, which ERP owns them today, what cannot be written and why. With it, the
 * write, in the screen's progress modal when the screen started it.
 */
export const handleAssignErpProducts: MessageHandler<ErpAssignRequestPayload> = narrateOutcomeToModal(
    async (context, payload): Promise<HandlerResponse> => {
        const selection = payload?.selection;
        const problem = selectionProblem(selection);
        if (problem || !selection) return { success: false, error: problem, code: ErrorCode.CONFIG_INVALID };
        const opened = await openAssign(context, payload, ASSIGN_PRODUCTS);
        if ('error' in opened) return opened.error;
        if (payload?.confirm !== true) {
            try {
                const plan = await planErpAssignment(opened.target, opened.deps, selection);
                if ('refusal' in plan) return { success: false, error: plan.refusal, code: ErrorCode.INVALID_OPERATION };
                return { success: true, data: { preview: plan.preview, confirmed: false } };
            } catch (error) {
                return readFailed(context, READ_THE_PRODUCTS, error);
            }
        }
        const name = opened.call.erp?.name ?? 'the ERP';
        const outcome = await withOperationProgress(
            { id: opened.call.id, title: `Assigning Products to ${name}`, inModal: progressSurfaceOf(payload) === 'modal', cardLabel: `Assigning products to ${name}` },
            async (report) => runAssign(context, opened, payload, selection, logged(context, `Assign products to ${name}`, report)).catch((error: unknown) => readFailed(context, plain('assign the products'), error) as AssignOutcome),
        );
        await postComponentsSnapshot(context);
        return answerOf(opened, outcome);
    },
    (payload) => payload?.id ?? '',
);

/** The confirmed undo: plan against Commerce as it stands, write the values back, then the pass. */
async function runUndo(
    context: HandlerContext,
    opened: Opened,
    payload: ErpAssignRequestPayload,
    record: ErpAssignmentRecord,
    report: ReportStage,
): Promise<AssignOutcome> {
    const refused = await guardOrBlock(context, opened.target.project, (message) => report(message), progressSurfaceOf(payload));
    if (refused) return refused;
    const stage = OPERATION_STAGES.assigningErpProducts.label;
    report(stage, 'Reading which products still carry the assignment');
    const plan = await planUndo(opened.deps.commerce, record);
    const changed = plan.changedSince.length > 0
        ? [plainLine`${plan.changedSince.length} products were left as they are: their erp_owner has changed since the assignment.`]
        : [];
    let bulk: CommerceBulkOutcome | undefined;
    if (plan.restore.length > 0) {
        report(stage, `Putting back the erp_owner of ${plan.restore.length} products`);
        bulk = await writeOwnerValues(opened.deps.commerce, plan.restore, productBulkFollow((step) => report(stage, step)));
    }
    await saveErpRecord(context, opened, undefined);
    const pass = bulk ? await passAfterWrite(context, opened, report, plan.restore.map((entry) => entry.sku)) : { notes: [] };
    const warning = plainJoin([...(bulk ? bulkNotes(context, bulk) : []), ...changed, ...pass.notes]);
    const written = bulk ? bulk.complete : 0;
    return { success: true, bulk, written, ownership: pass.ownership, ...(warning ? { warning } : {}) };
}

/** Commerce's products as the undo would find them: the plan, for the preview. */
async function previewUndo(record: ErpAssignmentRecord, commerce: CommerceClient): Promise<HandlerResponse> {
    const plan = await planUndo(commerce, record);
    return {
        success: true,
        data: { confirmed: false, assignedAt: record.at, value: record.value, restore: plan.restore.length, changedSince: plan.changedSince.length, examples: plan.restore.slice(0, 5).map((entry) => entry.sku) },
    };
}

/**
 * Handle 'undoErpAssignment' — put back the `erp_owner` each product had before the ERP's last
 * assignment, on the products that still carry the value written, then run the ownership
 * pass. Without `confirm`, what it would put back.
 */
export const handleUndoErpAssignment: MessageHandler<ErpAssignRequestPayload> = narrateOutcomeToModal(
    async (context, payload): Promise<HandlerResponse> => {
        const opened = await openAssign(context, payload, UNDO_THE_ASSIGNMENT);
        if ('error' in opened) return opened.error;
        const record = opened.erpState.erpAssignment;
        if (!record) {
            const error = plainLine`${erpNamed(opened.call.erp, plain('The ERP'))} has no assignment to undo.`;
            return { success: false, error, code: ErrorCode.INVALID_OPERATION };
        }
        if (payload?.confirm !== true) {
            try {
                return await previewUndo(record, opened.deps.commerce);
            } catch (error) {
                return readFailed(context, READ_THE_PRODUCTS, error);
            }
        }
        const name = opened.call.erp?.name ?? 'the ERP';
        const outcome = await withOperationProgress(
            { id: opened.call.id, title: `Undoing ${name}'s Last Assignment`, inModal: progressSurfaceOf(payload) === 'modal', cardLabel: `Undoing ${name}'s assignment` },
            async (report) => runUndo(context, opened, payload, record, logged(context, `Undo ${name}'s assignment`, report)).catch((error: unknown) => readFailed(context, UNDO_THE_ASSIGNMENT, error) as AssignOutcome),
        );
        await postComponentsSnapshot(context);
        return answerOf(opened, outcome, { undone: true });
    },
    (payload) => payload?.id ?? '',
);
