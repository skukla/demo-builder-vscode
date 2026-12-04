/**
 * The write half import and reset share: validate, begin, record, and detach the watch.
 *
 * Split out of `importHandlers.ts` (decompose-god-file, 2026-10-08): the handlers
 * decide WHICH write runs and how its payload is read; this decides what happens
 * once a write is accepted, and it changes for different reasons — the record
 * shape, the progress channels, the watch's failure modes.
 *
 * **The watch is DETACHED.** `runAndWatch` returns the moment the service
 * accepts; `watchAndRecord` keeps going on the extension host and records into
 * `TransientStateManager`. Closing the panel does not abandon an import, and the
 * webview request is not held open for the ten minutes a long install can take.
 *
 * @module features/data-installer/handlers/importJobWatch
 */

import { removalLine } from '../importSteps';
import { knownFailure, plainFailure, refusalWords } from '../plainFailure';
import { announceDatapacksChanged } from '../services/datapackChanges';
import type { DatapackEngine } from '../services/datapackEngine';
import { nodeRecordFiles } from '../services/demoBuilderEngine/installRecord';
import { addUpdateBehind } from '../services/demoBuilderEngine/installRecordUpdate';
import { type ImportJobResult, watchImportJob } from '../services/importJobRunner';
import type { ImportRequest } from '../services/importRequest';
import { dropStaleFailure, type InstallFailed, recordInstallEnd } from '../services/installFailure';
import { rememberedPackName } from '../services/packNames';
import { type DataTypeStatus, IMPORT_PROGRESS_MESSAGE, type ImportJobRecord, type JobPurpose, type ValidationResult } from '../types';
import { progressLabel, summarizeProgress } from '../ui/importProgress';
import { PollingService } from '@/core/shell/pollingService';
import { TransientStateManager } from '@/core/state/transientStateManager';
import { DATAPACK_OPERATION_ID } from '@/core/utils/operationIds';
import { OPERATION_STAGES, detailFor, expectationFor } from '@/core/utils/operationStages';
import { packStage } from '@/core/utils/packStage';
import { plain, plainJoin, type PlainText } from '@/core/utils/plainText';
import { pushOperationProgress } from '@/core/vscode/operationProgress';
import type { DatapackId } from '@/types/datapack';
import { ErrorCode } from '@/types/errorCodes';
import type { HandlerContext, HandlerResponse } from '@/types/handlers';

/** Where the in-flight/last import is recorded. One per extension host. */
export const JOB_KEY = 'dataInstaller.import.current';

/** Said for a job that ended without success and without saying why. */
const JOB_DID_NOT_FINISH = plain('The job did not finish.');

/** Why a job failed, for its notification, in plain words: where it stopped and why (walk F221). */
function noticeFailure(record: ImportJobRecord, result: Pick<ImportJobResult, 'reason' | 'stoppedAt' | 'shown'>): PlainText {
    // The engine's own stop, in its plain words (PL-124 2a).
    if (result.shown) return result.shown;
    const work = record.operation === 'reset' ? 'uninstalling' : 'installing';
    // No reason: our own sentence, never through the translator (it would read the fixed one).
    return result.reason ? plainFailure(result.reason, { kind: result.stoppedAt, work }) : JOB_DID_NOT_FINISH;
}

/**
 * What a datapack job shows on the SHARED progress channel, the notification the
 * modal hands it to: the stage table's step, as creation names it, and the types
 * finished and in flight on the line under it, as the modal words them (progress
 * vocabulary slice 5, owner 2026-10-16). It was "Importing the sample data (3 of 14)":
 * a count of types shown as the step's position, under a name creation did not use.
 */
function datapackStage(
    record: ImportJobRecord,
    perType: ImportJobRecord['perType'],
    detail: string | undefined,
    name?: string,
): { stage: string; step: string; expectation?: string } {
    // Named for the pack when known, "Installing Frescopa" (owner, 2026-11-16).
    const stage = packStage(record.operation === 'reset' ? OPERATION_STAGES.removingDatapack : OPERATION_STAGES.installingDatapack, name);
    const fallback = progressLabel(summarizeProgress(perType ?? {}, record.dataTypes), detail) ?? detailFor(stage) ?? '';
    // An uninstall says what it does now and how far, as its window does (walk F161).
    const step = record.operation === 'reset' ? removalLine(detail, fallback) : fallback;
    return { stage, step, expectation: expectationFor(stage) };
}

/**
 * The job's progress as one line for an agent's chat: the step, then where it has got, as the
 * notification words it ("Installing the datapack: 450 of 2,046 products").
 */
export function datapackProgressLine(record: ImportJobRecord): string {
    const { stage, step } = datapackStage(record, record.perType, record.detail);
    return step ? `${stage}: ${step}` : stage;
}

/**
 * What the SC must still know after a success: the lines left to know. The note is in Commerce's or
 * the service's words, for agents (PL-124 slice 5), so it is never the SC's.
 */
function toKnowOf(result: { scLines?: PlainText[] }): PlainText | undefined {
    return result.scLines?.length ? plainJoin(result.scLines) : undefined;
}

/**
 * Watch to a terminal outcome and record it.
 *
 * Runs after its caller has returned, so nothing is awaiting it and a throw could
 * only become an unhandled rejection.
 *
 * **Every exit writes the record.** This used to return silently when the guard
 * refused, and warn to a log channel when the runner threw — and in both cases the
 * record stayed `watching`, so the panel showed "Importing…" forever for a job
 * nobody was watching. A failure that reaches no one is also a failure no test can
 * catch: exactly that shape hid a logger fault which killed every watch through
 * five green gates. The import itself is unaffected — it is already running
 * server-side — so this reports a lost WATCH, never a failed import.
 */
async function watchAndRecord(
    context: HandlerContext,
    transient: TransientStateManager,
    record: ImportJobRecord,
    engine: DatapackEngine,
    /** The project the job started from: a reset clears its pack, an install settles its failure. */
    projectPath: string,
    replacement?: ImportRequest,
    afterSuccess?: () => Promise<void>,
): Promise<void> {
    // Each poll is also written to the record, so an agent reading the status sees it while it
    // runs (owner, 2026-11-05). Writes go in order, and the outcome waits for the last of them.
    let progressWritten: Promise<unknown> = Promise.resolve();
    const writeProgress = (perType: ImportJobRecord['perType'], detail: string | undefined, phase: string | undefined, replacing: DataTypeStatus | undefined): void => {
        const live = { ...record, perType, ...(detail ? { detail } : {}), ...(phase ? { phase } : {}), ...(replacing ? { replacing } : {}) };
        progressWritten = progressWritten.then(() => transient.set(JOB_KEY, live)).catch(() => undefined);
    };
    // Walk F97: the project names the new pack once the one it replaces is gone, never before.
    const named = namedOnceReplaced(context, replacement);
    const memory = context.context?.globalState;
    const packName = memory ? rememberedPackName(memory, record.datapackName) : undefined;
    try {
        // The engine that started the job is the one asked how it is going: only it knows.
        const result = await watchImportJob({
            client: engine,
            activationId: record.activationId,
            requestedTypes: record.dataTypes,
            polling: new PollingService(),
            ...(record.operation ? { operation: record.operation } : {}),
            // Each poll goes straight to the modal. Without this the webview
            // learns nothing until the job ends, which on a fourteen-type pack
            // is minutes of an unexplained spinner.
            onProgress: (perType, detail, phase, replacing) => {
                void context.sendMessage(IMPORT_PROGRESS_MESSAGE, {
                    activationId: record.activationId,
                    operation: record.operation,
                    perType,
                    ...(detail ? { detail } : {}),
                    ...(phase ? { phase } : {}),
                    ...(replacing ? { replacing } : {}),
                });
                void named(replacing);
                // The SAME progress on the shared channel, so closing the modal
                // can hand the job to a notification that keeps narrating
                // (PL-59 R8). The modal's own view is richer — per type, with
                // counts — and stays where it is.
                void pushOperationProgress({
                    id: DATAPACK_OPERATION_ID,
                    state: 'running',
                    ...datapackStage(record, perType, detail, packName),
                });
                writeProgress(perType, detail, phase, replacing);
            },
        });
        await progressWritten;
        await named(result.replacing);
        // What the SC must still know or do goes with the success, for a notification to say: the
        // lines left to know when the run names them (an Admin step left), never the whole note, which
        // the result window and Activity hold (owner walk, 2026-11-16: a notification that read like a
        // report). The note itself is Commerce's words, for agents: never the SC's (PL-124 slice 5).
        const toKnow = toKnowOf(result);
        const kept = toKnow ? { note: toKnow } : {};
        await pushOperationProgress(
            result.outcome === 'success'
                ? { id: DATAPACK_OPERATION_ID, state: 'succeeded', ...kept }
                : {
                      id: DATAPACK_OPERATION_ID,
                      state: 'failed',
                      // Plain words (walk F221); the record below keeps Commerce's for agents.
                      error: noticeFailure(record, result),
                  },
        );
        await transient.set(JOB_KEY, {
            ...record,
            outcome: result.outcome,
            perType: result.perType,
            ...(result.reason ? { reason: result.reason } : {}),
            ...(result.note ? { note: result.note } : {}),
            ...(result.keptRoot ? { keptRoot: result.keptRoot } : {}),
            ...(result.timings ? { timings: result.timings } : {}),
            ...(result.skipped ? { skipped: result.skipped } : {}),
            ...(result.check ? { check: result.check } : {}),
            ...(result.stoppedAt ? { stoppedAt: result.stoppedAt } : {}),
            ...(result.shown ? { shown: result.shown } : {}),
            ...(result.retryable ? { retryable: true } : {}),
            ...(result.scLines ? { scLines: result.scLines } : {}),
            ...(result.searchDelay ? { searchDelay: result.searchDelay } : {}),
            ...(result.rowNotes ? { rowNotes: result.rowNotes } : {}),
            ...(result.replacing ? { replacing: result.replacing } : {}),
            ...(result.processingTimeMs !== undefined
                ? { processingTimeMs: result.processingTimeMs }
                : {}),
        });
        await settleProjectAfterJob(context, record, result, projectPath);
        if (afterSuccess && result.outcome === 'success') await runAfterSuccess(context, afterSuccess);
        // What the store holds, and which pack the project names, may have moved: every open screen reads again.
        announceDatapacksChanged();
    } catch (error) {
        const reason = error instanceof Error ? error.message : String(error);
        context.logger.warn(
            `[Data Installer] Stopped watching import ${record.activationId}: ${reason}`,
        );
        await progressWritten;
        await stopWatching(transient, record, reason);
    }
}

/** A succeeded job's follow-on work: its failure is logged, and the job stays a success. */
async function runAfterSuccess(context: HandlerContext, afterSuccess: () => Promise<void>): Promise<void> {
    try {
        await afterSuccess();
    } catch (error) {
        context.debugLogger.debug(`[Data Installer] The work after the job could not be done: ${errorText(error)}`);
    }
}

/**
 * Record that the watch ended without an answer.
 *
 * The reason IS the payload: "we stopped looking" is not actionable without
 * saying why, and this is the only place the cause exists.
 */
async function stopWatching(
    transient: TransientStateManager,
    record: ImportJobRecord,
    reason: string,
): Promise<void> {
    await transient.set(JOB_KEY, { ...record, outcome: 'unwatchable', reason });
}

/**
 * Validate, begin, record, and detach the watch — the half import and reset share.
 *
 * These two handlers were a verbatim 35-line copy of each other, differing only
 * in which client method they call and two message strings. `prepareImport` was
 * already extracted at the second caller because "the two paths have to agree
 * byte for byte"; the RECORDING half was not, and it is the half that already
 * drifted once — `operation` was added to `ImportJobRecord` precisely because a
 * reset announced itself as "Import finished" in front of a user.
 *
 * The watch is DETACHED on purpose: awaiting it would hold the webview request
 * open for the ten minutes a long install can take, and tie the job's life to
 * the panel's.
 */
export async function runAndWatch(
    context: HandlerContext,
    engine: DatapackEngine,
    request: ImportRequest,
    spec: {
        operation: ImportJobRecord['operation'];
        /** What the job is for, as its record carries it to the window and to agents. */
        purpose: JobPurpose;
        begin: () => Promise<{ activationId: string }>;
        /** What is checked before it begins: an import's rows, a removal's record. */
        validate: () => Promise<ValidationResult>;
        /** Wording when the service refuses the request shape. */
        rejected: PlainText;
        /** Wording when the call itself fails. */
        failed: PlainText;
        /** An import replacing the demo's pack: that pack, as the SC knows it (walk F97). */
        replaces?: string;
        /** Where the SC's changes were saved before it began (walk F105). */
        savedAs?: string;
        /** The pack replaced is another version of the same pack: that version, as the SC reads it. */
        replacesVersion?: string;
        /**
         * Work for once the job has ENDED in success, after its record is written (Undo Last Save
         * deletes the newest save then). Never run for a job that did not succeed; a failure inside
         * it is logged and leaves the job's outcome as it is.
         */
        afterSuccess?: () => Promise<void>;
    },
): Promise<HandlerResponse> {
    try {
        const verdict = await spec.validate();
        if (!verdict.valid) {
            const error = refusalWords(verdict, spec.rejected);
            return { success: false, error, ...(verdict.reason && verdict.reason !== error ? { agentDetail: verdict.reason } : {}) };
        }

        const started = await spec.begin();
        const record: ImportJobRecord = {
            activationId: started.activationId,
            datapackName: request.id.name,
            operation: spec.operation,
            purpose: spec.purpose,
            version: request.id.version,
            commerceInstance: request.commerceInstance,
            dataTypes: request.dataTypes,
            startedAt: new Date().toISOString(),
            // The job runs in this host and dies with it (walk F163): readers end it when this is gone.
            hostPid: process.pid,
            outcome: 'watching',
            perType: {},
            ...(spec.replaces ? { replaces: spec.replaces, replacing: 'pending' as const } : {}),
            ...(spec.savedAs ? { savedAs: spec.savedAs } : {}),
            ...(spec.replacesVersion ? { replacesVersion: spec.replacesVersion } : {}),
        };
        const transient = new TransientStateManager(context.context);
        await transient.set(JOB_KEY, record);

        // An import is recorded at once; a reset is cleared only when it finishes (see below).
        const startedIn = await projectPathNow(context);
        // An import replacing the demo's pack is recorded once that pack is gone (`namedOnceReplaced`).
        if (spec.operation !== 'reset' && !request.replaces) await recordDatapackOnProject(context, request);

        void watchAndRecord(context, transient, record, engine, startedIn, request.replaces ? request : undefined, spec.afterSuccess);

        return { success: true, data: { activationId: started.activationId } };
    } catch (error) {
        return {
            success: false,
            error: knownFailure(error) ?? spec.failed,
            ...(error instanceof Error ? { agentDetail: error.message } : {}),
            code: ErrorCode.UNKNOWN,
        };
    }
}

/** The current project's path, or '' when there is none or it cannot be read: a reset then clears nothing. */
async function projectPathNow(context: HandlerContext): Promise<string> {
    try {
        return (await context.stateManager.getCurrentProject())?.path ?? '';
    } catch {
        return '';
    }
}

/**
 * Record on the PROJECT which datapack its instance now holds.
 *
 * `project.datapack` was written only by the wizard's Sample Data step, so a pack
 * imported from this modal left no trace on the project. `beginSampleDataRemovalCheck`
 * gates on exactly that field, so reset silently never offered to remove data the
 * user had just imported. Found live 2026-08-16: an import succeeded, and the
 * following reset asked nothing.
 *
 * **Recorded when the service ACCEPTS, not when the job finishes.** A partial
 * import still puts data on the instance, and a record written only on full
 * success would leave that data with nothing pointing at it — the failure mode
 * worth avoiding. The opposite error (recording a pack whose import then failed
 * entirely) costs one removal that reports nothing to remove.
 *
 * Never fatal. The import has already been accepted by the service by this point,
 * and failing the handler over a bookkeeping write would report a started job as
 * a failed one.
 */
async function recordDatapackOnProject(context: HandlerContext, request: ImportRequest): Promise<void> {
    try {
        const project = await context.stateManager.getCurrentProject();
        if (!project) {
            return;
        }
        // The store travels with the pack, so a copy or an exported file installs from it too.
        project.datapack = { name: request.id.name, version: request.id.version, store: request.source ?? 'installer' };
        // Another pack in its place: a failed install of the old one no longer applies (step-04 S7).
        dropStaleFailure(project);
        await context.stateManager.saveProject(project);
        context.debugLogger.debug(`[Data Installer] project datapack recorded as ${request.id.name}@${request.id.version}`);
    } catch (error) {
        context.debugLogger.debug(`[Data Installer] could not record the datapack on the project: ${errorText(error)}`);
    }
}

/**
 * For an import replacing the demo's pack (walk F97): record the new pack on the project the first
 * time the removal of the old one is seen done. A removal that fails leaves the project naming the
 * pack still in the store; one that is done leaves the new pack's data on the way in, which is what
 * a project reset must then offer to remove.
 */
function namedOnceReplaced(context: HandlerContext, replacement: ImportRequest | undefined): (replacing: DataTypeStatus | undefined) => Promise<void> {
    let recorded: Promise<void> | undefined;
    return (replacing) => {
        if (!replacement || replacing !== 'success') return recorded ?? Promise.resolve();
        recorded ??= recordDatapackOnProject(context, replacement);
        return recorded;
    };
}

/**
 * A reset that FINISHED, taking everything its pack put there, clears the project's pack.
 *
 * The rule (live, 2026-10-30): the project stops naming the pack only when the removal ended in
 * success with nothing left in the store. It was cleared when the reset was ACCEPTED, so a removal
 * that then stopped half done left a project naming no pack over a store still holding most of it,
 * and project reset (`beginSampleDataRemovalCheck`, which gates on this field) no longer offered to
 * finish the job. A removal that finishes but keeps containers holding the SC's things
 * (`leftInStore`) leaves it too: those stay on the install record, and the next removal is what
 * takes them once they are empty.
 *
 * Only the project the reset was started from: the SC may have opened another in the meantime. And
 * only when the pack removed is the one the project names: a project installs one pack, then
 * another, and names the last, so removing the first must leave the second named or project reset
 * stops offering to remove it.
 * The manifest is rebuilt from the project on every write (`projectConfigWriter`, "no merging
 * needed"), so `undefined` genuinely removes the field. Never fatal: the job has ended either way.
 */
async function clearDatapackOnProject(context: HandlerContext, projectPath: string, removed: DatapackId): Promise<void> {
    try {
        const project = await context.stateManager.getCurrentProject();
        if (!project || projectPath === '' || project.path !== projectPath) {
            context.debugLogger.debug('[Data Installer] project datapack left as it was: the reset\'s project is no longer open');
            return;
        }
        if (project.datapack?.name !== removed.name || project.datapack.version !== removed.version) {
            context.debugLogger.debug(`[Data Installer] project datapack left as it was: ${removed.name}@${removed.version} is not the pack it names`);
            return;
        }
        project.datapack = undefined;
        dropStaleFailure(project);
        await context.stateManager.saveProject(project);
        context.debugLogger.debug('[Data Installer] project datapack cleared');
    } catch (error) {
        context.debugLogger.debug(`[Data Installer] could not clear the datapack on the project: ${errorText(error)}`);
    }
}

/**
 * What a job that ENDED changes on the project it started from: a reset that took everything clears
 * the pack it names; an install settles a failed install's record of that pack (step-04 S7).
 */
async function settleProjectAfterJob(
    context: HandlerContext,
    record: ImportJobRecord,
    result: Pick<ImportJobResult, 'outcome' | 'reason' | 'leftInStore' | 'stoppedAt' | 'shown'>,
    projectPath: string,
): Promise<void> {
    const pack = { name: record.datapackName, version: record.version };
    if (record.operation === 'reset') {
        if (result.outcome === 'success' && !result.leftInStore) await clearDatapackOnProject(context, projectPath, pack);
        return;
    }
    // The record says what the notification said; the run's own words stay for agents (DI-27).
    const shown = noticeFailure(record, result);
    const failed: InstallFailed | undefined = result.outcome === 'success' ? undefined : { shown, reason: result.reason ?? shown };
    await settleInstallFailure(context, projectPath, pack, failed);
    // An update that did not finish (step-07 U1): its types stay on the update note, so Update offers them again.
    if (record.purpose === 'update' && failed !== undefined) await noteUpdateLeft(context, projectPath, pack, record.dataTypes);
}

/** Put an unfinished update's types back on the install record's update note. Never fatal. */
async function noteUpdateLeft(context: HandlerContext, projectPath: string, pack: DatapackId, types: string[]): Promise<void> {
    try {
        if (projectPath !== '') await addUpdateBehind(nodeRecordFiles, projectPath, pack, types);
    } catch (error) {
        context.debugLogger.debug(`[Data Installer] could not note the update's types as left: ${errorText(error)}`);
    }
}

/**
 * An install that ENDED: a success of the datapack a failed creation install named clears that
 * failure, another failure of it bumps its retries (`installFailure.ts`). Never fatal: the job has
 * ended either way.
 */
async function settleInstallFailure(context: HandlerContext, projectPath: string, pack: DatapackId, failed: InstallFailed | undefined): Promise<void> {
    try {
        await recordInstallEnd(context.stateManager, projectPath, pack, failed, new Date());
    } catch (error) {
        context.debugLogger.debug(`[Data Installer] could not record the install's end on the project: ${errorText(error)}`);
    }
}

const errorText = (error: unknown): string => (error instanceof Error ? error.message : String(error));
