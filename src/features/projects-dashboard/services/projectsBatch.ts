/**
 * Resetting or deleting several projects at once, from the projects list (owner, 2026-11-04,
 * `.rptc/research/projects-bulk-actions/research.md`).
 *
 * Two halves, as the window has two screens:
 * - **prepare** reads what the questions need, for every project picked, and writes nothing: which
 *   online resources a delete may take (none another project still uses, counting the batch's own
 *   projects as going), and whether the datapack a reset or delete would remove has changes that
 *   need a name.
 * - **run** takes the answers and works the projects: deletes one at a time (each is quick); resets
 *   side by side within an IMS organization, up to `RESETS_AT_ONCE` (owner, 2026-11-04: a reset
 *   takes about six minutes). The token reaches one org, so orgs run one after another, each costing
 *   one sign-in switch; resets that remove a pack's store data take turns, as nothing locks a
 *   Commerce instance; the open-project pointer never moves (`createNonSwitchingStateManager`); and
 *   a sign-in needed by several at once is asked once (both guards' `SingleFlight`), the window's
 *   questions taking turns (`operationPrompt`). Each project reports into its own row, and one that
 *   fails does not stop the rest.
 *
 * Each delete is `runProjectDelete`, each reset that kind of project's answered run; both report into
 * this window, which asks the one thing only the uninstall itself finds: what of the SC's keeps part of
 * the datapack in the store (DI-40).
 *
 * @module features/projects-dashboard/services/projectsBatch
 */

import * as vscode from 'vscode';
import { adobeDeploymentsOf, otherProjectsOnWorkspace, type AdobeRemovalDoor } from './adobeDeploymentRemoval';
import { hasRemovableData } from './datapackDataRemoval';
import { runProjectDelete, type ProjectDeleteRun } from './projectDeletionService';
import { detailFor, expectationFor } from '@/core/utils/operationStages';
import { PlainError, plain, rawBehind } from '@/core/utils/plainText';
import { getProjectDisplayName } from '@/core/utils/projectDisplayName';
import { stageLine, stepUnder } from '@/core/utils/stageLine';
import type { ReportStage } from '@/core/vscode/withOperationProgress';
import { libraryDisplayName } from '@/features/data-installer/handlers/libraryWriter';
import { ownNames } from '@/features/data-installer/handlers/ownDatapackNames';
import { readRemovalChangesOf } from '@/features/data-installer/handlers/removalChanges';
import { commerceBackendOf } from '@/features/data-installer/services/commerceBackend';
import { changesOnRemoval } from '@/features/data-installer/services/dataInstallerConfig';
import { FailedAfterDatapack } from '@/features/eds/services/reset/resetDatapackStep';
import { extractEdsMetadata, whatWasLeft, type CleanupResultItem } from '@/features/eds/services/resourceCleanupHelpers';
import { sharedOnlineOf } from '@/features/eds/services/storefront/sharedRepoProjects';
import { getBrandStackSummary } from '@/features/projects-dashboard/utils/componentSummaryUtils';
import type { Project } from '@/types/base';
import type { HandlerContext } from '@/types/handlers';
import type {
    BatchAdobeOption,
    BatchDatapack,
    BatchDeleteAnswer,
    BatchDeleteRow,
    BatchResetAnswer,
    BatchResetRow,
    BatchSaveNames,
    ProjectsBatchRowStatus,
} from '@/types/projectsBatch';

/** Tells the window where one project's row has got to. */
export type TellRow = (status: ProjectsBatchRowStatus) => void;

/**
 * Runs one project's reset, answered, reporting into the batch (wired by the handler). `warnings`:
 * what a reset that finished could not do, in its own words, for the row; `note`: where its changes
 * went first, when the SC's own pack took them (owner, 2026-11-14).
 */
export type RunReset = (
    context: HandlerContext,
    project: Project,
    answer: BatchResetAnswer,
    report: ReportStage,
) => Promise<{ success: boolean; error?: string; warnings?: string[]; note?: string }>;

/** A row's end: why it failed, what it finished around (orange), and a plain note on a done row. */
type RowOutcome = { error?: string; warnings?: string[]; note?: string } | undefined;

/** Where a row is told and logged: its window row, the window's own line, the Debug Logs. */
interface RowChannels {
    tell: TellRow;
    outer: ReportStage;
    logger: HandlerContext['logger'];
}

/** A project picked for the batch whose folder is gone by the time its turn comes. */
const NO_LONGER_HERE = plain('This project is no longer on this computer.');

/**
 * A thrown failure's words for its row: our own sentence, with the raw words behind it written to the
 * Debug Logs; any other failure's message, as the row has always said it.
 */
function thrownRowWords(error: unknown, logger: HandlerContext['logger']): string {
    if (error instanceof PlainError) {
        const raw = rawBehind(error);
        if (raw) logger.warn(`[ProjectsBatch] ${raw}`);
        return error.plain;
    }
    return error instanceof Error ? error.message : String(error);
}

/** Each project picked, loaded, in the order picked; a path that no longer loads is left out. */
async function loadAll(context: HandlerContext, paths: readonly string[]): Promise<Project[]> {
    const loaded = await Promise.all(paths.map((path) => context.stateManager.loadProjectFromPath(path)));
    return loaded.filter((project): project is Project => Boolean(project));
}

const cleanupBehavior = (): string => vscode.workspace.getConfiguration('demoBuilder').get<string>('cleanupBehavior', 'ask');

/**
 * The datapack whose data the batch could remove, and what would happen to the SC's changes in it.
 * `held` is the project's datapack.
 */
async function datapackOf(context: HandlerContext, project: Project, held: NonNullable<Project['datapack']>): Promise<BatchDatapack> {
    const changes = await readRemovalChangesOf(context, project);
    const name = changes?.packName ?? (await libraryDisplayName(context, held)) ?? held.name;
    // Unread is not "no changes": the pack stays rather than lose what nobody could see.
    if (!changes) return { name, changes: 'unchecked' };
    // Changes go into the SC's own pack with no question; else they need a name.
    if (changes.count > 0) return { name, changes: changes.packName ? 'saves' : 'asks' };
    return { name };
}

/**
 * "Remove the API Mesh and Integrations", when the project has any: ticked to start under every
 * setting that offers boxes (AB-87, owner 2026-12-07). Kept, with no box, when a project not in the
 * batch uses the Adobe workspace each one is in; when only some are, the box names the rest.
 */
async function adobeOptionOf(context: HandlerContext, project: Project, going: readonly string[]): Promise<BatchAdobeOption | undefined> {
    const deployments = adobeDeploymentsOf(project);
    if (deployments.length === 0) return undefined;
    const shared = await otherProjectsOnWorkspace(context.stateManager, project, going);
    const removable = deployments.filter((d) => !shared?.ids.has(d.id));
    if (shared && removable.length === 0) {
        return { name: deployments.map((d) => d.name).join(', '), ticked: true, keptFor: shared.names };
    }
    return { name: removable.map((d) => d.name).join(', '), ticked: true };
}

/**
 * A delete batch's table: per project, the options it has. `deleteAll` ticks the repository and the
 * site, never Uninstall Datapack, which writes to a store; the API Mesh and integrations start ticked
 * (AB-87); `localOnly` offers none, as the single delete does.
 */
export async function prepareDeleteBatch(context: HandlerContext, paths: readonly string[]): Promise<BatchDeleteRow[]> {
    const behavior = cleanupBehavior();
    const projects = await loadAll(context, paths);
    return Promise.all(
        projects.map(async (project): Promise<BatchDeleteRow> => {
            const row: BatchDeleteRow = { path: project.path, name: getProjectDisplayName(project) };
            if (behavior === 'localOnly') return row;
            const eds = extractEdsMetadata(project);
            const shared = await sharedOnlineOf(context.stateManager, eds, paths);
            const tick = behavior === 'deleteAll';
            if (eds?.githubRepo && shared.repo.length === 0) row.repo = { name: eds.githubRepo, ticked: tick };
            if (eds?.daLiveOrg && eds.daLiveSite && shared.site.length === 0) row.site = { name: `${eds.daLiveOrg}/${eds.daLiveSite}`, ticked: tick };
            if (project.datapack && (await hasRemovableData(project))) row.datapack = await datapackOf(context, project, project.datapack);
            const adobe = await adobeOptionOf(context, project, paths);
            if (adobe) row.adobe = adobe;
            return row;
        }),
    );
}

/** A reset batch's screen: per project, the datapack the reset could remove and its changes. */
/**
 * What Reset Selected draws under a project's name: its storefront's repository, which a reset
 * overwrites, and its card's line for a project with none (owner, 2026-11-04: two projects of one
 * package read the same). Delete Selected names the repository in its box instead (2026-11-05).
 */
function summaryOf(project: Project): { repository?: string; summary?: string } {
    const repository = extractEdsMetadata(project)?.githubRepo;
    const summary = getBrandStackSummary(project);
    return { ...(repository ? { repository } : {}), ...(summary ? { summary } : {}) };
}

/** A project's IMS organization as the SC knows it: its name, its id when it has none. */
function orgOf(project: Project): { org?: string } {
    const org = project.adobe?.organizationName ?? project.adobe?.organization;
    return org ? { org } : {};
}

export async function prepareResetBatch(context: HandlerContext, paths: readonly string[]): Promise<BatchResetRow[]> {
    const projects = await loadAll(context, paths);
    return Promise.all(
        projects.map(async (project): Promise<BatchResetRow> => {
            const row: BatchResetRow = { path: project.path, name: getProjectDisplayName(project), ...summaryOf(project), ...orgOf(project) };
            if (!project.datapack || commerceBackendOf(project) === undefined) return row;
            row.datapack = await datapackOf(context, project, project.datapack);
            return row;
        }),
    );
}

/**
 * What "Save Your Changes First?" needs (step-05 S1, J7-2): the SC's datapacks' names, which a new
 * one may not take, read only when a pack has changes a save could take, and whether the setting
 * saves into their own without asking (P5-Q6).
 */
export async function saveNamesOf(context: HandlerContext, rows: readonly { datapack?: BatchDatapack }[]): Promise<BatchSaveNames> {
    const changed = rows.some((row) => row.datapack?.changes === 'saves' || row.datapack?.changes === 'asks');
    return { ownNames: changed ? await ownNames(context) : [], alwaysSave: changesOnRemoval() === 'save' };
}

/**
 * One project of a run: what it does, told into its row and to the window's own line (which a
 * notification shows when the window is closed), never thrown out of the batch.
 */
async function runRow(path: string, channels: RowChannels, work: (report: ReportStage) => Promise<RowOutcome>): Promise<boolean> {
    const { tell, outer, logger } = channels;
    tell({ path, state: 'running' });
    try {
        const outcome = await work((stage, step, position) => {
            // The stage and how far through it, as the notification says it (owner, 2026-11-04);
            // what it is doing and how long it usually takes, as the progress window says them.
            const now = stepUnder(stage, step) ?? detailFor(stage);
            const expectation = expectationFor(stage);
            tell({ path, state: 'running', message: stageLine(stage, position), ...(now ? { step: now } : {}), ...(expectation ? { expectation } : {}) });
            outer(stage, step, position);
        });
        // Under the row, orange: what a reset finished around, or what a failed one did to the store
        // first (the reset's own words, 2026-11-13).
        const warnings = outcome?.warnings ?? [];
        const under = warnings.length > 0 ? { warnings } : {};
        if (outcome?.error) {
            tell({ path, state: 'failed', message: outcome.error, ...under });
            return false;
        }
        tell({ path, state: 'done', ...under, ...(outcome?.note ? { message: outcome.note } : {}) });
        return true;
    } catch (error) {
        // A reset that threw after its datapack step says what that step did to the store, too.
        const under = error instanceof FailedAfterDatapack ? { warnings: error.lines() } : {};
        tell({ path, state: 'failed', message: thrownRowWords(error, logger), ...under });
        return false;
    }
}

/** Tell every row waiting, so the window shows the whole batch from the start. */
const tellWaiting = (paths: readonly string[], tell: TellRow): void => paths.forEach((path) => tell({ path, state: 'waiting' }));

/**
 * What a delete row says under it beside what was left online: what the Adobe removals could not
 * clean up (amber), and, as its note, the datapack's line and why the Adobe side was kept (AB-87).
 */
function adobeSays(ran: ProjectDeleteRun): { warnings: string[]; note?: string } {
    const warnings = ran.adobe?.warnings ?? [];
    const note = [ran.note, ran.adobe?.kept].filter(Boolean).join(' ');
    return { warnings, ...(note ? { note } : {}) };
}

/**
 * Delete each project as answered, one at a time.
 *
 * @param adobe - the API Mesh and integrations removal, for the projects whose box was ticked (AB-87)
 * @returns how many failed
 */
export async function runDeleteBatch(
    context: HandlerContext,
    answers: readonly BatchDeleteAnswer[],
    tell: TellRow,
    report: ReportStage,
    adobe?: AdobeRemovalDoor,
): Promise<number> {
    const going = answers.map((answer) => answer.path);
    tellWaiting(going, tell);
    let failed = 0;
    for (const [index, answer] of answers.entries()) {
        const ok = await runRow(answer.path, { tell, outer: report, logger: context.logger }, async (rowReport) => {
            const project = await context.stateManager.loadProjectFromPath(answer.path);
            if (!project) return { error: NO_LONGER_HERE };
            const cleanupOptions = { deleteGitHubRepo: answer.deleteGitHubRepo, deleteDaLiveSite: answer.deleteDaLiveSite, removeDatapackData: answer.removeDatapackData };
            // Given up front, by the save question, as a reset batch's are (`edsResetUI`).
            const cleanupResults: CleanupResultItem[] = [];
            // The projects after this one are going too, so they do not keep its workspace, as the window said.
            const removeAdobe = answer.removeAdobe === true && adobe ? { adobe, goingAfter: going.slice(index + 1) } : {};
            const ran = await runProjectDelete(context, project, { cleanupOptions, askName: { given: answer.changes }, added: 'ask', cleanupResults, ...removeAdobe }, rowReport);
            // What it could not remove online, under the row, never dropped (EDS-73); the
            // reason it stopped is the row's own message, so it is not said twice.
            const said = adobeSays(ran);
            const left = [...whatWasLeft(cleanupResults).filter((line) => !ran.stopped || !line.endsWith(ran.stopped)), ...said.warnings];
            const warnings = left.length > 0 ? { warnings: left } : {};
            if (ran.stopped) return { error: ran.stopped, ...warnings };
            // Where the changes went first, said on the row (owner, 2026-11-14), what stays in the store (DI-25),
            // and why the API Mesh and integrations were kept (AB-87).
            return { ...warnings, ...(said.note ? { note: said.note } : {}) };
        });
        if (!ok) failed++;
    }
    return failed;
}

/** The answers by IMS organization, in the order each org first appears, each in the order picked. */
function groupsByOrganization<T extends { path: string }>(answers: readonly T[], orgOf: (path: string) => string | undefined): T[][] {
    const groups = new Map<string, T[]>();
    for (const answer of answers) {
        const org = orgOf(answer.path) ?? '';
        groups.set(org, [...(groups.get(org) ?? []), answer]);
    }
    return [...groups.values()];
}

/** The answers in run order: grouped by IMS organization, each group in the order picked. */
export function byOrganization<T extends { path: string }>(answers: readonly T[], orgOf: (path: string) => string | undefined): T[] {
    return groupsByOrganization(answers, orgOf).flat();
}

/**
 * How many resets run at once within one org (owner, 2026-11-04: a reset takes about six minutes).
 * Three keeps the DA.live and Helix calls they share within what those services take before they
 * ask to slow down (both retry a 429, nothing limits across projects).
 */
const RESETS_AT_ONCE = 3;

/**
 * Run each item, up to `limit` at a time, in order; an item with a lane waits while another of its
 * lane runs. Resolves with how many failed once every item has ended.
 */
function inParallel<T>(items: readonly T[], limit: number, laneOf: (item: T) => string | undefined, work: (item: T) => Promise<boolean>): Promise<number> {
    const pending = [...items];
    const busy = new Set<string>();
    let running = 0;
    let failed = 0;
    return new Promise((resolve) => {
        const next = (): void => {
            if (pending.length === 0 && running === 0) {
                resolve(failed);
                return;
            }
            while (running < limit) {
                const at = pending.findIndex((item) => {
                    const lane = laneOf(item);
                    return lane === undefined || !busy.has(lane);
                });
                if (at < 0) return;
                const [item] = pending.splice(at, 1);
                const lane = laneOf(item);
                if (lane !== undefined) busy.add(lane);
                running++;
                void work(item)
                    .then((ok) => (ok ? undefined : failed++), () => failed++)
                    .finally(() => {
                        running--;
                        if (lane !== undefined) busy.delete(lane);
                        next();
                    });
            }
        };
        next();
    });
}

/**
 * A reset that removes its pack's data plans the removal before it removes; two at once could each
 * plan before the other removed anything (no lock on a Commerce instance), so they take turns.
 */
const REMOVES_STORE_DATA = 'removes-store-data';

/**
 * Reset each project as answered, grouped by IMS organization: an org's projects side by side, up to
 * {@link RESETS_AT_ONCE} at a time, those removing a pack's store data taking turns.
 *
 * @returns how many failed
 */
export async function runResetBatch(
    context: HandlerContext,
    answers: readonly BatchResetAnswer[],
    run: { tell: TellRow; report: ReportStage; runReset: RunReset },
): Promise<number> {
    const { tell, report, runReset } = run;
    const projects = new Map((await loadAll(context, answers.map((answer) => answer.path))).map((project) => [project.path, project]));
    const groups = groupsByOrganization(answers, (path) => projects.get(path)?.adobe?.organization);
    tellWaiting(groups.flat().map((answer) => answer.path), tell);
    const resetOne = (answer: BatchResetAnswer): Promise<boolean> =>
        runRow(answer.path, { tell, outer: report, logger: context.logger }, async (rowReport) => {
            const project = projects.get(answer.path);
            if (!project) return { error: NO_LONGER_HERE };
            const result = await runReset(context, project, answer, rowReport);
            if (!result.success) return { error: result.error ?? plain('The reset did not finish.'), warnings: result.warnings };
            return { warnings: result.warnings, ...(result.note ? { note: result.note } : {}) };
        });
    // One org at a time, the token reaching one; within it, side by side (owner, 2026-11-04).
    let failed = 0;
    for (const group of groups) {
        failed += await inParallel(group, RESETS_AT_ONCE, (answer) => (answer.removeDatapack ? REMOVES_STORE_DATA : undefined), resetOne);
    }
    return failed;
}
