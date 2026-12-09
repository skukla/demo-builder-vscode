/**
 * The update apply: the ONE path both surfaces use (PL-80). The MCP `apply_updates`
 * tool and the Updates modal on the projects list each hand it the set
 * `updateSelections.ts` computed, and it returns structured per-category results
 * instead of showing UI. Until 2026-10-20 the Check for Updates picker had its own
 * apply beside this one (`commands/updateExecutor.ts`, deleted).
 *
 * The substantive work lives in shared services (ForkSyncService, TemplateSync-
 * Service, ComponentUpdater, ...) and — for the snapshot/marker-bearing block
 * library logic — in `applyBlockLibraryUpdateResolved`. This module is the thin
 * per-item loop and the result shaping.
 *
 * Block libraries follow `demoBuilder.blockLibraries.syncBehavior`. `disabled` (Off)
 * records the upstream marker, changes no block and reports the library as deferred.
 * `ask` asks a caller with a person to ask. Without one, the SC's confirmation of the
 * agent's call is enough (`librariesConfirmed`; owner, EDS-112): an update never writes
 * over a block the SC changed (EDS-91). Nobody asked and nobody confirmed is `disabled`.
 *
 * A caller with a person to ask (the Updates modal, PL-80) passes `questions`: the
 * `ask` setting and a template merge conflict are then asked rather than defaulted.
 * One that shows each update as it goes passes `onItem` (`updateApplyEach.ts`).
 */

import * as vscode from 'vscode';
import { OPERATION_STAGES as S } from '@/core/utils/operationStages';
import { plain, plainLine, plainName, type PlainText } from '@/core/utils/plainText';
import { getProjectDisplayName } from '@/core/utils/projectDisplayName';
import { applyAdobeMcpUpdate } from '@/features/updates/services/adobeMcpUpdateCore';
import {
    applyBlockLibraryInstall,
    describeInstallOutcome,
    refreshBlockListsAfterInstalls,
} from '@/features/updates/services/blockLibraryInstall';
import { describeLibraryUpdate } from '@/features/updates/services/blockLibraryPlan';
import { ComponentUpdater } from '@/features/updates/services/componentUpdater';
import { ForkSyncService } from '@/features/updates/services/forkSyncService';
import { applyIntegrationUpdates } from '@/features/updates/services/integrationUpdates';
import type { LocalCopyOutcome } from '@/features/updates/services/localCopyNote';
import { hasLocalCopy, refreshLocalStorefronts } from '@/features/updates/services/localStorefrontRefresh';
import { eachItem, watchingDone, type DescribeItem, type ItemObserver } from '@/features/updates/services/updateApplyEach';
import { applyFinish } from '@/features/updates/services/updateApplyFinish';
import {
    answeredClashOutcome,
    emptyResult,
    mergeInto,
    outcomeOf,
    recordFailed,
    recordFailure,
    type ApplyUpdatesResult,
    type CategoryResult,
} from '@/features/updates/services/updateApplyResult';
import {
    applyBoilerplate,
    applyTemplate,
    type OnProgress,
    type TemplateConflictPolicy,
    type UpdateQuestions,
} from '@/features/updates/services/updateApplyTemplate';
import {
    applyBlockLibraryUpdateResolved,
    type UpdateContext,
} from '@/features/updates/services/updateCore';
import type { UpdateSelections } from '@/features/updates/services/updateSelections';
import { inOrder, projectsOf, selectionsWhere } from '@/features/updates/services/updateSelectionsByProject';
import { shouldSkipBlockLibrary } from '@/features/updates/services/updateSources';
import type { Project } from '@/types/base';

export type { TemplateConflictPolicy, UpdateQuestions } from '@/features/updates/services/updateApplyTemplate';

/** How an apply decides what a person would be asked, and who hears each item. */
export interface ApplyUpdatesOptions {
    templateConflicts?: TemplateConflictPolicy;
    questions?: UpdateQuestions;
    /** Whether a person confirmed this apply, which answers for a library under the `ask` setting (EDS-112). */
    librariesConfirmed?: boolean;
    onItem?: ItemObserver;
    /** Project paths, first to last: the order the Updates modal lists them in. */
    projectOrder?: readonly string[];
    /** Told as each project's local copy starts and ends (a copy left as it is: done, with a note). */
    onLocalCopy?: (project: Project, outcome: LocalCopyOutcome) => void;
    /**
     * Told as a project starts when its local copy will be brought up to GitHub after its
     * updates, so the window counts that step from the first ("Step 1/3", owner 2026-11-19).
     */
    onLocalCopyAhead?: (project: Project) => void;
}

/** The items in a project's selections that write its storefront on GitHub. */
function storefrontWrites(s: UpdateSelections): Array<{ project: Project }> {
    return [...s.template, ...s.boilerplate, ...s.blockLibrary, ...s.blockLibraryInstall];
}

/** A library kept by the setting or the answer, said under its own row, which names it. */
const KEPT_BLOCKS: DescribeItem = (result) => outcomeOf(result, () => plain('Not updated — your blocks were kept.'));

/** Why a library was kept: what an agent's call says when nothing else was applied either (AI-91). */
function whyKept(library: string, isOff: boolean, wasAsked: boolean): PlainText {
    const name = plainName(library);
    if (isOff) return plainLine`${name} was not updated, because library updates are set to Off.`;
    if (wasAsked) return plainLine`${name} was not updated. Its blocks were kept.`;
    return plainLine`${name} was not updated, because library updates are set to Ask First and nobody was asked.`;
}

// ==========================================================
// Per-category apply cores (modal-free)
// ==========================================================

async function applyForkSync(
    items: UpdateSelections['forkSync'],
    ctx: UpdateContext,
    onProgress?: OnProgress,
): Promise<CategoryResult> {
    const result = emptyResult();
    if (items.length === 0) return result;
    const svc = new ForkSyncService(ctx.secrets, ctx.logger);
    for (const item of items) {
        const repo = plainName(`${item.owner}/${item.repo}`);
        onProgress?.(S.syncingSourceRepos.label, repo);
        try {
            const r = await svc.syncFork(item.owner, item.repo, item.branch);
            if (r.success) {
                result.successCount++;
                ctx.logger.info(`[Updates] Fork synced: ${item.owner}/${item.repo}`);
            } else {
                // Only a fork with changes of its own answers without succeeding; any other failure throws.
                recordFailed(result, plainLine`${repo}: this repository has changes of its own, so it was not updated.`, r.message);
            }
        } catch (error) {
            recordFailure(result, repo, plain('The repository was not updated.'), error);
            ctx.logger.error(
                `[Updates] Fork sync error: ${item.owner}/${item.repo}`,
                error as Error,
            );
        }
    }
    return result;
}


async function applyComponents(
    items: UpdateSelections['component'],
    ctx: UpdateContext,
    onProgress?: OnProgress,
): Promise<CategoryResult> {
    const result = emptyResult();
    if (items.length === 0) return result;

    // Group by project so we save once per project.
    const byProject = new Map<string, { project: Project; items: UpdateSelections['component'] }>();
    for (const item of items) {
        const entry = byProject.get(item.project.path) ?? { project: item.project, items: [] };
        entry.items.push(item);
        byProject.set(item.project.path, entry);
    }

    const updater = new ComponentUpdater(ctx.logger, ctx.extensionPath, ctx.commandManager);
    for (const { project, items: updates } of byProject.values()) {
        for (const update of updates) {
            if (!update.tag) continue;
            // Its display name, not its id: line 2 reads as a phrase (owner, 2026-10-16).
            const shown = project.componentInstances?.[update.componentId]?.name ?? update.componentId;
            onProgress?.(S.updatingComponents.label, `${shown} in ${project.name}`);
            try {
                await updater.updateComponent(
                    project,
                    update.componentId,
                    update.tag,
                    update.latestVersion,
                );
                result.successCount++;
                ctx.logger.info(`[Updates] Updated ${update.componentId} in ${project.name}`);
            } catch (error) {
                recordFailure(result, plainName(`${shown} in ${project.name}`), plain('The component was not updated.'), error);
                ctx.logger.error(
                    `[Updates] Failed to update ${update.componentId} in ${project.name}`,
                    error as Error,
                );
            }
        }
        await ctx.stateManager.saveProject(project);
    }
    return result;
}

async function applyAdobeMcp(
    items: UpdateSelections['adobeMcp'],
    ctx: UpdateContext,
    onProgress?: OnProgress,
): Promise<CategoryResult> {
    const result = emptyResult();
    // No empty-list return here: unlike its siblings this core constructs no
    // service, so the loop below already does nothing for nothing.
    // The npm-update → regenerate → persist sequence lives in its own core
    // (adobeMcpUpdateCore.ts). This loop only shapes results.
    // (Until 2026-08-04 this path carried its own copy that ran `npm update`
    // in the STOREFRONT dir — a silent no-op that re-offered the same update
    // forever. The shared core is what makes that drift impossible now.)
    for (const { project, packageName, latestVersion } of items) {
        onProgress?.(S.updatingAiTools.label, `${packageName} ${latestVersion} in ${project.name}`);
        try {
            await applyAdobeMcpUpdate(project, packageName, latestVersion, ctx);
            result.successCount++;
        } catch (error) {
            recordFailure(result, plainName(project.name), plain('The AI tools were not updated.'), error);
            ctx.logger.error(
                `[Updates] Failed to update ${packageName} in ${project.name}`,
                error as Error,
            );
        }
    }
    return result;
}

async function applyAddons(
    blockLibraries: UpdateSelections['blockLibrary'],
    succeededTemplatePaths: Set<string>,
    ctx: UpdateContext,
    onProgress?: OnProgress,
    { questions, librariesConfirmed }: ApplyUpdatesOptions = {},
): Promise<CategoryResult> {
    const result = emptyResult();

    const setting = vscode.workspace
        .getConfiguration('demoBuilder.blockLibraries')
        .get<'ask' | 'enabled' | 'disabled'>('syncBehavior', 'ask');
    const behaviorFor = async (item: UpdateSelections['blockLibrary'][number]): Promise<'enabled' | 'disabled'> => {
        if (setting !== 'ask') return setting === 'enabled' ? 'enabled' : 'disabled';
        const yes = questions
            ? await questions.replaceLibraryBlocks(item.library.name, item.project)
            : librariesConfirmed;
        return yes ? 'enabled' : 'disabled';
    };

    for (const item of blockLibraries) {
        if (shouldSkipBlockLibrary(item.library, item.project, succeededTemplatePaths)) {
            ctx.logger.info(
                `[Updates] Add-on dedup: skipping "${item.library.name}" — covered by template sync`,
            );
            continue;
        }
        onProgress?.(S.updatingAddOns.label, item.library.name);
        try {
            const behavior = await behaviorFor(item);
            const outcome = await applyBlockLibraryUpdateResolved(item, behavior, ctx);
            // Under its own row (the Updates window runs one library at a time) the lines need no
            // name; over several, each says which library in which project.
            const lead = blockLibraries.length > 1
                ? plainLine`${plainName(item.library.name)} in ${plainName(getProjectDisplayName(item.project))}`
                : undefined;
            const { applied, leftOut, detail } = describeLibraryUpdate(outcome, lead);
            if (applied) (result.applied ??= []).push(...applied);
            if (leftOut) (result.leftOut ??= []).push(...leftOut);
            if (detail) (result.agentDetail ??= []).push(detail);
            // Kept, by the setting or by a person's answer: not applied.
            if (behavior === 'disabled') {
                (result.deferred ??= []).push(whyKept(item.library.name, setting === 'disabled', questions !== undefined));
            } else {
                result.successCount++;
            }
        } catch (error) {
            recordFailure(result, plainName(item.library.name), plain('The block library was not updated.'), error);
            ctx.logger.error(
                `[Updates] Failed to update block library "${item.library.name}"`,
                error as Error,
            );
        }
    }

    return result;
}

/**
 * Install each selected-but-missing block library, then refresh each project's DA.live block list
 * (EDS-116). Not gated by `syncBehavior`: an install only adds block folders not in the storefront
 * yet (blockLibraryInstall.ts), and the caller's `confirm:true` consents to its commit.
 */
async function applyBlockLibraryInstalls(
    items: UpdateSelections['blockLibraryInstall'],
    ctx: UpdateContext,
    onProgress?: OnProgress,
): Promise<CategoryResult> {
    const result = emptyResult();
    const added = new Map<Project, string[]>();
    for (const item of items) {
        onProgress?.(S.addingBlockLibraries.label, item.library.name);
        try {
            const outcome = await applyBlockLibraryInstall(item, ctx);
            result.successCount++;
            (result.installed ??= []).push(describeInstallOutcome(outcome, getProjectDisplayName(item.project)));
            added.set(item.project, [...(added.get(item.project) ?? []), ...outcome.blockIds]);
        } catch (error) {
            recordFailure(result, plainName(item.library.name), plain('The block library was not added.'), error);
            ctx.logger.error(
                `[Updates] Failed to install block library "${item.library.name}"`,
                error as Error,
            );
        }
    }
    await refreshBlockListsAfterInstalls(added, ctx, result);
    return result;
}

// ==========================================================
// Orchestrator
// ==========================================================

/** The categories an apply reports, each the sum of its projects'. */
type CategoryKey = Exclude<keyof ApplyUpdatesResult, 'totalApplied' | 'totalFailed'>;

/** What every core in one apply shares. */
interface ApplyRun {
    ctx: UpdateContext;
    onProgress?: OnProgress;
    options: ApplyUpdatesOptions;
    onItem?: ItemObserver;
    /** The items that applied, when told item by item; unknown otherwise. */
    done?: ReadonlySet<object>;
}

/** Say ahead that a project's local copy will follow its updates: it writes a storefront it has a copy of. */
async function tellLocalCopyAhead(s: UpdateSelections, tell: ApplyUpdatesOptions['onLocalCopyAhead']): Promise<void> {
    const project = storefrontWrites(s)[0]?.project;
    if (tell && project && (await hasLocalCopy(project))) tell(project);
}

/**
 * One project's updates, in its kinds' order, each added to its category's result; then
 * its local copy brought up to what they wrote.
 */
async function applyProject(s: UpdateSelections, run: ApplyRun, into: Record<CategoryKey, CategoryResult>): Promise<void> {
    const { ctx, onProgress, onItem } = run;
    const { questions, templateConflicts: policy } = run.options;
    const add = (key: CategoryKey, result: CategoryResult): void => mergeInto(into[key], result);
    await tellLocalCopyAhead(s, run.options.onLocalCopyAhead);
    // Only a person is told how a kept clash reads; without one, nothing reads the row.
    const answered: DescribeItem = (result) => answeredClashOutcome(result, questions?.aiAsksFirst() ?? true);
    // First among the storefront writes: a fixed clash finishes before anything else moves the repository.
    add('finish', await eachItem('finish', s.finish, (some) => applyFinish(some, ctx, onProgress, questions), onItem));
    const succeededPaths = new Set<string>();
    add('template', await eachItem('template', s.template, async (some) => {
        const applied = await applyTemplate(some, ctx, onProgress, policy, questions);
        applied.succeededPaths.forEach((path) => succeededPaths.add(path));
        return applied.result;
    }, onItem, answered));
    add('boilerplate', await eachItem('boilerplate', s.boilerplate, (some) =>
        applyBoilerplate(some, ctx, onProgress, policy, questions), onItem, answered));
    add('component', await eachItem('component', s.component, (some) => applyComponents(some, ctx, onProgress), onItem));
    add('adobeMcp', await eachItem('adobeMcp', s.adobeMcp, (some) => applyAdobeMcp(some, ctx, onProgress), onItem));
    add('addon', await eachItem('blockLibrary', s.blockLibrary, (some) =>
        applyAddons(some, succeededPaths, ctx, onProgress, run.options), onItem, KEPT_BLOCKS));
    add('blockLibraryInstall', await eachItem('blockLibraryInstall', s.blockLibraryInstall, (some) =>
        applyBlockLibraryInstalls(some, ctx, onProgress), onItem));
    add('integration', await eachItem('integration', s.integration, (some) =>
        applyIntegrationUpdates(some, ctx, onProgress), onItem));
    // Every kind above that writes a storefront writes it on GitHub; the local copy agents
    // edit is brought up to it here (EDS-57). Told item by item, only what applied wrote.
    const wrote = storefrontWrites(s)
        .filter((item) => !run.done || run.done.has(item))
        .map((item) => item.project);
    if (wrote.length > 0) await refreshLocalStorefronts(wrote, ctx, onProgress, run.options.onLocalCopy);
}

/**
 * Apply all selected updates: the template repositories first, since a project's template
 * update reads from them, then one project at a time (in `projectOrder`, the Updates
 * modal's, when given), each in its kinds' order (`PROJECT_SELECTION_KINDS`). It ran by
 * kind across every project until 2026-10-21, which moved the modal's run out of the
 * order it lists (owner). Each category's result is the sum of its projects', so the
 * agent reads the same totals either way.
 */
export async function applyUpdatesHeadless(
    selections: UpdateSelections,
    ctx: UpdateContext,
    onProgress?: OnProgress,
    options: ApplyUpdatesOptions = {},
): Promise<ApplyUpdatesResult> {
    const { onItem, done } = watchingDone(options.onItem);
    const run: ApplyRun = { ctx, onProgress, options, onItem, done };
    const into: Record<CategoryKey, CategoryResult> = {
        forkSync: await eachItem('forkSync', selections.forkSync, (some) => applyForkSync(some, ctx, onProgress), onItem),
        finish: emptyResult(),
        template: emptyResult(),
        boilerplate: emptyResult(),
        component: emptyResult(),
        adobeMcp: emptyResult(),
        addon: emptyResult(),
        blockLibraryInstall: emptyResult(),
        integration: emptyResult(),
    };
    for (const project of inOrder(projectsOf(selections), options.projectOrder)) {
        await applyProject(selectionsWhere(selections, (p) => p.path === project.path), run, into);
    }
    const cats = Object.values(into);
    return {
        ...into,
        totalApplied: cats.reduce((sum, c) => sum + c.successCount, 0),
        totalFailed: cats.reduce((sum, c) => sum + c.failCount, 0),
    };
}
