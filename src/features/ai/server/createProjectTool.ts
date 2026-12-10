/**
 * create_project (Phase 3b) — headless, parameterized project creation for both
 * headless and EDS stacks.
 *
 * Reuses the wizard's own `buildProjectConfig` to assemble the exact creation
 * config (no divergence) and runs `executeProjectCreation`. Creation never
 * anchors the window to the project (the always-root home model keeps the
 * window at the projects root, so the live MCP session is never killed).
 * Returns the new project's name/path; the agent keeps working via
 * name-addressed tools, and can offer `open_view` to surface it.
 *
 * EDS stacks additionally run the existing storefront-setup orchestration
 * (`createProjectEds.ts`). The creation config is `createProjectConfig.ts`; the
 * Adobe context it records is `createProjectAdobe.ts` (AI-95 split them out).
 *
 * Validation follows the "validate, agent may choose" rule. All Adobe/GitHub/
 * DA.live auth is pre-flighted silently; a missing/expired session returns a
 * `needsAuth` handoff (agent → sign_in) instead of proceeding.
 *
 * LIVE-VERIFICATION (mocked in tests): the real `storefront-setup-start` run
 * (cloud-resource creation), its exact context needs, the edsConfig field
 * threading into `buildProjectConfig`, and cross-phase idempotency on re-run must
 * be validated against a real GitHub/DA.live/Adobe environment.
 */

import * as path from 'path';
import { z } from 'zod';
import { runWithAdobeTarget } from './adobeTargetStore';
import { isOrgMismatchError, orgMismatchResult } from './adobeTools';
import { untilAgentHearsBack } from './continueProjectCreationTool';
import { adobeIfDeploying, leanOrg, orgToChoose } from './createProjectAdobe';
import {
    creationConfig,
    parseStoreScope,
    projectsDir,
    stoppedOf,
    type CreateArgs,
    type CreationSeed,
} from './createProjectConfig';
import { createEds } from './createProjectEds';
import { missingCreateInputs, missingInputsRefusal } from './createProjectInputs';
import { resolvePackage } from './createProjectPackage';
import { asText, notCreated } from './mcpToolResult';
import type { McpToolServer } from './mcpToolServer';
import { storeScopeSchema, type StoreScope } from './storeScope';
import { ACCS_GRAPHQL_ENDPOINT } from '@/core/config/envVarKeys';
import { NO_GUEST_PRODUCTS_WARNING } from '@/core/constants';
import { whileRunning } from '@/core/state/projectWorkRunning';
import { createWorkingProjectStateManager } from '@/core/state/workingProjectStateManager';
import { knownCause } from '@/core/utils/failureSentence';
import { plain } from '@/core/utils/plainText';
import { projectNaming } from '@/core/validation/projectNaming';
import { getStackById } from '@/features/components/services/demoPackageLoader';
import { projectRowOf } from '@/features/components/services/storefrontResolver';
import { mapBackendToEnvironmentType } from '@/features/eds/services/storefrontConfigParams';
import { probeStoreViewProducts } from '@/features/eds/services/storeViewProducts';
import { pausedRunEnd } from '@/features/project-creation/handlers/creationAgentPause';
import { cleanupFailedCreation } from '@/features/project-creation/handlers/creationFailureCleanup';
import { projectNameProblem } from '@/features/project-creation/handlers/creationNameCheck';
import { runCreation } from '@/features/project-creation/handlers/creationRun';
import { claimCreationStop } from '@/features/project-creation/handlers/creationStop';
import { creationPath } from '@/features/project-creation/handlers/executorPreflight';
import { warnsOfNoProducts } from '@/types/commerceStore';
import type { ProjectDatapack } from '@/types/datapack';
import type { DemoPackage } from '@/types/demoPackages';
import type { HandlerContext } from '@/types/handlers';
import type { ImportedFrom } from '@/types/projectFile';

/** A new project's name, as every creating tool takes it (AI-86). */
export const NEW_PROJECT_NAME = z
    .string()
    .describe(
        'Name for the new project, as the user says it: spaces and capitals are fine ("Bodea B2B Demo"). ' +
            'It becomes the title, and the folder name is made from it ("bodea-b2b-demo"). The answer has both.',
    );

/** Headless (non-EDS) creation path. */

async function createHeadless(
    ctx: HandlerContext,
    args: CreateArgs,
    pkg: DemoPackage,
    packages: DemoPackage[],
) {
    const resolved = await adobeIfDeploying(ctx, args, pkg);
    if ('error' in resolved) return notCreated(resolved.error);
    const { adobe } = resolved;

    const config = await creationConfig(args, adobe, packages);
    const ended = (async () => {
        try {
            // Run creation under the stored session org context so any `aio` work
            // targets the selected org/workspace via env (no global mutation). The
            // wizard's run: its 30-minute limit and its stop (PL-104 fix 14).
            await runWithAdobeTarget(() => runCreation(ctx, config));
        } catch (err) {
            // Undo what the failed creation built, as the wizard does (owner, 2026-10-16).
            await cleanupFailedCreation(ctx, config);
            if (isOrgMismatchError(err)) return orgMismatchResult(leanOrg(adobe?.org));
            return asText({ created: false, ...stoppedOf(err), error: err instanceof Error ? err.message : String(err) }, knownCause(err));
        }
        return asText({
            created: true,
            name: args.projectName,
            title: args.title,
            path: path.join(projectsDir(), args.projectName),
            // Not the block tools or sync_storefront: both need an Edge Delivery storefront.
            hint: 'Operate on it by name with the project tools (get_project_status, start_demo, update_project_config, …).',
            ...args.report,
        });
    })();
    // A failed step pauses the run; the agent hears "paused" and answers (F307).
    return untilAgentHearsBack(ctx, args.projectName, ended);
}

/**
 * The store-view product check (EDS-46), as the store pickers run it: on ACCS,
 * for the scope the caller chose, one anonymous Catalog Service search. Answers
 * the warning to add to the result, or nothing — including whenever the check
 * cannot answer. Never blocks creation: a demo may be meant to start empty.
 */
async function storeViewWarnings(
    ctx: HandlerContext,
    stackId: string,
    accsEndpoint: string | undefined,
    storeScope: StoreScope | undefined,
): Promise<{ warnings: string[] } | undefined> {
    if (!storeScope || !accsEndpoint) return undefined;
    if (mapBackendToEnvironmentType(getStackById(stackId)?.backend) !== 'accs') return undefined;
    const verdict = await probeStoreViewProducts(
        accsEndpoint,
        {
            websiteCode: storeScope.website,
            storeCode: storeScope.store,
            storeViewCode: storeScope.storeView,
        },
        ctx.logger,
    );
    return warnsOfNoProducts(verdict) ? { warnings: [NO_GUEST_PRODUCTS_WARNING] } : undefined;
}

/** One creation, as either door states it: `create_project`'s arguments, or a project file's. */
interface CreationRequest {
    /** The name as typed: its title. The folder name is made from it (AI-86). */
    projectName: string;
    pkgId: string;
    stackId: string;
    link?: string;
    repoName?: string;
    githubOwner?: string;
    daLiveOrg?: string;
    daLiveSite?: string;
    accsEndpoint?: string;
    /** Already checked by `parseStoreScope`. */
    storeScope?: StoreScope;
    /** EDS: the repository and DA.live site already exist; use them as they are. */
    adoptExisting?: boolean;
    /** EDS: the repository exists; reset it to the template, as the wizard's Reset to Template. */
    resetExisting?: boolean;
    seed?: CreationSeed;
    /** A demo bundle the project is made from (EDS-72); Edge Delivery only. */
    importedFrom?: ImportedFrom;
    report?: Record<string, unknown>;
}

/**
 * Create the project. The ONE creation path on the agent surface: `create_project`
 * and `create_project_from_file` both end here, so they cannot assemble or run a
 * creation differently.
 *
 * @param ctx     Headless HandlerContext for this call.
 * @param request What to build, already validated and consented to.
 * @returns the tool result
 */
export async function runProjectCreation(ctx: HandlerContext, request: CreationRequest) {
    const naming = projectNaming(request.projectName);
    if ('said' in naming) return notCreated({ error: naming.said }, naming.said);
    const { name: projectName, title } = naming;
    // The wizard's name check, before anything is built: creation removes whatever
    // folder already has this name, so a reused name deleted that project (AI-73).
    const problem = await projectNameProblem(ctx.stateManager, { projectName });
    if (problem) return asText({ created: false, error: problem.detail }, problem.detail);
    const target = creationPath({ projectName });
    // Built as its own project, not as the person's current one (AI-15): creation saves
    // the project at every phase, and each real save made it current, so an agent's
    // create switched the project an SC had open on screen.
    const building: HandlerContext = {
        ...ctx,
        stateManager: createWorkingProjectStateManager(ctx.stateManager, () => target),
    };
    // Listed as running for the whole run, storefront included, so the projects list
    // shows the tile from the start rather than once the project file appears (PL-82).
    // Stoppable for the whole run too: storefront setup and creation join this one stop,
    // so cancel_project_creation reaches either (F275).
    const stop = claimCreationStop(target);
    // The call can answer "paused" while the run goes on (AI-94): then the tile's mark, the
    // stop and the switch to the new project all wait for the run's end, not the answer.
    let runEnd: Promise<unknown> | undefined;
    try {
        const result = await whileRunning(target, 'creating', async () => {
            const answer = await resolveAndCreate(building, { ...request, projectName, title }, stop.signal);
            const pausedEnd = pausedRunEnd(projectName);
            if (pausedEnd) void whileRunning(target, 'creating', () => pausedEnd);
            runEnd = pausedEnd;
            return answer;
        });
        if (runEnd) {
            // A project the agent picks while the run waits is its choice: the end leaves it.
            const before = ctx.agentWorkingProject?.path;
            void runEnd.then(async () => {
                if (ctx.agentWorkingProject?.path === before) await workOnWhatItMade(ctx, target);
            });
        } else await workOnWhatItMade(ctx, target);
        return result;
    } finally {
        if (runEnd) void runEnd.finally(() => stop.release());
        else stop.release();
    }
}

/** The agent goes on working on what it made: its next tools act on the new project. */
async function workOnWhatItMade(ctx: HandlerContext, target: string): Promise<void> {
    if (ctx.agentWorkingProject && (await projectExistsAt(ctx, target))) ctx.agentWorkingProject.path = target;
}

/** Is there a project at this folder now (its manifest loads)? */
async function projectExistsAt(ctx: HandlerContext, folder: string): Promise<boolean> {
    return (await ctx.stateManager.loadProjectFromPath(folder)) !== null;
}

/** The run itself, once the name is known to be usable. */
async function resolveAndCreate(
    ctx: HandlerContext,
    request: CreationRequest & Pick<CreateArgs, 'title'>,
    stopSignal: AbortSignal,
) {
    const { pkgId, stackId, link, ...rest } = request;
    if (rest.importedFrom && !stackId.startsWith('eds-')) {
        return notCreated(
            { error: "A demo bundle's storefront is Edge Delivery, but its setup names a headless stack." },
            plain("The demo bundle's setup can't be used."),
        );
    }
    const resolved = await resolvePackage(ctx, { pkgId, stackId, link });
    if ('error' in resolved) return notCreated(resolved.error, plain("Its demo package can't be used."));
    const { pkg, storefront, packages, demo } = resolved;
    // A project row never carries the card's zip record.
    // An added demo whose package names its Commerce instance needs no endpoint
    // from the caller (EDS-22); one the caller passes still wins.
    const accsEndpoint = rest.accsEndpoint ?? demo?.configDefaults?.[ACCS_GRAPHQL_ENDPOINT];
    const warned = await storeViewWarnings(ctx, stackId, accsEndpoint, rest.storeScope);
    const report = warned ? { ...rest.report, ...warned } : rest.report;
    const args = { ...rest, report, accsEndpoint, pkgId: pkg.id, stackId, demo: projectRowOf(demo), stopSignal };

    return stackId.startsWith('eds-')
        ? createEds(ctx, args, pkg, storefront, packages)
        : createHeadless(ctx, args, pkg, packages);
}

/** An optional text input as the creation takes it: absent or empty is none. */
function textOrNone(value: unknown): string | undefined {
    return value ? String(value) : undefined;
}

/**
 * The datapack an agent chose for its new project, checked as the wizard's step would
 * hand it; and the repository choice, which may not both keep and wipe the repository.
 */
function datapackChoice(
    raw: unknown,
    adoptExisting?: boolean,
    resetExisting?: boolean,
): { datapack?: ProjectDatapack } | { error: string } {
    if (adoptExisting === true && resetExisting === true) {
        return {
            error: 'Pass adoptExisting or resetExisting, not both: one keeps the repository as it is, the other wipes it.',
        };
    }
    if (!raw) return {};
    const { name, version, store } = raw as { name?: string; version?: string; store?: string };
    if (!name || !version) return { error: 'datapack needs a name and a version, from find_datapacks.' };
    if (store !== undefined && store !== 'library' && store !== 'installer') {
        return { error: `datapack.store is library or installer, not ${store}.` };
    }
    return { datapack: { name, version, ...(store ? { store } : {}) } };
}

/**
 * Register `create_project`.
 * @param server     McpServer (typed `any`; see registerProjectTools docstring).
 * @param ctxFactory Builds a headless HandlerContext per call.
 */
export function registerCreateProjectTool(
    server: McpToolServer,
    ctxFactory: () => HandlerContext,
): void {
    server.registerTool(
        'create_project',
        {
            needsAuth: ['github', 'dalive'],
            annotations: { readOnlyHint: false, destructiveHint: false },
            title: 'Create Project',
            description:
                "Create a new Demo Builder project headlessly from a package + stack. The package is a shipped brand id, an added demo's id (added:owner/repo, from list_demo_packages), or a colleague's demo given as link (probed and added first). EDS stacks also provision a GitHub repo + DA.live content. storeScope sets the store codes at creation, as configure_project does. Can pause for the user mid-run (a new repo needs the AEM Code Sync GitHub App, which only they can install): the call answers paused:true at once, naming the repository and the install page, and the run resumes by itself once the app is installed (it waits up to 30 minutes). Tell the user, then answer continue_project_creation with Check Again; do not call create_project again. A step that fails pauses the creation: the call answers paused:true with the step, the reason (with agentDetail, the run's own words, when there are any) and its answers, every step before it done. Fix the cause, then answer with continue_project_creation. An ACCS stack records the session's Adobe organization, as the wizard does: sign in and select_org first. Requires confirm:true",
            inputSchema: {
                projectName: NEW_PROJECT_NAME,
                package: z
                    .string()
                    .optional()
                    .describe(
                        'Demo package / brand id, or an added demo id (from list_demo_packages). Omit when passing link.',
                    ),
                link: z
                    .string()
                    .optional()
                    .describe(
                        "A colleague's demo: a GitHub link or its site address. Added to your list first, then built on. Omit when passing package.",
                    ),
                stack: z
                    .string()
                    .describe(
                        'Architecture stack id (from list_stacks). An eds- stack also needs repoName, daLiveOrg and daLiveSite; an eds-...-accs stack also accsEndpoint; any ...-accs stack an Adobe organization (select_org first).',
                    ),
                repoName: z
                    .string()
                    .optional()
                    .describe('EDS only: name for the new GitHub storefront repo'),
                githubOwner: z
                    .string()
                    .optional()
                    .describe(
                        'EDS only: the GitHub account or organization to create the repo under (default: the signed-in account)',
                    ),
                daLiveOrg: z.string().optional().describe('EDS only: DA.live organization'),
                daLiveSite: z.string().optional().describe('EDS only: DA.live site name'),
                adoptExisting: z
                    .boolean()
                    .optional()
                    .describe(
                        'EDS only: the repo (githubOwner/repoName) and DA.live site (daLiveOrg/daLiveSite) already exist — use them as they are, code and content untouched, instead of creating them. For rebuilding a deleted project whose storefront survived.',
                    ),
                resetExisting: z
                    .boolean()
                    .optional()
                    .describe(
                        "EDS only: the repo (githubOwner/repoName) already exists — wipe it and make it again from the demo's template, and copy the site's content fresh, as the wizard's Reset to Template does. Replaces all of the repo's code; confirm with the user.",
                    ),
                accsEndpoint: z
                    .string()
                    .optional()
                    .describe(
                        "EDS + ACCS only: Adobe Commerce Cloud GraphQL endpoint (default: an added demo's own, when its package names one)",
                    ),
                datapack: z
                    .object({
                        name: z.string().describe('Datapack name from find_datapacks'),
                        version: z.string().describe('Its version from find_datapacks'),
                        store: z.string().optional().describe('library or installer (default), as find_datapacks names it'),
                    })
                    .optional()
                    .describe(
                        "The datapack the new project installs into its store, as the wizard's Datapacks step chooses (default: none)",
                    ),
                // The same input configure_project takes (AI-11), so the demo's codes
                // need not be published first and corrected after.
                storeScope: storeScopeSchema.optional(),
                confirm: z
                    .boolean()
                    .optional()
                    .describe(
                        'Must be true — creates a project (clones repos, installs deps; EDS also creates a real GitHub repo + DA.live content)',
                    ),
            },
        },
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        async (args: any) => {
            const projectName = String(args?.projectName ?? '').trim();
            const link = args?.link ? String(args.link) : undefined;
            const pkgId = String(args?.package ?? '');
            const stackId = String(args?.stack ?? '');
            const missing = await missingCreateInputs(args, () => orgToChoose(ctxFactory()));
            if (missing.length > 0) return notCreated(missingInputsRefusal(missing));
            const scope = parseStoreScope(stackId, args?.storeScope);
            if ('error' in scope) return notCreated(scope);
            const datapack = datapackChoice(args?.datapack, args?.adoptExisting, args?.resetExisting);
            if ('error' in datapack) return notCreated(datapack);
            if (args?.confirm !== true) {
                return asText({
                    error: 'create_project requires confirm:true — it installs dependencies and, for EDS, creates a real GitHub repo + DA.live content. Ask the user to confirm.',
                });
            }

            return runProjectCreation(ctxFactory(), {
                projectName,
                pkgId,
                stackId,
                link,
                repoName: textOrNone(args.repoName),
                githubOwner: textOrNone(args.githubOwner),
                daLiveOrg: textOrNone(args.daLiveOrg),
                daLiveSite: textOrNone(args.daLiveSite),
                accsEndpoint: textOrNone(args.accsEndpoint),
                storeScope: scope.storeScope,
                ...(args.adoptExisting === true ? { adoptExisting: true } : {}),
                ...(args.resetExisting === true ? { resetExisting: true } : {}),
                ...(datapack.datapack ? { seed: { datapack: datapack.datapack } } : {}),
            });
        },
    );
}
