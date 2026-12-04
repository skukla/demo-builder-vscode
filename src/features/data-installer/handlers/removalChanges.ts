/**
 * What a removal does about the SC's changes (datapack-engine step 05). One path for every door:
 * the job window's Uninstall and Switch, `uninstall_datapack`, and a project reset or Edit that removes
 * the pack.
 *
 * It finds changes with the preview's own read (`previewChanges`) and saves them with the save
 * itself (`openSave`, `saveIntoFor`, `saveToPack`): Save, a new version of the demo's pack when it
 * is the SC's, else Save As under the name sent, the previous version kept either way. Saving moves
 * the install record onto that version, so the removal that follows has to be of the saved
 * version; the caller is told which it is.
 *
 * A pack with no install record (the Data Installer service installed it) has no record of changes,
 * so nothing here applies to it, and its removal then points to Clear Demo Data. Objects recorded before hashes
 * were kept are not counted as changed: nothing can tell.
 *
 * @module features/data-installer/handlers/removalChanges
 */

import { type ChangesAnswer, type DatapackRemovalChanges, type DatapackRemovalScope, type RemovalHolder, changesFromPreview, changesSentence } from '../removalChanges';
import { changesOnRemoval } from '../services/dataInstallerConfig';
import { madeByEngine } from '../services/demoBuilderEngine/adoptedObjects';
import { addedSinceInstall } from '../services/demoBuilderEngine/demoAdditions';
import { type InstallRecord, InstallRecordError, nodeRecordFiles, readInstallRecord } from '../services/demoBuilderEngine/installRecord';
import { leftoversOf, readRemovalRecord } from '../services/demoBuilderEngine/installRecordUpdate';
import { kindsOnRecord } from '../services/demoBuilderEngine/packRemoval';
import { previewChanges } from '../services/demoBuilderEngine/storeChanges';
import { packKindOf } from '../services/demoBuilderEngine/storeCopies';
import { isSamePack } from '../services/importRequest';
import { followSave } from '../services/shownHolders';
import { installedElsewhere } from './installedElsewhere';
import { failure, saveIntoFor, saveToPack } from './packSave';
import { showAdded } from './removalAdded';
import { openProjectStore, openSave, readPayload, savedFrom, type StoreChangesPayload } from './storeChangesHandlers';
import { reportPhase } from '@/core/utils/agentPhaseChannel';
import { readWebsiteName } from '@/core/utils/commerceNames';
import { DATAPACK_OPERATION_ID } from '@/core/utils/operationIds';
import { OPERATION_STAGES } from '@/core/utils/operationStages';
import { packStage } from '@/core/utils/packStage';
import { plain, plainLine, plainName, type PlainText, rawBehind } from '@/core/utils/plainText';
import { pushOperationProgress, startModalRun } from '@/core/vscode/operationProgress';
import type { Project } from '@/types/base';
import type { DatapackId, DatapackStoreName } from '@/types/datapack';
import { ErrorCode } from '@/types/errorCodes';
import { defineHandlers, type HandlerContext, type HandlerResponse } from '@/types/handlers';
import type { SaveStoreChangesResult } from '@/types/webviewRequests';

/** What an uninstall of this pack goes by: its record and what earlier datapacks left in this Commerce instance. */
export function removalRecordOf(project: Project, pack: DatapackId): Promise<InstallRecord | undefined> {
    return readRemovalRecord(nodeRecordFiles, project.path, pack, leftoversOf(project));
}

/** What a removal is asked to do about changes. */
export interface RemovalChangesRequest {
    pack: DatapackId;
    source?: DatapackStoreName;
    /** The caller's answer. Absent: read, and let the setting or `unanswered` decide. */
    answer?: ChangesAnswer;
    /** With changes found and no answer: ask (an agent) or save (a door whose question was already asked). */
    unanswered: 'refuse' | 'keep';
    /** Save As: the name for a new datapack, when the demo's pack is not the SC's. */
    saveAs?: { displayName?: unknown };
}

/** The version a save made: what the removal has to be of, and the sentence it ended on. */
export interface SavedFirst {
    id: DatapackId;
    dataTypes: string[];
    note: PlainText;
    /** The pack saved into, as the SC knows it; a reset's row names it (owner, 2026-11-14). */
    displayName?: string;
}

/** The store to read the installed version from: the one named, else the one the project records. */
function installedIn(project: Project, pack: DatapackId, named: DatapackStoreName | undefined): DatapackStoreName {
    return savedFrom(project, pack, named) ?? 'installer';
}

/** Whether Demo Builder's engine installed this pack in this project: only then is anything known. */
const hasRecord = async (project: Project, pack: DatapackId): Promise<boolean> =>
    (await readInstallRecord(nodeRecordFiles, project.path, pack)) !== undefined;

/**
 * What a removal of this pack would lose, or the response to answer instead. Writes nothing.
 *
 * @param withAdded - also what was added by hand since the install: Save Changes counts it ("2
 *   added"), a removal does not, since an uninstall leaves it in Commerce (step-07 E1). Products and
 *   categories the pack did not make that sit in a pack shared catalog the removal would then delete
 *   are taken out of that catalog first (`catalogDetach.ts`, DI-25); any other catalog is not touched
 */
async function readChanges(context: HandlerContext, project: Project, pack: DatapackId, source: DatapackStoreName | undefined, withAdded = false): Promise<DatapackRemovalChanges | { response: HandlerResponse }> {
    const alwaysSave = changesOnRemoval() === 'save';
    if (!(await hasRecord(project, pack))) return { count: 0, kinds: [], alwaysSave };
    // The check reads Commerce itself and keeps it for the save and uninstall after it (walk F128).
    const store = await openProjectStore(context, 'remember');
    if ('response' in store) return store;
    const answer = { alwaysSave, ...(await whereSaved(context, store)) };
    try {
        const from = installedIn(project, pack, source);
        const changes = changesFromPreview(await previewChanges(store.deps, pack, from));
        const added = withAdded ? { added: await addedSinceInstall(store.deps, pack, savedFrom(project, pack, source)) } : {};
        const commerce = await store.deps.commerce();
        const websiteName = 'get' in commerce ? await readWebsiteName(commerce.get, store.deps.target?.websiteCode) : undefined;
        return {
            ...changes,
            ...(changes.count > 0 ? { sentence: changesSentence(changes.kinds) } : {}),
            ...answer,
            ...added,
            ...(websiteName ? { websiteName } : {}),
        };
    } catch (error) {
        return { response: failure(context, error, plain('Commerce could not be read.')) };
    }
}

/**
 * What removing a project's pack would lose, for any project rather than only the open one: what a
 * batch reset reads before it asks (owner, 2026-11-04). Writes nothing; nothing when the project
 * has no pack or its store could not be read.
 */
export async function readRemovalChangesOf(context: HandlerContext, project: Project): Promise<DatapackRemovalChanges | undefined> {
    const held = project.datapack;
    if (!held) return undefined;
    const changes = await readChanges(contextForProject(context, project), project, { name: held.name, version: held.version }, held.store);
    return 'response' in changes ? undefined : changes;
}

/** Where a save of the changes would go: the demo's pack by name (Save); none when it needs a name (Save As). */
async function whereSaved(context: HandlerContext, store: Parameters<typeof saveIntoFor>[1]): Promise<{ packName?: string }> {
    const into = await saveIntoFor(context, store, undefined);
    return 'response' in into ? {} : { packName: into.displayName };
}

/**
 * The record has moved on: an earlier save made a pack from this one, or a newer version of it, so
 * the data is that version's now. Sending the old name on would ask the service to delete by name.
 */
async function movedOn(project: Project, pack: DatapackId): Promise<HandlerResponse | undefined> {
    const held = project.datapack;
    if (!held || isSamePack(held, pack) || (await hasRecord(project, pack))) return undefined;
    const madeFromIt = held.origin !== undefined && isSamePack(held.origin, pack);
    const olderVersion = held.name === pack.name;
    if (!madeFromIt && !olderVersion) return undefined;
    if (!(await hasRecord(project, held))) return undefined;
    return {
        success: false,
        error: plainLine`What this datapack put in Commerce was saved to ${plainName(held.name)}@${plainName(held.version)}, the datapack this demo now uses, so uninstall that one instead. Nothing was uninstalled.`,
        code: ErrorCode.INVALID_OPERATION,
    };
}

/** Save the store's copy now, reporting its stages; or the response saying why nothing was removed. */
async function saveFirst(context: HandlerContext, request: RemovalChangesRequest, report: (stage: string) => void): Promise<{ saved: SavedFirst } | { response: HandlerResponse }> {
    const payload: StoreChangesPayload = { datapackName: request.pack.name, version: request.pack.version, ...(request.source ? { source: request.source } : {}) };
    // The removal's changes check just read Commerce, and the SC answered it: the save keeps that read (F128).
    const opened = await openSave(context, payload, 'reuse');
    if ('response' in opened) return { response: notSaved(opened.response) };
    const into = await saveIntoFor(context, opened, request.saveAs);
    if ('response' in into) return { response: { ...into.response, code: ErrorCode.CHANGES_NEED_ANSWER } };
    const result = await saveToPack(context, opened, into, report);
    if (!result.success) return { response: notSaved(result) };
    const data = result.data as SaveStoreChangesResult;
    const named = data.displayName ? { displayName: data.displayName } : {};
    followSave(opened.project.path, request.pack, { name: data.datapackName, version: data.version });
    return { saved: { id: { name: data.datapackName, version: data.version }, dataTypes: Object.keys(data.counts), note: data.message, ...named } };
}

/** A save that stopped: nothing is removed, and the confirm can say why. */
function notSaved(response: HandlerResponse): HandlerResponse {
    return { ...response, success: false, code: ErrorCode.CHANGES_NOT_SAVED };
}

/** No answer, and something to lose: name it, and remove nothing. */
function askFor(changes: DatapackRemovalChanges): HandlerResponse {
    return {
        success: false,
        error: changes.sentence ? plainLine`${changes.sentence} Nothing was uninstalled.` : plain('Nothing was uninstalled.'),
        // How to answer: words only an agent reads.
        agentDetail:
            'Tell the user, then call again with changes:"keep" to save them first ' +
            `(${changes.packName ? `into ${changes.packName}` : 'as a new datapack of theirs: also send saveAs with the name the user gives it'}), ` +
            'or changes:"drop" to lose them.',
        code: ErrorCode.CHANGES_NEED_ANSWER,
        data: {
            changes: changes.kinds,
            ...(changes.sentence ? { sentence: changes.sentence } : {}),
            ...(changes.packName ? { packName: changes.packName } : {}),
        },
    };
}

/**
 * A read that failed is never "nothing changed". The person reads why, in plain words: every
 * response `readChanges` answers is already plain (the store-read `failure`, the org guard, the
 * write-access gate), and some say what to do ("Use Switch IMS Org"). The instruction meant only
 * for an agent goes in `agentDetail` (PL-124 slice 3). The sentence is marked plain: its own words,
 * and the plain error it carries.
 */
function couldNotCheck(response: HandlerResponse): HandlerResponse {
    return {
        ...response,
        error: response.error
            ? plainLine`Couldn't check what changed since this datapack was installed. ${response.error} Nothing was uninstalled.`
            : plain("Couldn't check what changed since this datapack was installed. Nothing was uninstalled."),
        agentDetail: 'Call again with changes:"drop" to uninstall it anyway, losing any changes.',
    };
}

/**
 * Settle the SC's changes before a removal: save them, ask, or find nothing to do.
 *
 * @param context - the handler context; its current project is the one removed from
 * @param request - the pack and what the caller answered
 * @param report - told each stage of a save
 * @returns the version saved, if one was (the removal must be of it), or the response to answer
 *   instead, in which case nothing has been removed
 */
export async function settleChangesBeforeRemoval(
    context: HandlerContext,
    request: RemovalChangesRequest,
    report: (stage: string) => void,
): Promise<{ saved?: SavedFirst } | { response: HandlerResponse }> {
    const project = await context.stateManager.getCurrentProject();
    if (!project) return {};
    // Installed on another Commerce instance: nothing is saved or removed from this one (step-07 D6).
    const elsewhere = await installedElsewhere(context, project, request.pack);
    if (elsewhere) return { response: elsewhere };
    const moved = await movedOn(project, request.pack);
    if (moved) return { response: moved };
    if (!(await hasRecord(project, request.pack)) || request.answer === 'drop') return {};
    if (request.answer === 'keep') return saveFirst(context, request, report);
    const changes = await readChanges(context, project, request.pack, request.source);
    if ('response' in changes) return { response: couldNotCheck(changes.response) };
    if (changes.count === 0) return {};
    // Saving without asking needs somewhere to save: the demo's own pack, or a name already given.
    const canSave = changes.packName !== undefined || request.saveAs !== undefined;
    if ((request.unanswered === 'keep' || changes.alwaysSave) && canSave) return saveFirst(context, request, report);
    return { response: askFor(changes) };
}

/**
 * Where a save's stages go while a removal waits on it: the shared progress channel, which reaches
 * the window and the notification that takes over if the SC closes it, and the agent's chat. The
 * window is named at the first stage, so a removal with nothing to save sends it nothing.
 */
export function removalStageReporter(context: HandlerContext): (stage: string) => void {
    let named = false;
    return (stage) => {
        if (!named) startModalRun(DATAPACK_OPERATION_ID, context.sendMessage);
        named = true;
        reportPhase(stage);
        void pushOperationProgress({ id: DATAPACK_OPERATION_ID, state: 'running', stage });
    };
}

/** The stage a removal is on once the save has finished, named for the pack when known (owner, 2026-11-16). */
export function startingRemovalStage(name: string | undefined): string {
    return packStage(OPERATION_STAGES.removingDatapack, name);
}

/**
 * This context, with `project` as its current project. A project reset can be started from the
 * projects list, for a project other than the one the pointer on disk names, and everything a save
 * opens asks for the current one. A save's record lands on this same object, so the removal that
 * follows reads the version saved.
 */
export function contextForProject(context: HandlerContext, project: Project): HandlerContext {
    const stateManager = Object.create(context.stateManager) as HandlerContext['stateManager'];
    stateManager.getCurrentProject = async () => project;
    return { ...context, stateManager };
}

/**
 * What an uninstall of this pack takes, when Demo Builder's engine installed it: read from the record
 * alone. For the uninstall, less what the store had before, which it leaves (walk F187); for Save
 * Changes, all the datapack follows.
 */
async function removalScope(project: Project | undefined, pack: DatapackId, uninstall: boolean): Promise<DatapackRemovalScope> {
    // An uninstall also takes what earlier datapacks left in the store (DI-40).
    const read = project ? await (uninstall ? removalRecordOf(project, pack) : readInstallRecord(nodeRecordFiles, project.path, pack)) : undefined;
    if (!read) return { kinds: null };
    const record = uninstall ? { ...read, created: madeByEngine(read.created) } : read;
    const counts = new Map<string, number>();
    for (const object of [...record.created, ...(record.pending ?? [])]) {
        const kind = packKindOf(object.kind);
        counts.set(kind, (counts.get(kind) ?? 0) + 1);
    }
    return { kinds: kindsOnRecord(record).map((kind) => ({ kind, count: counts.get(kind) ?? 0 })) };
}

/** The different datapack a switch installs next, when the window names one. */
function nextOf({ next }: StoreChangesPayload): DatapackId | undefined {
    return typeof next?.name === 'string' && typeof next.version === 'string' ? { name: next.name, version: next.version } : undefined;
}

/** The Uninstall question's reads: what an uninstall of this pack would take, and would lose. Write nothing. */
export const removalChangesHandlers = defineHandlers({
    'get-datapack-removal-scope': async (context: HandlerContext, payload?: StoreChangesPayload): Promise<HandlerResponse> => {
        const input = readPayload(payload);
        if ('error' in input) return { success: false, error: input.error };
        try {
            return { success: true, data: await removalScope(await context.stateManager.getCurrentProject(), input.pack, payload?.removal === true) };
        } catch (error) {
            // Its own sentence; the raw words behind it (a file path) are for agents.
            if (error instanceof InstallRecordError) return { success: false, error: error.plain, agentDetail: rawBehind(error) };
            throw error;
        }
    },
    'get-datapack-removal-changes': async (context: HandlerContext, payload?: StoreChangesPayload): Promise<HandlerResponse> => {
        const input = readPayload(payload);
        if ('error' in input) return { success: false, error: input.error };
        const project = await context.stateManager.getCurrentProject();
        if (!project) return { success: false, error: plain('Open a project before uninstalling a datapack.') };
        const changes = await readChanges(context, project, input.pack, input.source, payload?.added === true);
        // Read after the changes, whose reads it reuses; it keeps none of its own, so the uninstall reads those afresh.
        // Asked about even when the changes could not be read: an uninstall without saving is still offered then.
        const holders: { holders?: RemovalHolder[] } = payload?.holders === true ? { holders: await showAdded(context, project, input.pack, nextOf(payload)) } : {};
        if ('response' in changes) return { ...changes.response, ...(holders.holders ? { data: holders } : {}) };
        return { success: true, data: { ...changes, ...holders } };
    },
});
