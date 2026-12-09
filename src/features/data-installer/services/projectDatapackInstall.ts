/**
 * Install the wizard's chosen datapack as part of the build.
 *
 * Stage 4 shipped as a seam — the wizard RECORDED a pack and the dashboard
 * installed it afterwards. The intent was always that the build runs it, with
 * the target chosen in the wizard, and this closes that loop.
 *
 * The argument against installing during creation was that an import needs a
 * reachable instance. That does not survive the
 * wizard's own order: the Commerce **Connection** sub-step validates exactly
 * that, several sub-steps earlier, and **Business Structure** records the
 * website and store view this writes into. By the time this runs, both are
 * measured facts.
 *
 * **It can never fail the build.** A project is complete and usable without
 * sample data, and by the time an import goes wrong the instance is already
 * partly populated — which the wizard has no rollback for. Failing creation
 * would mark a good project bad over optional content and leave the mess
 * anyway. So every failure is reported and swallowed, and the dashboard's
 * verified import modal is where a retry happens.
 *
 * Dependencies are injected rather than imported: this is orchestration, and
 * every interesting case (a refusal, a partial import, an empty inventory) is
 * worth a test that does not need a live service.
 *
 * @module features/data-installer/services/projectDatapackInstall
 */

import type { DataTypeStatus } from '../types';
import { deriveImportInstance } from './importInstance';
import type { ImportRequest } from './importRequest';
import { type PlainText, plain, plainOf } from '@/core/utils/plainText';
import { type InstallTarget, resolveInstallTarget } from '@/features/data-installer/installTarget';
import type { ComponentConfigs } from '@/types/components';
import type { DatapackLocation, ProjectDatapack } from '@/types/datapack';

/** What the phase did, for the build to report. */
export interface SampleDataResult {
    /** True only when an import was actually started and watched. */
    ran: boolean;
    /** True when there was nothing to do — no pack, no target, no items. */
    skipped?: boolean;
    outcome?: string;
    perType?: Record<string, DataTypeStatus>;
    /** Why it did not run, or did not finish cleanly. Never a credential. */
    reason?: string;
    /**
     * Why it did not run or stopped, when Demo Builder said it in its own sentence (`refusedBecause`,
     * a `PlainError` it threw before the job started, or the engine's own stop, `shown`): plain
     * words a screen shows as they are.
     */
    said?: PlainText;
    /** A removal left part of the pack in the store on purpose (`ImportJobResult.leftInStore`). */
    leftInStore?: boolean;
    /** What the engine kept and why, in one line, in Commerce's words (`ImportJobResult.note`): for the Debug Logs only. */
    note?: string;
    /** The same for the SC, a line each, in plain words (`ImportJobResult.scLines`): every door shows these (DI-24). */
    scLines?: PlainText[];
    /** What the removal took out of the pack's shared catalogs, which stays in the store (`ImportJobResult.detached`, DI-25). */
    detached?: PlainText;
    /**
     * Skipped for want of a website and store view, with no install record of the pack either:
     * nothing can have been installed, so a removal has nothing to remove.
     */
    noTarget?: true;
}

/**
 * What follows a removal, when something does: a clearing's wipe, or an Edit's next datapack; and what goes
 * with it: what the SC agreed to lose (DI-40), and for an instance clearing which earlier datapacks' leftovers.
 */
export type RemovalContext = Pick<ImportRequest, 'alsoLeaving' | 'next' | 'agreed' | 'leftoversOn'>;

interface ProjectLike {
    datapack?: ProjectDatapack;
    componentSelections?: { backend?: string };
    componentConfigs?: ComponentConfigs;
}

/**
 * What to ask for: what the service HOLDS, plus the dependency nobody is here
 * to warn about.
 *
 * The declared list is not it — a pack can declare a type the service stores no
 * item for, and asking imports nothing while reporting a failure that is not
 * one.
 *
 * `products` without `customer_groups` is the measured trap (2026-08-14): tier
 * prices name a group, the service resolves that name at import time, and with
 * no groups the lookup failed and took the ENTIRE products type down — 56
 * products, zero landed. The import modal warns a human. A build phase has
 * nobody to warn, so it corrects it. Only when the pack actually holds groups;
 * asking for a type it has not got is a 400.
 */
export function typesToInstall(declared: string[], stored: string[]): string[] {
    // The intersection: declared AND actually stored. An earlier version wrote
    // `declared.includes(t) || stored.includes(t)`, where the second term is
    // always true for a member of `stored` — a filter that filtered nothing.
    const types = stored.filter((type) => declared.includes(type));
    const needsGroups =
        types.includes('products') &&
        !types.includes('customer_groups') &&
        declared.includes('customer_groups');

    return needsGroups ? [...types, 'customer_groups'] : types;
}

/** What the phase needs, injected so every branch is testable without a service. */
export interface SampleDataDeps {
    /**
     * The types the store that holds this pack actually stores for it, or why that store could not be
     * asked, in its own sentence (DI-34): the Data Installer is turned off, or has no usable address.
     */
    inventory: (pack: DatapackLocation) => Promise<string[] | { said: PlainText }>;
    /**
     * Typed with the write client's OWN request shape, so the literal built
     * below is checked against it. This boundary shipped a wrong-shape request
     * once (flattened target codes) while it was `unknown` end-to-end and the
     * test fixtures invented the same wrong shape.
     */
    startImport: (request: ImportRequest) => Promise<{ activationId: string }>;
    /** Removes it again, for Reset. Same request, different verb. */
    startDelete?: (request: ImportRequest) => Promise<{ activationId: string }>;
    watch: (args: {
        activationId: string;
        requestedTypes: string[];
        /**
         * Names the job in the poller's log line. Defaults to `import`, which is
         * what a REMOVAL was labelled for its whole life — every poll of a
         * reset's delete read `data-installer import <id>`, saying the opposite
         * of what was running.
         */
        operation?: 'import' | 'reset';
        onProgress?: (perType: Record<string, DataTypeStatus>, detail?: string) => void;
    }) => Promise<{
        outcome: string;
        perType: Record<string, DataTypeStatus>;
        reason?: string;
        /** Why it stopped in Demo Builder's own plain words, when they were ours (`ImportJobResult.shown`). */
        shown?: PlainText;
        leftInStore?: boolean;
        note?: string;
        scLines?: PlainText[];
        detached?: PlainText;
    }>;
    /** Live per-type progress, for the build's progress line, with the engine's detail ("1,200 of 2,046 products"). */
    onProgress?: (perType: Record<string, DataTypeStatus>, detail?: string) => void;
    /**
     * Demo Builder's install record of a pack in this project, when there is one: where it was
     * installed, and the data types on it. A removal goes there first, today's codes only when the
     * record names none (step-07 D6): the record is where the data is, and what goes, so a pack no
     * longer in the library can be taken out too (DI-40).
     */
    installRecordOf?: (pack: { name: string; version: string }) => Promise<{ target?: InstallTarget; kinds?: string[] } | undefined>;
}

/** A removal whose project names no target now and whose record names none either: never guessed. */
const NO_RECORDED_TARGET = plain(
    'No website and store view are set for this project, and its install record names none, so its datapack cannot be uninstalled.',
);

/** A job that did not run, in Demo Builder's own sentence: the reason, and the same as plain words. */
function refusedBecause(said: PlainText, skipped = true): SampleDataResult {
    return { ran: false, ...(skipped ? { skipped: true } : {}), reason: said, said };
}

/**
 * Where a job writes, or why it does not. An install goes where the project says now. A removal
 * goes where the install record says the pack went, since that is where the data is (step-07 D6:
 * a website changed since would strand it), else where the project says now; only with no record
 * and no codes is there nothing to remove (`noTarget`), since nothing can have been installed.
 */
function targetOf(project: ProjectLike, record: { target?: InstallTarget } | undefined): InstallTarget | SampleDataResult {
    if (record?.target) return record.target;
    const now = resolveInstallTarget(project);
    if (now) return now;
    if (record) return refusedBecause(NO_RECORDED_TARGET);
    return { ran: false, skipped: true, noTarget: true, reason: plain('No website and store view were recorded for this project.') };
}

/**
 * Install the recorded pack. See the module docstring for why it cannot throw.
 */
export function installSampleData(
    project: ProjectLike,
    deps: SampleDataDeps,
): Promise<SampleDataResult> {
    return runSampleDataJob(project, deps, 'install');
}

/**
 * Remove it again, for the Reset workflow.
 *
 * The same job as installing with a different verb — same target, same
 * instance, same inventory-derived type list — so it runs through the same
 * runner. A near-copy would drift the moment one side gained a guard, and this
 * is the side that DELETES from a live Commerce instance.
 *
 * The caller is responsible for having confirmed. This does not ask.
 */
export function removeSampleData(
    project: ProjectLike,
    deps: SampleDataDeps,
    options: RemovalContext = {},
): Promise<SampleDataResult> {
    return runSampleDataJob(project, deps, 'remove', options);
}

/** A finished job, as its caller reads it: only what it said. */
function whatItReported(watched: Awaited<ReturnType<SampleDataDeps['watch']>>): SampleDataResult {
    // The run's reason travels too: a failed creation install records it (step-04 S7).
    const reason = watched.reason ? { reason: watched.reason } : {};
    // The same in Demo Builder's own plain words, when the engine's stop was one of ours (PL-124 2a).
    const said = watched.shown ? { said: watched.shown } : {};
    // A reset reads it to decide whether the project still names the pack (step-05 R1).
    const left = watched.leftInStore ? { leftInStore: true } : {};
    // What it left and why: a delete that stops names it (step-07 D1).
    const note = watched.note ? { note: watched.note } : {};
    const lines = watched.scLines?.length ? { scLines: watched.scLines } : {};
    const detached = watched.detached ? { detached: watched.detached } : {};
    return { ran: true, outcome: watched.outcome, perType: watched.perType, ...reason, ...said, ...left, ...note, ...lines, ...detached };
}

async function runSampleDataJob(
    project: ProjectLike,
    deps: SampleDataDeps,
    mode: 'install' | 'remove',
    options: RemovalContext = {},
): Promise<SampleDataResult> {
    const recorded = project.datapack;
    if (!recorded) return refusedBecause(plain('This project chose no sample data.'));

    const id = { name: recorded.name, version: recorded.version };
    const record = mode === 'remove' ? await deps.installRecordOf?.(id) : undefined;
    const target = targetOf(project, record);
    if ('ran' in target) return target;

    // Shared with `get-datapack-import-target`, so the build and the modal
    // cannot resolve the same project to different instances.
    const commerceInstance = deriveImportInstance(project.componentConfigs);
    if (!commerceInstance) return refusedBecause(plain('This project names no Commerce instance to act on.'));

    // The identity alone (`id`, above), and the store beside it: the request's `id` is a pair, and
    // a recorded pack may also name the pack it was made from, which is not the one to install.
    const source = recorded.store;
    try {
        const stored = record?.kinds ?? (await deps.inventory({ ...id, ...(source ? { store: source } : {}) }));
        if ('said' in stored) return refusedBecause(stored.said);
        const dataTypes = typesToInstall(stored, stored);
        if (dataTypes.length === 0) return refusedBecause(plain('The service holds no data for this datapack.'));

        // The REAL request shape: `target` is nested. An earlier version flattened
        // websiteCode/storeCode to the top level — a shape the client does not
        // accept, which the test agreed with because the test invented it too.
        const request: ImportRequest = {
            id,
            commerceInstance,
            dataTypes,
            target,
            // Absent for the Data Installer, as every request before the store was recorded.
            ...(source === 'library' ? { source } : {}),
            // A removal's: what follows it, and what goes with it (`RemovalContext`).
            ...options,
        };
        const start = mode === 'remove' ? deps.startDelete : deps.startImport;
        if (!start) return refusedBecause(plain('This caller cannot uninstall a datapack.'), false);
        const started = await start(request);
        const watched = await deps.watch({
            activationId: started.activationId,
            requestedTypes: dataTypes,
            // Per PHASE, not per caller. A restore runs both verbs through this
            // runner, and hardcoding either one mislabels the other — as it did
            // for a few hours today, when a fix for "a removal logged as an
            // import" pinned this to 'reset' and mislabelled every install.
            operation: mode === 'remove' ? 'reset' : 'import',
            ...(deps.onProgress ? { onProgress: deps.onProgress } : {}),
        });

        return whatItReported(watched);
    } catch (error) {
        // Swallowed on purpose — see the module docstring. A build must not fail
        // over optional content, least of all after the instance is already
        // partly written.
        // A refusal Demo Builder threw in its own words (`PlainError`) keeps them as `said`.
        const said = plainOf(error);
        return {
            ran: false,
            reason: error instanceof Error ? error.message : String(error),
            ...(said ? { said } : {}),
        };
    }
}
