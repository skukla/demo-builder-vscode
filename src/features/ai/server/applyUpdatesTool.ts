/**
 * apply_updates (Phase 4) — check and apply available updates for the current
 * project across all categories (fork sync, template, components, Adobe MCP,
 * block libraries, integration pairs): updateSelections finds
 * them and the headless updateApplyService applies them. It also installs a
 * block library the project has selected but never received (EDS-28). An
 * integration pair (an integration and its ERPs) with newer code is applied
 * through the same pair update the card's Update button runs (AB-73); one in
 * another Adobe org is reported, not deployed.
 *
 * Block libraries the project no longer selects (unticked with `configure_project`) have
 * their blocks taken out first, through Configure's own removal (EDS-118), and an
 * installed library's blocks are put in the DA.live block list through Configure's own
 * refresh (EDS-116). See `applyUpdatesBlockLibraries.ts`.
 *
 * Two modes in one tool:
 *  - WITHOUT confirm: read-only — reports what's available (acts as the check).
 *  - WITH confirm:true: applies everything available, returning per-category
 *    counts + a phase timeline, and `remaining`: what the same check still finds
 *    afterwards, as the Updates window says what is still waiting (2026-10-22).
 *
 * It refuses to apply while the demo is running (the apply does not stop it; the
 * Updates modal asks the SC instead). The SC's confirmation of the call also
 * answers for a block library whose setting is Ask First (EDS-112); with the setting
 * Off no block changes. See updateApplyService.
 */

import { z } from 'zod';
import { librariesItCannotTake, withoutRemovedLibraries } from './applyUpdatesBlockLibraries';
import { localCopyCheck, localCopyReport, replaceLocalChangesCall, type LocalCopyReport } from './applyUpdatesLocalCopy';
import { requireDaLive } from './edsToolGuards';
import { asText } from './mcpToolResult';
import type { McpToolServer } from './mcpToolServer';
import { stepPhaseReporter } from '@/core/utils/agentPhaseChannel';
import { plain, plainLine, plainName, type PlainText } from '@/core/utils/plainText';
import { agentConsentRequired } from '@/core/vscode/agentConsentSetting';
import {
    blockListRefresherFor,
    runPendingBlockLibraryWork,
} from '@/features/dashboard/commands/configureBlockLibraryExecutor';
import {
    integrationUpdateProbe,
    updateIntegrationPairFor,
} from '@/features/dashboard/handlers/integrationUpdateHandlers';
import { findPendingBlockLibraryWork } from '@/features/dashboard/services/configureBlockLibraryWork';
import { updateContextOf } from '@/features/updates/handlers/handlerUpdateContext';
import { describePendingInstall } from '@/features/updates/services/blockLibraryInstall';
import { describeIntegrationUpdate } from '@/features/updates/services/integrationUpdates';
import {
    describeStopped,
    stoppedUpdates,
    type ApplyUpdatesResult,
    type StoppedUpdate,
} from '@/features/updates/services/updateApplyResult';
import { applyUpdatesHeadless } from '@/features/updates/services/updateApplyService';
import {
    computeProjectUpdateSelections,
    countSelections,
    type UpdateSelections,
} from '@/features/updates/services/updateSelections';
import type { Project } from '@/types/base';
import type { InstalledBlockLibrary } from '@/types/blockLibraries';
import type { HandlerContext } from '@/types/handlers';
import { toError } from '@/types/typeGuards';

/** Compact, human-readable summary of pending updates, and the libraries whose blocks come out. */
function summarize(selections: UpdateSelections, removals: InstalledBlockLibrary[]): Record<string, unknown> {
    return {
        ...(removals.length > 0 ? { blockLibraryRemove: removals.map((lib) => lib.name) } : {}),
        forkSync: selections.forkSync.map((f) => `${f.owner}/${f.repo}`),
        template: selections.template.length,
        // A colleague's demo reset since it was last taken: applied only on includeSourceReset.
        templateSourceReset: selections.template.filter((t) => t.sourceReset).length,
        finish: selections.finish.map((f) => `${f.clash.track}: ${f.clash.files.join(', ')}`),
        boilerplate: selections.boilerplate.map(
            (b) => `${b.base.template.owner}/${b.base.template.repo} ${b.base.commit.slice(0, 7)} → ${b.tested.slice(0, 7)}`,
        ),
        component: selections.component.map((c) => `${c.componentId} → ${c.latestVersion}`),
        adobeMcp: selections.adobeMcp.map((a) => `${a.packageName} → ${a.latestVersion}`),
        blockLibrary: selections.blockLibrary.map((b) => b.library.name),
        blockLibraryInstall: selections.blockLibraryInstall.map((b) =>
            describePendingInstall(b.library),
        ),
        integration: selections.integration.map(describeIntegrationUpdate),
    };
}

/**
 * The libraries the project records that its storefront will never get (EDS-116): the installer
 * skips them without a word, so "up to date" alone would hide them.
 */
function notTakenNote(project: Project): Record<string, unknown> {
    const names = librariesItCannotTake(project);
    if (names.length === 0) return {};
    return {
        blockLibrariesNotTaken: names,
        blockLibrariesNote:
            `${names.join(', ')} can't be added to this project's storefront: unknown, or another demo ` +
            'package\'s. Call configure_project with blockLibraries without them.',
    };
}

/**
 * The selections to apply: a template whose colleague's demo was reset since it was last taken
 * stays out unless the user chose it (owner, 2026-11-03). Applying it replaces the storefront.
 */
function withoutUnchosenReset(selections: UpdateSelections, includeSourceReset: boolean): UpdateSelections {
    if (includeSourceReset || !selections.template.some((t) => t.sourceReset)) return selections;
    return { ...selections, template: selections.template.filter((t) => !t.sourceReset) };
}

/**
 * What the same check finds for the current project once the apply has run, read
 * afresh since the apply saved it; undefined when the check could not run.
 */
async function stillAvailable(ctx: HandlerContext): Promise<number | undefined> {
    try {
        const project = await ctx.stateManager.getCurrentProject();
        if (!project) return undefined;
        const selections = await computeProjectUpdateSelections(project, ctx, integrationUpdateProbe(ctx));
        return countSelections(selections) + findPendingBlockLibraryWork(project).remove.length;
    } catch (error) {
        ctx.logger.warn(`[apply_updates] Could not check what is still available: ${toError(error).message}`);
        return undefined;
    }
}

/**
 * Why an apply that applied nothing did not, for the SC; undefined when it did something. A clash kept
 * in the local copy is what the call asked for, so it is something.
 */
function whyNothingApplied(
    result: ApplyUpdatesResult,
    stopped: StoppedUpdate[],
    removed: number,
): PlainText | undefined {
    if (result.totalApplied + removed > 0 || stopped.some((one) => one.keptIn)) return undefined;
    const categories = [
        result.forkSync, result.template, result.boilerplate, result.finish, result.component,
        result.adobeMcp, result.addon, result.blockLibraryInstall, result.integration,
    ];
    const why = [...categories.flatMap((one) => one.errors), ...categories.flatMap((one) => one.deferred ?? [])];
    return why[0] ?? plain('No update was applied.');
}

/**
 * Register the apply_updates tool on `server`.
 *
 * @param server     McpServer (typed `any`; see registerProjectTools docstring).
 * @param ctxFactory Builds a headless HandlerContext for each invocation.
 */
export function registerApplyUpdatesTool(
    server: McpToolServer,
    ctxFactory: () => HandlerContext,
): void {
    server.registerTool(
        'apply_updates',
        {
            needsAuth: ['github'],
            annotations: { readOnlyHint: false, destructiveHint: true },
            // rejected-words: not on screen (only an agent reads it)
            description:
                'Check and (with confirm:true) apply available updates for the current project — fork sync, template, components, Adobe MCP, block libraries, inspector SDK, and deployed integrations and their ERPs (the same pair update as update_integration, ERPs first) — and install any block library the project has selected (configure_project blockLibraries) whose blocks are not in its storefront repository yet, putting its blocks in the DA.live block list. A block library the project no longer selects (taken out of configure_project blockLibraries) has its blocks removed from the storefront repository and DA.live first, as Configure\'s Save does, except any the user changed or another library also has; summary.blockLibraryRemove names them, the answer\'s blockLibraryRemove says what came out and what stayed, and it needs the DA.live sign-in. blockLibrariesNotTaken names a library the project records that its storefront can never take (unknown, or another demo package\'s), which nothing installs. Without confirm, reports what is available. An integration pair whose project uses a different Adobe organization is listed, not deployed: categories.integration.deferred says to open that project. A template update brings a storefront built on Demo Builder\'s tested boilerplate (most are) to that tested version, never Adobe\'s latest, and puts its fixes back; categories.template.applied says when one could not be, and agentDetail names it. A storefront update never clashes with Demo Builder\'s own additions (its code fixes and Quick Edit wiring are set aside around Adobe\'s change and put back; a block library\'s block folders are left to the library\'s own update). An update that clashes with somebody\'s edits stops, changes nothing on GitHub, and is listed FIRST in the response: top-level stopped (project, update, files, edits saying whose edit each file holds, pushed:false) and message; check stopped before reading applied. The same clash is under categories.template.clashes or categories.boilerplate.clashes; onClash:keep leaves the clash in the project\'s local storefront copy for you to fix, and onClash:reset applies over the files, never on a tested-boilerplate storefront, whose way through a clash is reset_project. On a storefront built from a colleague\'s demo, template follows the colleague\'s repository, and categories.boilerplate brings its Adobe half to the same tested version when the Adobe commit it started from is known; it never resets, so a clash stops (or, with onClash:keep, is kept) and names the files. A template whose colleague\'s demo was reset to its template since the storefront last took it (summary.templateSourceReset) replaces the storefront with that reset, so confirm:true leaves it out: pass includeSourceReset:true only when the user has explicitly chosen it. A block library update adds its new blocks and replaces, in one commit, the blocks nobody has changed; a block the user edited, or one that can\'t be compared, stays as it is, and a block folder the user removed by hand is not put back. The update of a brand\'s own library (Bodea Blocks) also brings the brand\'s files (its theme, scripts and data, and their links in head.html) by the same rule, adding one the storefront never had. categories.addon.applied says how many blocks and files were brought up to date, and categories.addon.agentDetail names each file; categories.addon.leftOut names every block and file left, and why. With several libraries, each line starts with the library and its project. When the user\'s Block Libraries setting is Ask First, their confirmation of this call in VS Code is enough for that (with those confirmations turned off, nobody was asked and the blocks stay); when it is Off no block changes. categories.addon.deferred names a library left for either reason. A library whose repository can\'t be found fails alone, named under its category\'s errors; remove_custom_block_library takes a custom one off the project. After applying, remaining is how many updates the same check still finds for the project (one that failed, a pair in another organization, a clash that stopped): 0 means nothing is left. After a storefront update, the project\'s local storefront copy on this computer is brought up to GitHub; an update that reached GitHub is applied either way. localCopy (in a check, and after an apply) is present only when that copy was not refreshed: note says why in the Updates window\'s words, and changedFiles names the files changed there that stop it. replaceLocalChanges set to those files, with confirm:true, replaces them with GitHub\'s version and refreshes the copy, and does nothing else; the changes made to them on this computer are lost, so pass it only when the user has agreed.',
            inputSchema: {
                confirm: z
                    .boolean()
                    .optional()
                    .describe('Set true to apply; omit to only report what is available'),
                includeSourceReset: z
                    .boolean()
                    .optional()
                    .describe(
                        'Apply a template whose colleague\'s demo was reset since it was last taken '
                            + '(summary.templateSourceReset): it replaces the storefront with the reset. ONLY when the user chose it.',
                    ),
                replaceLocalChanges: z
                    .array(z.string())
                    .optional()
                    .describe(
                        'Files in the project\'s local storefront copy to replace with GitHub\'s version, as '
                            + 'localCopy.changedFiles names them; then the copy is refreshed. Only files still '
                            + 'changed are touched. With confirm:true it does this and nothing else; without, it '
                            + 'reports localCopy. ONLY when the user has agreed to lose those changes.',
                    ),
                onClash: z
                    .enum(['stop', 'keep', 'reset'])
                    .optional()
                    .describe(
                        'What a template or Adobe boilerplate update does when it clashes with edits in the '
                            + 'storefront. stop (the default): changes nothing and names the files. keep: applies '
                            + 'the update in the project\'s local storefront copy and leaves the clash there with git '
                            + 'conflict markers, for you to fix; categories.<template|boilerplate>.clashes[].keptIn '
                            + 'is the folder. Nothing is pushed. reset: ONLY when the user has explicitly chosen to '
                            + 'replace those files with the template\'s version, discarding their edits; template '
                            + 'only, and refused for a storefront built on Demo Builder\'s tested boilerplate '
                            + '(use reset_project).',
                    ),
            },
        },
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        async (args: any) => {
            const ctx = ctxFactory();
            const project = await ctx.stateManager.getCurrentProject();
            if (!project) {
                return asText({ success: false, error: 'No current project is open' }, plain('No project is open.'));
            }

            // Replace Changed Files, and nothing else (EDS-130).
            if (Array.isArray(args?.replaceLocalChanges) && args.replaceLocalChanges.length > 0) {
                return asText(await replaceLocalChangesCall(project, ctx, args.replaceLocalChanges, args.confirm === true));
            }

            const selections = await computeProjectUpdateSelections(project, ctx, integrationUpdateProbe(ctx));
            const removals = findPendingBlockLibraryWork(project).remove;
            const available = countSelections(selections) + removals.length;
            const summary = summarize(selections, removals);
            const notTaken = notTakenNote(project);

            if (available === 0) {
                return asText({ upToDate: true, available: 0, ...notTaken, ...(await localCopyCheck(project, ctx)) });
            }

            if (args?.confirm !== true) {
                return asText({
                    available,
                    summary,
                    ...notTaken,
                    ...(await localCopyCheck(project, ctx)),
                    message: `${available} update(s) available. Call again with confirm:true to apply.`,
                });
            }

            if (project.status === 'running') {
                return asText(
                    {
                        success: false,
                        error: 'Stop the running demo before applying updates (the headless updater will not stop it for you).',
                        available,
                        summary,
                    },
                    plainLine`"${plainName(project.name)}" is running.`,
                );
            }

            // Taking blocks out of DA.live needs its session: asked before anything changes.
            const daLive = removals.length > 0 ? await requireDaLive(ctx, ' to remove block libraries') : undefined;
            if (daLive) return asText({ success: false, ...daLive, available, summary });

            const phases: string[] = [];
            let localCopy: LocalCopyReport | undefined;
            const sayStep = stepPhaseReporter();
            const report = (stage: string, item?: string): void => {
                phases.push(item ? `${stage}: ${item}` : stage);
                sayStep(stage);
            };
            // Removals before installs, as Configure runs them: a library given up in the same
            // change as another is added lets go of its blocks before the new one is copied in.
            // Configure's own removal (EDS-118), held to the removals: installs stay with the updater.
            const removed = removals.length > 0
                ? await runPendingBlockLibraryWork(project, ctx, report, { install: [], remove: removals })
                : [];
            const result = await applyUpdatesHeadless(
                withoutRemovedLibraries(withoutUnchosenReset(selections, args?.includeSourceReset === true), removals),
                {
                    ...updateContextOf(ctx),
                    // The pair update the card's Update button runs, under this context.
                    updateIntegrationPair: (project, id, say) =>
                        updateIntegrationPairFor(ctx, project, id, say),
                    // Configure's block list refresh, so an installed library reaches the picker (EDS-116).
                    refreshBlockList: blockListRefresherFor(ctx, report),
                },
                // Collected for the RESULT and reported LIVE. The array is the
                // agent's after-the-fact record, an item per line; the live phase
                // is what the user sees while the wait is happening: the step's
                // name once, as the dashboard's apply shows it (progress vocabulary
                // slice 8). The item is written as the updater names it, not
                // through jobLine: it can open with a repository ("me/a") or, for a
                // component with no display name, its id, and jobLine capitalises a
                // phrase.
                report,
                // `args` is present here: a call without confirm:true returned above.
                // VS Code asked the SC before this ran, unless they turned that off.
                {
                    templateConflicts: args.onClash ?? 'stop',
                    librariesConfirmed: agentConsentRequired(),
                    // The copy on this computer: a note beside what was applied, never a failure (EDS-130).
                    onLocalCopy: (_project, outcome) => {
                        localCopy = localCopyReport(outcome) ?? localCopy;
                    },
                },
            );

            const remaining = await stillAvailable(ctx);
            // A clash at the TOP, before the counts: until 2026-10-30 it sat only under
            // categories.<template|boilerplate>.clashes, and an agent read the run as done.
            const stopped = stoppedUpdates(result);
            // One line per library, plus one when the block list was not refreshed: count libraries.
            const removalsFailed = removed.filter((line) => line.level === 'error').length;
            const removedOk = removals.length - removalsFailed;
            const why = whyNothingApplied(result, stopped, removedOk);
            const nothing = why ? (removed.find((line) => line.level === 'error')?.text ?? why) : undefined;
            return asText({
                ...(stopped.length > 0 ? { stopped, message: describeStopped(stopped) } : {}),
                // Read as a failure by the window, which said "done" without it (AI-91).
                ...(nothing ? { success: false } : {}),
                // The removals ran before the updater, outside its count (EDS-124).
                applied: result.totalApplied + removedOk,
                failed: result.totalFailed + removalsFailed,
                ...(remaining === undefined ? {} : { remaining }),
                categories: {
                    forkSync: result.forkSync,
                    template: result.template,
                    boilerplate: result.boilerplate,
                    finish: result.finish,
                    component: result.component,
                    adobeMcp: result.adobeMcp,
                    addon: result.addon,
                    blockLibraryInstall: result.blockLibraryInstall,
                    integration: result.integration,
                },
                // One line per library whose blocks came out, and one when the block list was not refreshed.
                ...(removed.length > 0 ? { blockLibraryRemove: removed.map((line) => line.text) } : {}),
                ...(localCopy ? { localCopy } : {}),
                phases,
            }, nothing);
        },
    );
}
