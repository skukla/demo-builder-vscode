/**
 * Demo Builder's engine behind the `DatapackEngine` seam: it installs and removes a pack from
 * the extension, over the project's own signed Commerce access (DI-5).
 *
 * The seam was written for the service, which starts a job and is then asked how it is going.
 * This keeps that shape so every screen, the wizard and the agent tools work unchanged: a start
 * answers a job id at once, the work runs here, and the job reads answer from memory, one status
 * per requested kind, as `watchImportJob` expects. A job lives as long as the extension host;
 * the install record on disk is what survives a closed window, so running the install again
 * carries on from it.
 *
 * The request's Commerce credentials are not used: this engine signs with the project's own
 * access, as the ERP work does.
 *
 * An install honours the request's kinds (`askedKinds.ts`). A removal does not take any: it takes
 * what the install record lists, so its checks ask nothing of the pack, which may be long gone.
 *
 * @module features/data-installer/services/demoBuilderEngine/engine
 */

import * as crypto from 'crypto';
import { plainRefusedRemovals, plainSkipped } from '../../plainRows';
import { type DataTypeStatus, ENGINE_PHASES, type ImportStart, type ValidationResult } from '../../types';
import type { DatapackEngine } from '../datapackEngine';
import type { CredentialCheck, ImportRequest, NextDatapack } from '../importRequest';
import { kindsListedWhole } from './adoptedObjects';
import { addedKindsLine, askedRows, missingKinds } from './askedKinds';
import { elsewhere } from './engineElsewhere';
import { type Job, endKind, failRest, stopClock, whereItStands } from './engineJob';
import { type AlsoRemoving, removeRecordedPack, removeReplacedPack } from './engineRemoval';
import { AFTER_PRODUCTS_LINES, alreadyInStoreNote, type NoteLine, noteOf, rowNotesOf } from './installNote';
import { type RecordFiles, nodeRecordFiles, openInstallRecord } from './installRecord';
import { carryInstallRecord } from './installRecordUpdate';
import { resolveEngineTarget, sessionFor } from './installTarget';
import { timed } from './jobClock';
import { type FindLayer, type LayerLookup, applySettingsLayer, layerKept, layerProblems, layerStopWords, layerTroubleLine, lookUpAskedLayer, settingsDoneLine, withLayerRows } from './layerStep';
import { packRootOf, readStoreRoot, underStoreRootLine } from './packRoot';
import { type RootStepAsker, rootStepLine } from './packRootStep';
import { ambiguousKeysLine } from './productLookups';
import { reuseComparison } from './recentComparison';
import { skippedLine } from './refusedRows';
import { refusedRemovalsLine } from './removalRuns';
import { containersLine } from './removers';
import { keptLine, tookOutLine } from './repeatInstall';
import { KINDS_REFUSED, type PackItems, PackRowsError, installPack, packRowProblems, refusedKindsReason, unsupportedKinds } from './runPack';
import { storeRefused } from './storeAccess';
import { STORE_CONFIG_KIND } from './storeConfigKind';
import { checkAfterInstall } from './verifyInstall';
import { plain, PlainError, plainOf, type PlainText } from '@/core/utils/plainText';
import { errorText } from '@/features/app-builder/services/storePreparation/setupContract';
import { NO_TARGET } from '@/features/data-installer/installTarget';
import type { CommerceGet, CommerceSend } from '@/types/commerceWire';
import type { DatapackId, DatapackStoreName } from '@/types/datapack';

/** What this engine needs from the project it installs into. */
export interface DemoBuilderEngineDeps {
    /** The project's signed Commerce access, or why there is none. */
    commerce: () => Promise<{ get: CommerceGet; send: CommerceSend } | { refusal: string }>;
    /** The same, reading Commerce itself and nothing a check kept: what the SC agreed to lose is checked by it (DI-40). `commerce` when absent. */
    freshCommerce?: DemoBuilderEngineDeps['commerce'];
    /** Every row the pack holds, from the store that holds it. What a request installs is decided here. */
    readPack: (id: DatapackId, source: DatapackStoreName) => Promise<PackItems>;
    projectPath: string;
    log: (line: string) => void;
    files?: RecordFiles;
    now?: () => Date;
    /**
     * How an install asks the SC for the one Admin step a pack can leave, and opens the Admin
     * (step 12): `askDuringOperation` and the dashboard's Admin opening, from `buildDatapackEngine`.
     * Absent, the step is left open on the record without a question.
     */
    asker?: RootStepAsker;
    /** Told once when a job ends, however it ends: the activity log's writer (step 14). */
    onJobEnd?: (end: JobEnd) => void;
    /**
     * Runs each job where its questions are shown: the window that started it, when one did
     * (walk F150). Absent, a job runs as it is and asks as `asker` does on its own.
     */
    hostRun?: (work: () => Promise<void>) => Promise<void>;
    /** The pack's settings layer from the library (step 09). Absent, a pack has none. */
    findLayer?: FindLayer;
    /**
     * The Commerce instance `commerce` reaches (`deriveImportInstance` of the project), written on a
     * new install record so a removal from another instance stops (step-07 D6). Not the request's
     * `commerceInstance`: this engine writes through the project's access, whatever a caller names.
     */
    instance?: string;
    /** The datapack the project names now, which an uninstall of another by name leaves alone (DI-40). */
    named?: () => DatapackId | undefined;
    /** The pack's name as the SC knows it, for the engine's sentences; absent, its id's name. */
    nameOf?: (id: DatapackId) => string;
}

/** How one job ended, for the activity log (`engineActivityLog.ts`). */
export interface JobEnd {
    activationId: string;
    operation: 'import' | 'delete';
    request: ImportRequest;
    perType: Record<string, DataTypeStatus>;
    reason?: string;
    /** Why it stopped in Demo Builder's own plain words, when the words were ours (`JobStanding.shown`). */
    shown?: PlainText;
    note?: string;
    /** Where it stopped and the lines the SC read, for the Activity tab's plain words (walk F221). */
    stoppedAt?: string;
    scLines?: PlainText[];
    startedAt: number;
    finishedAt: number;
}

/** What the job is doing at its end; also `detail`, which notifications and agents read. */
const CHECK_PHASE = ENGINE_PHASES.checking;

/** A check's refusal in the engine's own plain words. */
const refusal = (shown: PlainText, reason: string = shown): ValidationResult => ({ valid: false, reason, shown });

/** A check that threw: its raw words for agents, and its plain words when it carried ours. */
function thrownRefusal(error: unknown): ValidationResult {
    const shown = plainOf(error);
    return { valid: false, reason: errorText(error), ...(shown ? { shown } : {}) };
}

async function access(deps: DemoBuilderEngineDeps): Promise<{ get: CommerceGet; send: CommerceSend }> {
    const commerce = await deps.commerce();
    if ('refusal' in commerce) throw new PlainError(storeRefused(commerce.refusal), commerce.refusal);
    return commerce;
}

/** What the SC agreed to lose with an uninstall, and the store to check it against. */
async function agreedOf(deps: DemoBuilderEngineDeps, { agreed }: ImportRequest): Promise<Pick<AlsoRemoving, 'agreed' | 'fresh'>> {
    if (!agreed || agreed.length === 0) return {};
    return { agreed, fresh: (await access({ ...deps, commerce: deps.freshCommerce ?? deps.commerce })).get };
}

/** Every reason the pack's and its layer's rows cannot be installed, before the first write. */
function rowProblems(items: PackItems, lookup: LayerLookup, websiteCode: string): string[] {
    return [...packRowProblems(items, websiteCode), ...layerProblems(lookup, websiteCode).map((problem) => problem.raw)];
}

/** This import, as the removal of the pack it replaces is told of it. */
const nextOf = ({ id, target, sameDatapack }: ImportRequest): NextDatapack => ({ pack: id, ...(target ? { target } : {}), ...(sameDatapack ? { sameDatapack } : {}) });

/**
 * DI-43: this version installed again over its own finished record, or a save's: what that record does
 * not list, of a type it lists whole, came after the datapack. An update's record is the older version's,
 * whose new rows the store may have had before, so it lists no type whole; so is the record a replace
 * hands on, with what of the older version stayed (`carryWhatStayed`), dated the day it was handed on.
 */
const foundCameAfter = (request: ImportRequest, record: Parameters<typeof kindsListedWhole>[0]): ReadonlySet<string> =>
    request.updates || request.replaces ? new Set() : kindsListedWhole(record);

/** Install: the target, the rows, then each kind in order, its status moving as it runs. */
async function runInstall(deps: DemoBuilderEngineDeps, request: ImportRequest, job: Job): Promise<void> {
    const wanted = request.target;
    if (!wanted) throw new PlainError(NO_TARGET);
    const conflict = await timed(deps.log, `Install of ${request.id.name}: checked other websites`, () => elsewhere(deps, request, wanted));
    if (conflict) throw new PlainError(conflict);
    if (request.updates) await carryInstallRecord(deps.files ?? nodeRecordFiles, deps.projectPath, request.updates, request.id); // U1: only changes
    job.phase = ENGINE_PHASES.reading;
    const all = await timed(deps.log, `Install of ${request.id.name}: read the datapack`, () => deps.readPack(request.id, request.source ?? 'installer'));
    const items = askedRows(all, request.dataTypes);
    const lookup = await lookUpAskedLayer(deps.findLayer, request.id, all, request.dataTypes);
    const missing = missingKinds(request, withLayerRows(all, lookup));
    if (missing) throw new PlainError(missing);
    const refused = layerProblems(lookup, wanted.websiteCode);
    if (refused.length > 0) throw new PackRowsError(rowProblems(items, lookup, wanted.websiteCode));
    const commerce = await access(deps);
    // Walk F97: the pack this replaces goes first, once this one is known to install; a removal that fails installs nothing.
    const replaced = request.replaces ? await removeReplacedPack(job, commerce, deps.files ?? nodeRecordFiles, { ...deps, pack: request.replaces, next: nextOf(request), ...(await agreedOf(deps, request)) }) : undefined;
    const target = await resolveEngineTarget(commerce.get, wanted);
    const session = sessionFor(target);
    // Step 12: whether another store shows this store's root decides where a pack's own root goes.
    if (packRootOf(items.categories)) session.storeRoot = await readStoreRoot(commerce.get, wanted);
    const now = deps.now ?? (() => new Date());
    const recorder = await openInstallRecord(deps.files ?? nodeRecordFiles, deps.projectPath, request.id, () => now().toISOString(), wanted, deps.instance);
    session.foundCameAfter = foundCameAfter(request, recorder);
    let current: string | undefined;
    const progress = (line: string): void => void (job.detail = line);
    const ctx = { ...commerce, recorder, session, log: deps.log, asker: deps.asker, progress };
    // Reading what an earlier install made, before the first kind: the long wait of an install run again.
    job.phase = ENGINE_PHASES.comparing;
    const earlier = reuseComparison(deps, request.id, wanted);
    const outcome = await installPack(ctx, items, (kind) => {
        // Its rows are in, so the last kind's clock stops; it stays in progress to the end, while
        // the engine takes out what the pack dropped and reads back what it wrote.
        job.phase = kind === undefined ? ENGINE_PHASES.recording : undefined;
        if (kind === undefined) {
            job.finishing = true;
            return stopClock(job, current);
        }
        endKind(job, current);
        current = kind;
        job.kindStartedAt = Date.now();
        job.perType[kind] = 'processing';
        job.detail = undefined;
    }, earlier);
    // Walk U2.2: an install that created nothing still installed the pack, so it leaves a record.
    await recorder.keep();
    job.detail = undefined;
    // The last kind stays in progress through the layer: the watcher ends when every kind asked for
    // has, and the note says what the layer did (step 09).
    if (lookup.state === 'found') job.phase = ENGINE_PHASES.settings;
    const layerStopped = await applySettingsLayer(ctx, lookup);
    if (STORE_CONFIG_KIND in job.perType && lookup.state === 'found') job.perType[STORE_CONFIG_KIND] = layerStopped ? 'error' : 'success';
    if (layerStopped) {
        // The settings are the one kind that can fail without stopping the job: its row says why.
        job.reason = errorText(layerStopped.cause);
        job.shown = layerStopped.said;
        job.stoppedAt = STORE_CONFIG_KIND;
    }
    // The last kind stays in progress through the check too, so whatever waits on the install waits for it.
    job.detail = job.phase = CHECK_PHASE;
    const checked = await checkAfterInstall(ctx, items, outcome.kept, outcome.productsRead);
    job.detail = job.phase = undefined;
    job.check = checked.check;
    Object.assign(job, noteOf([
        [replaced?.note, false],
        [addedKindsLine(all, request.dataTypes), false],
        [skippedLine(session.skipped), false],
        [tookOutLine(outcome.tookOut), true],
        [refusedRemovalsLine(outcome.notTakenOut, 'Installing'), false],
        [keptLine([...outcome.kept, ...layerKept(lookup, ctx)]), true],
        [alreadyInStoreNote(recorder.created), true],
        [containersLine(outcome.containers), true],
        [settingsDoneLine(lookup, ctx), false],
        [layerTroubleLine(lookup, layerStopped && layerStopWords(layerStopped)), true],
        [underStoreRootLine(outcome.rootPlacement, items.categories, session.storeRoot), false],
        [rootStepLine(outcome.rootStep), outcome.rootStep?.state !== 'done'],
        [ambiguousKeysLine(session.ambiguousCategoryKeys), false],
        [checked.line, false],
        ...(outcome.productsWritten ? AFTER_PRODUCTS_LINES.map((line): NoteLine => [line, false]) : []),
    ], [...plainSkipped(session.skipped), ...plainRefusedRemovals(outcome.notTakenOut, 'Installing'), ...(replaced?.scLines ?? [])]));
    if (outcome.productsWritten) job.searchDelay = AFTER_PRODUCTS_LINES[0];
    const rowNotes = rowNotesOf(session.skipped);
    if (Object.keys(rowNotes).length > 0) job.rowNotes = rowNotes;
    job.skipped = session.skipped;
    endKind(job, current);
}

/** Run a job in the background, ending every requested kind terminal whatever happens. */
function start(deps: DemoBuilderEngineDeps, jobs: Map<string, Job>, request: ImportRequest, operation: JobEnd['operation'], work: (job: Job) => Promise<void>): ImportStart {
    const activationId = `demo-builder-${crypto.randomUUID()}`;
    const job: Job = { perType: Object.fromEntries(request.dataTypes.map((kind) => [kind, 'pending' as DataTypeStatus])), timings: {}, startedAt: Date.now() };
    jobs.set(activationId, job);
    const run = (): Promise<void> => work(job);
    void (deps.hostRun ? deps.hostRun(run) : run())
        .catch((error: unknown) => {
            deps.log(`[Data Installer] Demo Builder engine: ${request.id.name}@${request.id.version} stopped: ${errorText(error)}`);
            failRest(job, error);
        })
        .finally(() => {
            job.finishedAt = Date.now();
            const { perType, reason, shown, note, startedAt, finishedAt, stoppedAt, scLines } = job;
            const said = {
                ...(stoppedAt ? { stoppedAt } : {}),
                ...(scLines ? { scLines } : {}),
                ...(shown ? { shown } : {}),
            };
            deps.onJobEnd?.({ activationId, operation, request, perType: { ...perType }, reason, note, ...said, startedAt, finishedAt });
        });
    return { activationId };
}

/**
 * The engine, for one project.
 *
 * @param deps - the project's Commerce access, where its packs are read from, and its path
 * @returns a `DatapackEngine` the screens drive as they drive the service's
 */
export function demoBuilderEngine(deps: DemoBuilderEngineDeps): DatapackEngine {
    const jobs = new Map<string, Job>();
    return {
        async checkCredentials(): Promise<CredentialCheck> {
            try {
                await (await access(deps)).get('store/websites');
                return { usable: true };
            } catch (error) {
                return { usable: false, reason: errorText(error) };
            }
        },
        async validateImport(request): Promise<ValidationResult> {
            try {
                if (!request.target) return refusal(NO_TARGET);
                const unsupported = unsupportedKinds(Object.fromEntries(request.dataTypes.map((kind) => [kind, null])));
                if (unsupported.length > 0) return refusal(KINDS_REFUSED, refusedKindsReason(unsupported));
                const conflict = await elsewhere(deps, request, request.target);
                if (conflict) return refusal(conflict);
                // Step 14 item 2: the pack's rows, every kind's, as the install checks them before its first write.
                const all = await deps.readPack(request.id, request.source ?? 'installer');
                const items = askedRows(all, request.dataTypes);
                const lookup = await lookUpAskedLayer(deps.findLayer, request.id, all, request.dataTypes);
                const missing = missingKinds(request, withLayerRows(all, lookup));
                if (missing) return refusal(missing);
                const problems = rowProblems(items, lookup, request.target.websiteCode);
                if (problems.length > 0) return thrownRefusal(new PackRowsError(problems, 'would be'));
                await resolveEngineTarget((await access(deps)).get, request.target);
                return { valid: true };
            } catch (error) {
                return thrownRefusal(error);
            }
        },
        async validateRemoval(request): Promise<ValidationResult> {
            try {
                // The one thing a removal needs of the request: that the store it names is where the record says.
                const conflict = request.target ? await elsewhere(deps, request, request.target, plain('Choose that one to uninstall it.')) : undefined;
                if (conflict) return refusal(conflict);
                await access(deps);
                return { valid: true };
            } catch (error) {
                return thrownRefusal(error);
            }
        },
        startImport: async (request) => start(deps, jobs, request, 'import', (job) => runInstall(deps, request, job)),
        startDelete: async (request) =>
            start(deps, jobs, request, 'delete', async (job) => {
                const progress = (line: string): void => void (job.detail = line);
                const after = {
                    ...(request.alsoLeaving ? { alsoLeaving: request.alsoLeaving } : {}), ...(request.next ? { next: request.next } : {}),
                    ...(request.leftoversOn ? { websites: request.leftoversOn } : {}), ...(request.target ? { website: request.target.websiteCode } : {}),
                    current: deps.named?.(),
                    ...(await agreedOf(deps, request)),
                };
                const result = await removeRecordedPack(await access(deps), deps.files ?? nodeRecordFiles, { projectPath: deps.projectPath, pack: request.id, log: deps.log, progress, instance: deps.instance, name: deps.nameOf?.(request.id), ...after });
                // The last count stays until the result replaces it (owner, 2026-11-16): cleared, the
                // window fell back to its first line for the moment before the end.
                job.note = result.note;
                if (result.scLines.length > 0) job.scLines = result.scLines;
                if (result.detached) job.detached = result.detached;
                if (result.leftInStore) job.leftInStore = true;
                if (result.keptRoot) job.keptRoot = result.keptRoot;
                for (const kind of Object.keys(job.perType)) job.perType[kind] = 'success';
            }),
        async getJobStatus(activationId) {
            const job = jobs.get(activationId);
            return {
                activationId,
                perType: { ...(job?.perType ?? {}) },
                hasRecord: job !== undefined,
                ...(job?.note ? { note: job.note } : {}),
                ...(job?.detail ? { detail: job.detail } : {}),
                ...(job?.leftInStore ? { leftInStore: true } : {}),
                ...(job?.keptRoot ? { keptRoot: job.keptRoot } : {}),
                ...(job && Object.keys(job.timings).length > 0 ? { timings: { ...job.timings } } : {}),
                ...(job?.check ? { check: job.check } : {}),
                ...(job ? whereItStands(job) : {}),
                ...(job?.skipped && job.skipped.length > 0 ? { skipped: job.skipped.map(({ kind, key, reason, cause }) => ({ kind, key, reason, ...(cause ? { cause } : {}) })) } : {}),
                ...(job?.finishedAt !== undefined ? { processingTimeMs: job.finishedAt - job.startedAt } : {}),
            };
        },
        async getJobFailureReason(activationId) {
            const reason = jobs.get(activationId)?.reason;
            return reason ? { error: reason } : undefined;
        },
    };
}
