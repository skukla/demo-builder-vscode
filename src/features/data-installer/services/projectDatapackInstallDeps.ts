/**
 * The live wiring behind {@link installSampleData}.
 *
 * Kept apart from the orchestration on purpose: `projectDatapackInstall` decides WHAT
 * happens and is testable without a service, while this is the part that needs a
 * write client, a token and a poller. Splitting them is what lets every branch —
 * refusal, partial import, empty inventory — have a test that runs in
 * milliseconds.
 *
 * @module features/data-installer/services/projectDatapackInstallDeps
 */

import { resolveDataInstallerAccess, resolveDatapackAccess } from '../handlers/dataInstallerHandlers';
import { SERVICE_REMOVAL_UNAVAILABLE, libraryReads } from '../handlers/libraryReads';
import { INSTALL_REJECTED, refusalWords, UNINSTALL_REJECTED } from '../plainFailure';
import { dataTypeLabel } from '../ui/dataTypeLabel';
import { buildDatapackEngine, installedByDemoBuilder } from './buildDatapackEngine';
import type { DatapackEngine } from './datapackEngine';
import { nodeRecordFiles } from './demoBuilderEngine/installRecord';
import { leftoversOf, readRemovalRecord } from './demoBuilderEngine/installRecordUpdate';
import { kindsOnRecord } from './demoBuilderEngine/packRemoval';
import { watchImportJob } from './importJobRunner';
import type { ImportRequest } from './importRequest';
import type { SampleDataDeps } from './projectDatapackInstall';
import { DATAPACKS_UNAVAILABLE } from './recordedPack';
import { PollingService } from '@/core/shell/pollingService';
import { PlainError, plain, type PlainText } from '@/core/utils/plainText';
import { orgGuard } from '@/features/authentication/services/projectOrgGuard';
import type { Project } from '@/types/base';
import type { DatapackStoreName } from '@/types/datapack';
import type { HandlerContext } from '@/types/handlers';

/** What this deps set is being built for. */
export type SampleDataMode = 'install' | 'remove';

/**
 * Build the dependency set for one sample-data job.
 *
 * `mode` exists because this builder serves BOTH `installSampleData` and
 * `removeSampleData`, and the name the poller logs is phrased by it.
 *
 * It used to be hardcoded to the install wording, so a reset's REMOVAL logged
 * `data-installer import <id>` on every poll, and its progress bar said
 * "Installing" while deleting (found 2026-08-17). The progress line's wording now
 * comes from each surface's step in the stage table ("Installing the datapack",
 * Reset's removal step), so the report below carries only the counts.
 */
/**
 * One live progress update for a sample-data job. Callers compose it for
 * their surface (`typesLine`): the types done and the ones processing go on
 * the line under the surface's step.
 */
export interface SampleDataProgress {
    /** Types finished (success or error). */
    done: number;
    /** Total types in the job. */
    total: number;
    /** Friendly labels of the types processing RIGHT NOW (often one). */
    processing: string[];
    /** The engine's detail: an uninstall's "Preparing to uninstall" or "1,200 of 2,046 products" (walk F161). */
    detail?: string;
}

export function buildSampleDataDeps(
    context: HandlerContext,
    project: Project,
    report: (progress: SampleDataProgress) => void,
    mode: SampleDataMode = 'install',
): SampleDataDeps {
    // One engine for the whole job: Demo Builder's keeps its jobs in memory, so the engine
    // that starts one has to be the engine that is asked how it is going.
    let built: Promise<DatapackEngine> | undefined;
    const engineOnce = (): Promise<DatapackEngine> => (built ??= engine(context, project, mode));
    return {
        // What the service HOLDS, which is the detail plus a batch item lookup —
        // the same pairing `get-datapack-detail` does. A pack can DECLARE a type
        // the service stores no item for, and asking for it imports nothing while
        // reporting a failure that is not one.
        // Asked of the store that holds the pack: the Data Installer unless the project
        // recorded the library.
        inventory: async ({ store, ...id }) => {
            const held = async (from: DatapackStoreName): Promise<string[] | { said: PlainText }> => {
                const access = await resolveDataInstallerAccess(context, from);
                if (!access.ok) {
                    const said = access.response.error ?? DATAPACKS_UNAVAILABLE;
                    // The guard's own line for a Data Installer that is off is debug (DI-23), and this
                    // project needs it. The library is only the first try.
                    if (from === 'installer') context.logger.warn(`[Data Installer] ${id.name} could not be read: ${said}`);
                    return { said };
                }
                const detail = await access.client.getDatapackDetail(id);
                if (detail.dataTypes.length === 0) return [];
                return (await access.client.batchGetDataItems(id, detail.dataTypes)).present;
            };
            if (store === 'library') return held('library');
            // The datapack store's copy first, as the install reads it (`readPackItems`).
            const fromStore = await held('library').catch(() => []);
            return 'said' in fromStore || fromStore.length === 0 ? held('installer') : fromStore;
        },

        startImport: async (request) => startChecked(await engineOnce(), request, 'install'),

        // Where the pack went, for a removal when the project names no website and store view now, and what goes.
        installRecordOf: async (pack) => {
            const record = await readRemovalRecord(nodeRecordFiles, project.path, pack, leftoversOf(project));
            if (!record) return undefined;
            const kinds = kindsOnRecord(record);
            return { ...(record.target ? { target: record.target } : {}), ...(kinds.length > 0 ? { kinds } : {}) };
        },

        // The Reset workflow's half. Same request, same engine, different verb.
        startDelete: async (request) => startChecked(await engineOnce(), request, 'remove'),

        /**
         * Polls through the engine, the one that started the job and keeps it in memory.
         *
         * `watchImportJob` needs a `JobStatusSource` — `getJobStatus` and
         * `getJobFailureReason` — and those live on `DataInstallerClient`. This
         * passed the WRITE client through `client as never`, which has neither, so
         * every poll threw `TypeError: e.getJobStatus is not a function`.
         *
         * Observed live 2026-08-17: a reset's delete was accepted (202) and then
         * polled to nothing, once per backoff step, with the job left unwatched.
         * The import path next door already passed `access.client` uncast; this is
         * the same call, made the same way. Another cast, another silent mismatch.
         */
        watch: async ({ activationId, requestedTypes, operation, onProgress }) => {
            const result = await watchImportJob({
                client: await engineOnce(),
                activationId,
                requestedTypes,
                polling: new PollingService(),
                operation: operation ?? (mode === 'remove' ? 'reset' : 'import'),
                ...(onProgress ? { onProgress } : {}),
            });
            return {
                outcome: result.outcome,
                perType: result.perType,
                ...(result.reason ? { reason: result.reason } : {}),
                ...(result.shown ? { shown: result.shown } : {}),
                ...(result.leftInStore ? { leftInStore: true } : {}),
                ...(result.note ? { note: result.note } : {}),
                ...(result.scLines?.length ? { scLines: result.scLines } : {}),
                ...(result.detached ? { detached: result.detached } : {}),
            };
        },

        onProgress: (perType, detail) => {
            const entries = Object.entries(perType);
            report({
                ...(detail ? { detail } : {}),
                done: entries.filter(
                    ([, state]) => state === 'success' || state === 'error',
                ).length,
                total: entries.length,
                processing: entries
                    .filter(([, state]) => state === 'processing')
                    .map(([code]) => dataTypeLabel(code)),
            });
        },
    };
}

/** When the org guard refuses without saying why. */
const ORG_REFUSED = plain("Your Adobe sign-in isn't in the org that owns this project's Commerce store.");

/** What the check's refusal says when it gives no reason: the handler path's words. */
const REFUSED: Record<SampleDataMode, PlainText> = {
    install: INSTALL_REJECTED,
    remove: UNINSTALL_REJECTED,
};

/**
 * Check the request with the engine's dry run, then start it: the order the Data Installer
 * screen and the agent's tools use (`runAndWatch`), whose comment says the dry run is "the only
 * thing that will tell us this request is malformed". Creation and reset started theirs with no
 * check until PL-104 fix 3. A refusal throws, and `runSampleDataJob` reports it as the reason.
 */
async function startChecked(
    engine: DatapackEngine,
    request: ImportRequest,
    mode: SampleDataMode,
): Promise<{ activationId: string }> {
    const verdict = mode === 'remove'
        ? await engine.validateRemoval(request)
        : await engine.validateImport(request);
    if (!verdict.valid) {
        // The engine's own refusal as it wrote it, else Commerce's translated, else ours; the raw
        // reason stays the error's message, for the log.
        const shown = refusalWords(verdict, REFUSED[mode]);
        throw new PlainError(shown, verdict.reason ?? shown);
    }
    return mode === 'remove' ? engine.startDelete(request) : engine.startImport(request);
}

/** The engine, built the way the import handlers build it (`buildDatapackEngine`). */
async function engine(context: HandlerContext, project: Project, mode: SampleDataMode): Promise<DatapackEngine> {
    const access = await resolveDatapackAccess(context);
    // Demo Builder's own refusals are thrown as plain words, so every screen says them as they are
    // (`PlainError`; fourth review F1).
    if (!access.ok) {
        throw new PlainError(DATAPACKS_UNAVAILABLE);
    }
    // A pack the Data Installer service installed has no record here: only Clear Demo Data clears it.
    if (mode === 'remove' && project.datapack && !(await installedByDemoBuilder(project.path, project.datapack))) {
        throw new PlainError(plain(SERVICE_REMOVAL_UNAVAILABLE));
    }
    // The org that owns the store is the org the sign-in must be in, as the screen's import
    // checks (`importHandlers`, `orgGuard`). The guard's refusal is its own sentence.
    if (context.authManager) {
        const orgFailure = await orgGuard(context, project, context.authManager);
        // The guard answers in plain words already (`HandlerResponse.error`).
        if (orgFailure) throw new PlainError(orgFailure.error ?? ORG_REFUSED);
    }
    return buildDatapackEngine(
        {
            catalog: access.client,
            libraryCatalog: libraryReads(context),
            project,
            authManager: context.authManager,
            secrets: context.context?.secrets,
            memory: context.context?.globalState,
        },
        (line) => context.debugLogger.debug(`[Data Installer] ${line}`),
    );
}
