/**
 * delete_project (Phase 4) — permanently delete a Demo Builder project through the
 * button's own delete, `runProjectDelete` (PL-104 fix 6): the same order, stop rules and
 * DA.live sign-in, run with nobody to ask, so a sign-in it would ask for is refused with
 * the sentence saying which. Until then this tool re-ran the steps beside it.
 *
 * Name-addressed and EXTRA-STRICT for this irreversible op: requires
 * `confirm:true` AND a `confirmName` that exactly echoes the project name.
 *
 * The cloud resources are the checklist the button shows, as arguments, both
 * obeying `demoBuilder.cleanupBehavior` (AI-9, answered 2026-09-19): an argument the
 * call leaves out takes the setting's default, as the button's boxes do. Under `ask`
 * a plain call deletes only the local footprint; under `deleteAll` it deletes the
 * repository and site too. Until 2026-10-19 a left-out argument was read as `false`
 * before the setting was consulted, so `deleteAll` never applied to an agent (AI-71).
 *
 * `removeData` is the button's third box, "Uninstall Datapack" (walk F96): the data the
 * project's datapack put in Commerce, removed FIRST, the user's changes in it settled as
 * uninstall_datapack settles them (saved into their own pack; else `changes` and `saveAs`, refused
 * until answered). A removal that does not finish deletes nothing. Off unless asked, and no
 * setting turns it on: it writes to a store. Deleting a datapack itself is the library's job
 * (delete_library_datapack), never a project delete's.
 *
 * `removeAdobe` is the button's fourth box, "Remove the API Mesh and Integrations" (AB-87): on
 * unless the call says false, as the box starts ticked, and never under `localOnly`. It runs after
 * the storefront, through the Integrations screen's own Remove. With nobody to ask, Adobe must
 * already be signed in, or nothing is deleted; it is kept when another local project uses the
 * same Adobe workspace; and a removal that stops keeps the project and names what is still in Adobe.
 */

import { z } from 'zod';
import { agentCloudOutcome, type CloudCleanupChoice, resolveCloudCleanup } from './agentProjectCleanup';
import { ADDED_ARG, addedAnswer, CHANGES_DESCRIPTION, changesAnswer, changesNeedAnswer, type DatapackAnswerArgs, removalNeedsAnswer } from './datapackAnswerArgs';
import { asText } from './mcpToolResult';
import type { McpToolServer } from './mcpToolServer';
import { reportPhase } from '@/core/utils/agentPhaseChannel';
import { knownCause } from '@/core/utils/failureSentence';
import { plain, plainLine, plainName, type PlainText } from '@/core/utils/plainText';
import { projectByName } from '@/core/utils/projectByName';
import { projectDeleteAdobeDoor } from '@/features/dashboard/handlers/projectDeleteAdobeDoor';
import type { AskSaveAsName } from '@/features/eds/services/reset/edsResetDatapack';
import { extractEdsMetadata, type CleanupResultItem } from '@/features/eds/services/resourceCleanupHelpers';
import { type SharedOnline, sharedOnlineOf } from '@/features/eds/services/storefront/sharedRepoProjects';
import type { AdobeRemoval } from '@/features/projects-dashboard/services/adobeDeploymentRemoval';
import { hasRemovableData } from '@/features/projects-dashboard/services/datapackDataRemoval';
import { runProjectDelete, type ProjectDeleteRun } from '@/features/projects-dashboard/services/projectDeletionService';
import type { Project } from '@/types/base';
import type { HandlerContext } from '@/types/handlers';

/**
 * Register the delete_project tool on `server`.
 *
 * @param server     McpServer (typed `any`; see registerProjectTools docstring).
 * @param ctxFactory Builds a headless HandlerContext for each invocation.
 */
export function registerDeleteProjectTool(
    server: McpToolServer,
    ctxFactory: () => HandlerContext,
): void {
    server.registerTool(
        'delete_project',
        {
            needsAuth: false,
            annotations: { readOnlyHint: false, destructiveHint: true },
            description:
                `Permanently delete a project: its local files, optionally (removeData:true) its datapack's data in Commerce first, which datapackData reports (the user's changes in it are saved into their own pack; when the pack is not theirs it answers code CHANGES_NEED_ANSWER and deletes nothing until changes is keep with saveAs, or drop; changes:"drop" loses the user's changes in any pack, their own included; when things the user added keep part of the datapack in Commerce it answers code ADDED_NEED_ANSWER with them in added and deletes nothing until added answers; a removal that does not finish, or that leaves part in Commerce, deletes nothing and error names what was left), and optionally its GitHub repo and DA.live site (which also unpublishes the storefront and removes its product pages; productPages in the result says what happened to them; daLiveSite.publishSummary says whether the pages are gone, checked on the live host, or that it could not tell). When the pages are still live it stops: nothing else is deleted, the project is kept, and stopped says why. After the storefront it removes the project's API Mesh and App Builder integrations from Adobe unless removeAdobe:false (adobe in the result lists removed and left); Adobe must already be signed in, else nothing is deleted; each one in an Adobe workspace another local project uses is kept, adobe.kept says why and adobe.left lists it; a removal that stops keeps the project and adobe.left names what is still in Adobe; an Edge Delivery storefront this call did not take down is republished without them, and adobe.warnings says when the demo's storefront won't work without the mesh. Irreversible. Requires confirm:true and confirmName="<project name>".`,
            inputSchema: {
                name: z.string().describe('The project to delete: its folder name or its title (from list_projects)'),
                confirm: z.boolean().optional().describe('Must be true to proceed'),
                confirmName: z
                    .string()
                    .optional()
                    .describe('Must equal `name` exactly — guards this irreversible deletion'),
                deleteGithubRepo: z
                    .boolean()
                    .optional()
                    .describe(
                        "Also delete the project's GitHub repository (default: false, or true when the cleanupBehavior setting is deleteAll)",
                    ),
                deleteDaLiveSite: z
                    .boolean()
                    .optional()
                    .describe(
                        "Also delete the project's DA.live site and take its pages off the CDN (default: false, or true when the cleanupBehavior setting is deleteAll)",
                    ),
                removeData: z
                    .boolean()
                    .optional()
                    .describe(
                        "Also remove the project's datapack data from its Commerce instance, before anything else (default: false under every cleanupBehavior; refused under localOnly)",
                    ),
                removeAdobe: z
                    .boolean()
                    .optional()
                    .describe(
                        "Also remove the project's API Mesh and App Builder integrations from Adobe, after the storefront (default: true; refused under localOnly). Needs an Adobe sign-in",
                    ),
                changes: z.enum(['keep', 'drop']).optional().describe(CHANGES_DESCRIPTION),
                saveAs: z
                    .object({ displayName: z.string().min(1).describe('The name the user gave the new datapack, e.g. My Bodea') })
                    .optional()
                    .describe('With changes:"keep": the new datapack of the user\'s that their changes are saved as'),
                ...ADDED_ARG,
            },
        },
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        async (args: any) => {
            const name = String(args?.name ?? '').trim();
            if (!name) {
                return asText(
                    { deleted: false, error: 'name is required' },
                    plain('The agent did not say which project to delete.'),
                );
            }
            if (args?.confirm !== true || args?.confirmName !== name) {
                return asText(
                    {
                        // Confirmed under another name is a refusal; not confirmed yet is a question (AI-90).
                        ...(args?.confirm === true ? { deleted: false } : {}),
                        error: `delete_project permanently deletes the local project "${name}". To proceed, call again with confirm:true and confirmName:"${name}".`,
                        irreversible: true,
                    },
                    plainLine`The agent did not confirm the name of the project, "${plainName(name)}".`,
                );
            }

            const ctx = ctxFactory();
            const summaries = await ctx.stateManager.getAllProjects();
            const found = projectByName(summaries, name);
            if ('said' in found) {
                return asText(
                    { deleted: false, error: found.said, projects: summaries.map((p) => p.name) },
                    found.said,
                );
            }

            const folder = found.project.name;
            const project = await ctx.stateManager.loadProjectFromPath(found.project.path);
            if (!project) {
                return asText(
                    { deleted: false, error: `Failed to load project "${name}"` },
                    plainLine`The project "${plainName(name)}" could not be opened.`,
                );
            }

            // Left out is not "no": the setting decides (AI-71). A word is not a tick either.
            const asked = resolveCloudCleanup({
                deleteGithubRepo: tickOf(args?.deleteGithubRepo),
                deleteDaLiveSite: tickOf(args?.deleteDaLiveSite),
                removeData: tickOf(args?.removeData),
                removeAdobe: tickOf(args?.removeAdobe),
            });
            // What another project here still uses is never deleted with this one, as the button never offers it.
            const { choice, kept } = keepShared(asked, await sharedOnlineOf(ctx.stateManager, extractEdsMetadata(project), [project.path]));
            const removable = choice.removeData === true && (await hasRemovableData(project));
            const ran = await runAgentDelete(ctx, project, choice, { removable, args });
            if ('stop' in ran) return asText({ deleted: false, name: folder, ...ran.stop }, ran.said);

            const data = choice.removeData ? { datapackData: dataOutcome(removable, ran.run) } : {};
            const cloud = agentCloudOutcome(project, ran.run, ran.results);
            const adobe = ran.run.adobe ? { adobe: agentAdobeOutcome(ran.run.adobe) } : {};
            // Stopped: the data was not all removed, pages are still live (EDS-65), or the Adobe
            // side did not all come out (AB-87). The project is how a second try finds what is left.
            if (ran.run.stopped) {
                const dataRan = stoppedAfterData(ran.run, cloud);
                return asText({ deleted: false, name: folder, ...(dataRan ? data : {}), ...cloud, ...adobe, error: ran.run.stopped }, ran.run.stopped);
            }
            return asText({
                deleted: true,
                name: folder,
                ...data,
                ...cloud,
                ...adobe,
                ...(kept.length > 0 ? { kept } : {}),
                ...(choice.refusedBySetting ? { note: choice.refusedBySetting } : {}),
            });
        },
    );
}

/** What the agent's delete hands back: the button delete's run and rows, or why it answered early (`said`: for the SC). */
type AgentDelete =
    | { run: ProjectDeleteRun; results: CleanupResultItem[] }
    | { stop: Record<string, unknown>; said?: PlainText };

/**
 * The button's own delete (`runProjectDelete`, PL-104 fix 6): the datapack's data first, then
 * what the choice names online, then the files, in its order and with its stop rules. Nobody is
 * there to ask, so each sign-in it would ask for is refused instead (`nobodyToAsk`), and the
 * datapack's changes take the answer the call gave up front, or stop it until one is given.
 */
async function runAgentDelete(
    ctx: HandlerContext,
    project: Project,
    choice: CloudCleanupChoice,
    data: { removable: boolean; args: DatapackAnswerArgs | undefined },
): Promise<AgentDelete> {
    let unanswered: string | undefined;
    const askName: AskSaveAsName = (asked) => {
        unanswered = asked.sentence ?? "The user changed this datapack's data since it was installed.";
        return Promise.resolve(undefined);
    };
    const answer = changesAnswer(data.args);
    const results: CleanupResultItem[] = [];
    const cleanupOptions = {
        deleteGitHubRepo: choice.deleteGithubRepo,
        deleteDaLiveSite: choice.deleteDaLiveSite,
        removeDatapackData: data.removable,
        nobodyToAsk: true as const,
    };
    const adobe = choice.removeAdobe ? { adobe: projectDeleteAdobeDoor(ctx) } : {};
    try {
        const run = await runProjectDelete(
            ctx,
            project,
            { cleanupOptions, askName: answer === undefined ? askName : { given: answer }, added: addedAnswer(data.args), cleanupResults: results, ...adobe },
            (stage) => reportPhase(stage),
        );
        if (unanswered !== undefined) return { stop: changesNeedAnswer(unanswered, 'deleted') };
        if (run.added) return { stop: removalNeedsAnswer({ ...(run.stopped ? { kept: run.stopped } : {}), added: run.added }, 'deleted') };
        return { run, results };
    } catch (err) {
        const error = err instanceof Error ? err.message : String(err);
        return { stop: { ...agentCloudOutcome(project, {}, results), error }, said: knownCause(err) };
    }
}

/** The choice with what another project uses taken out, and a sentence for each kept. */
function keepShared(choice: CloudCleanupChoice, shared: SharedOnline): { choice: CloudCleanupChoice; kept: string[] } {
    const kept: string[] = [];
    const out = { ...choice };
    if (out.deleteGithubRepo && shared.repo.length > 0) {
        out.deleteGithubRepo = false;
        kept.push(`Kept the GitHub repository: ${shared.repo.join(', ')} also uses it.`);
    }
    if (out.deleteDaLiveSite && shared.site.length > 0) {
        out.deleteDaLiveSite = false;
        kept.push(`Kept the DA.live site: ${shared.site.join(', ')} also uses it.`);
    }
    return { choice: out, kept };
}

/** Nothing ran: no install record and no install target, so nothing of the pack was installed. */
const NOTHING_INSTALLED =
    "No website and store view were ever recorded for this project's datapack, so nothing of it was installed in Commerce and there was none to remove.";

/** No datapack data Demo Builder installed: nothing was asked of the removal. */
const NO_DATA =
    'This project has no datapack data Demo Builder installed in a Commerce instance, so there was none to remove.';

/**
 * What removing the data did, beside a delete that went ahead. A removal that went through carries the
 * row's line as its note: where the changes went first, and what the uninstall took out of a shared
 * catalog, which stays in the store (DI-25).
 */
function dataOutcome(removable: boolean, run: ProjectDeleteRun): { removed: boolean; note?: string } {
    if (!removable) return { removed: false, note: NO_DATA };
    if (run.nothingInstalled) return { removed: false, note: NOTHING_INSTALLED };
    return run.note ? { removed: true, note: run.note } : { removed: true };
}

/** Whether the delete stopped after the datapack's data went: online, or at the Adobe step itself. */
function stoppedAfterData(run: ProjectDeleteRun, cloud: { stopped?: string }): boolean {
    return cloud.stopped !== undefined || run.adobe?.stopped !== undefined;
}

/**
 * What the delete did in Adobe, for an agent: the names removed and left, why they were kept, and
 * what was not cleaned up. Why it stopped is the answer's own `error`, so it is not said twice.
 */
function agentAdobeOutcome(adobe: AdobeRemoval): Record<string, unknown> {
    return {
        removed: adobe.removed,
        left: adobe.left,
        ...(adobe.kept ? { kept: adobe.kept } : {}),
        ...(adobe.agentDetail ? { agentDetail: adobe.agentDetail } : {}),
        ...(adobe.warnings ? { warnings: adobe.warnings } : {}),
    };
}

/** A checkbox argument: a boolean as given, anything else left for the setting to decide. */
function tickOf(value: unknown): boolean | undefined {
    return typeof value === 'boolean' ? value : undefined;
}
