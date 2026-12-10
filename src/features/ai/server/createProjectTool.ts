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
 * (`storefront-setup-start` → creates the GitHub repo from template, DA.live
 * content, Helix config) via a CAPTURING context, so the single tool call returns
 * the full per-phase progress timeline for the agent to narrate. Failures return
 * a structured, re-runnable result (the orchestration skips already-created
 * resources on retry).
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
import { getAdobeTarget, runWithAdobeTarget } from './adobeTargetStore';
import { isOrgMismatchError, orgMismatchResult } from './adobeTools';
import { untilAgentHearsBack } from './continueProjectCreationTool';
import {
    hasEdsInputs,
    missingCreateInputs,
    missingInputsRefusal,
    missingStackInputs,
} from './createProjectInputs';
import { resolvePackage } from './createProjectPackage';
import { storeListForCreation } from './creationStoreList';
import { asText, notCreated } from './mcpToolResult';
import type { McpToolServer } from './mcpToolServer';
import {
    lastCompleteData,
    toPhaseTimeline,
    withCapturedProgress,
    type CapturedEvent,
} from './progressCapture';
import {
    NO_BACKEND_FOR_SCOPE,
    storeScopeEnv,
    storeScopeSchema,
    type StoreScope,
} from './storeScope';
import { ACCS_GRAPHQL_ENDPOINT } from '@/core/config/envVarKeys';
import { isMeshComponentId , NO_GUEST_PRODUCTS_WARNING } from '@/core/constants';
import { dispatchHandler } from '@/core/handlers/dispatchHandler';
import { whileRunning } from '@/core/state/projectWorkRunning';
import { createWorkingProjectStateManager } from '@/core/state/workingProjectStateManager';
import { knownCause } from '@/core/utils/failureSentence';
import { plain } from '@/core/utils/plainText';
import { resolveProjectsRoot } from '@/core/utils/projectsRoot';
import { projectNaming } from '@/core/validation/projectNaming';
import {
    getAutoSelectedOptionalDependencies,
    getStackById,
    isMeshRequired,
} from '@/features/components/services/demoPackageLoader';
import { projectRowOf } from '@/features/components/services/storefrontResolver';
import { commerceBackendOf } from '@/features/data-installer/services/commerceBackend';
import { edsHandlers } from '@/features/eds/handlers/edsHandlers';
import { getDaLiveAuthService, getGitHubServices } from '@/features/eds/handlers/edsHelpers';
import { companyManagedHandoff, isCompanyManagedLogin } from '@/features/eds/services/github/companyManagedAccount';
import { mapBackendToEnvironmentType } from '@/features/eds/services/storefrontConfigParams';
import { probeStoreViewProducts } from '@/features/eds/services/storeViewProducts';
import { pausedRunEnd } from '@/features/project-creation/handlers/creationAgentPause';
import { cleanupFailedCreation } from '@/features/project-creation/handlers/creationFailureCleanup';
import { projectNameProblem } from '@/features/project-creation/handlers/creationNameCheck';
import { runCreation } from '@/features/project-creation/handlers/creationRun';
import { claimCreationStop, stepBoundary } from '@/features/project-creation/handlers/creationStop';
import { creationPath } from '@/features/project-creation/handlers/executorPreflight';
import { pickStorefrontDerived } from '@/features/project-creation/ui/steps/edsConfigFromStorefront';
import {
    buildProjectConfig,
    type ProjectConfigSource,
} from '@/features/project-creation/ui/wizard/wizardHelpers';
import { warnsOfNoProducts } from '@/types/commerceStore';
import type { ProjectDatapack } from '@/types/datapack';
import type { DemoPackage, Storefront } from '@/types/demoPackages';
import { ErrorCode } from '@/types/errorCodes';
import type { HandlerContext, HandlerResponse } from '@/types/handlers';
import type { AddedDemo, BundleImportResult, ImportedFrom } from '@/types/projectFile';
import type { WizardState } from '@/types/webview';
import type { GitHubUser, StorefrontSetupCompletePayload } from '@/types/webviewPayloads';
import type { ProjectCreationConfig, StorefrontSetupStartPayload } from '@/types/webviewRequests';

/** Project a possibly-undefined org down to the lean `{ id, name }` surfaced on a mismatch. */
function leanOrg(
    org: WizardState['adobeOrg'] | undefined,
): { id: string; name?: string } | undefined {
    return org?.id ? { id: org.id, name: org.name } : undefined;
}

function projectsDir(): string {
    return resolveProjectsRoot();
}

/**
 * The backend's Commerce endpoint, recorded where the wizard's Connection step
 * records it: `componentConfigs[<backend id>].ACCS_GRAPHQL_ENDPOINT`.
 *
 * Until 2026-09-30 `accsEndpoint` reached only the storefront's `config.json`,
 * so an agent-created project had a Commerce store scope and no Commerce
 * endpoint — the REST tools, the mesh env and the admin link all read the
 * backend's config and found nothing (AB-53, project `tailspin`).
 */
function backendEndpointConfig(
    stackId: string,
    accsEndpoint: string | undefined,
    storeScope?: StoreScope,
): ProjectConfigSource['componentConfigs'] {
    const backend = getStackById(stackId)?.backend;
    if (!backend || (!accsEndpoint && !storeScope)) return {};
    return {
        [backend]: {
            ...(accsEndpoint ? { [ACCS_GRAPHQL_ENDPOINT]: accsEndpoint } : {}),
            // The scope the caller chose (AI-11), where configure_project writes it
            // (under the names this backend reads), so the config.json creation
            // generates names it from the start.
            ...(storeScope ? storeScopeEnv(storeScope, backend) : {}),
        },
    };
}

/**
 * Check a `storeScope` argument the way `configure_project`'s schema does, before
 * anything is created: all three codes, as text, and a backend to hold them.
 *
 * @returns the scope (undefined when none was given), or the refusal
 */
export function parseStoreScope(
    stackId: string,
    raw: unknown,
): { storeScope?: StoreScope } | { error: string } {
    if (raw === undefined) return {};
    const parsed = storeScopeSchema.safeParse(raw);
    if (!parsed.success) {
        return { error: 'storeScope needs all three codes as text: website, store and storeView.' };
    }
    if (!getStackById(stackId)?.backend) return { error: NO_BACKEND_FOR_SCOPE };
    return { storeScope: parsed.data };
}

const NEEDS_ADOBE = {
    needsAuth: 'adobe',
    message:
        'Adobe sign-in required (this project deploys an API Mesh). Use get_auth_status, then sign_in(provider:"adobe", confirm:true).',
};

const NEEDS_ADOBE_ORG = {
    needsAuth: 'adobe',
    message:
        'Adobe sign-in required (an ACCS project records its Adobe organization). Use get_auth_status, then sign_in(provider:"adobe", confirm:true).',
};

const NO_SESSION_ORG = {
    error: 'An Adobe organization is required for an ACCS project. Select one first: select_org.',
};

/**
 * The Adobe organization an ACCS project records, as the wizard records it at its Sign-in step.
 * Only the MCP session's (`select_org`): the machine's last selection is whatever another window
 * chose, and recording it is the fiction a mesh-free creation is kept from.
 */
async function requireAdobeOrg(ctx: HandlerContext): Promise<{ org: WizardState['adobeOrg'] } | { error: object }> {
    const mgr = ctx.authManager;
    if (!mgr || !(await mgr.isAuthenticated())) return { error: NEEDS_ADOBE_ORG };
    const stored = getAdobeTarget();
    if (!stored?.orgId) return { error: NO_SESSION_ORG };
    return {
        org: { id: stored.orgId, code: stored.orgCode ?? '', name: stored.orgName ?? '' } as WizardState['adobeOrg'],
    };
}

/** Resolve current Adobe context, or a structured handoff/precondition error. */
async function requireAdobeWorkspace(ctx: HandlerContext): Promise<
    | {
          org: WizardState['adobeOrg'];
          project: WizardState['adobeProject'];
          workspace: WizardState['adobeWorkspace'];
      }
    | { error: object }
> {
    const mgr = ctx.authManager;
    if (!mgr || !(await mgr.isAuthenticated())) return { error: NEEDS_ADOBE };

    // Prefer the MCP SESSION target.
    //
    // The refusal below tells the agent to run select_org → select_project →
    // select_workspace. Those write `adobeTargetStore` and deliberately do NOT
    // run `aio console select` (see adobeTools.ts's header). `getCurrentWorkspace()`
    // resolves through `aio console where` — the machine-global selection — so
    // following that instruction changed nothing here, and creation recorded
    // whatever another window or an earlier session last selected.
    //
    // `runWithAdobeTarget` already wraps EXECUTION with the session target, so
    // reading it here is what makes the recorded context and the executed context
    // the same thing.
    const stored = getAdobeTarget();
    if (stored?.orgId && stored.projectId && stored.workspaceId) {
        return {
            org: {
                id: stored.orgId,
                code: stored.orgCode ?? '',
                name: stored.orgName ?? '',
            } as WizardState['adobeOrg'],
            project: {
                id: stored.projectId,
                name: stored.projectName ?? '',
            } as WizardState['adobeProject'],
            workspace: {
                id: stored.workspaceId,
                name: stored.workspaceName ?? '',
            } as WizardState['adobeWorkspace'],
        };
    }

    // No session selection — fall back to the resolved context. Correct when the
    // agent never selected anything, and the only answer available then.
    const { resolver } = await mgr.getEntityServices();
    const workspace = (await resolver.getCurrentWorkspace()) as WizardState['adobeWorkspace'];
    if (!workspace) {
        return {
            error: {
                error: 'An Adobe workspace is required for API Mesh. Select one first: select_org → select_project → select_workspace.',
            },
        };
    }
    return {
        org: (await resolver.getCurrentOrganization()) as WizardState['adobeOrg'],
        project: (await resolver.getCurrentProject()) as WizardState['adobeProject'],
        workspace,
    };
}

/**
 * Pre-flight GitHub + DA.live auth. Answers a needsAuth handoff, or the
 * signed-in GitHub user: the account the repository is created under when
 * the caller names no organization. The wizard fills the same field from its
 * auth status; without it storefront setup refuses with "GitHub owner not
 * configured" — which is what every agent creation of an EDS project did
 * until 2026-09-12, found live.
 *
 * `createsFromTemplate`: the run makes a repository, which a company-managed account can't (AI-87).
 */
async function edsAuthHandoff(
    ctx: HandlerContext,
    createsFromTemplate: boolean,
): Promise<{ handoff: Record<string, unknown> } | { user: GitHubUser | undefined }> {
    // Declared without an initializer on purpose: both arms below assign, so a
    // starting value would be a store nothing can read.
    let githubOk: boolean;
    let user: GitHubUser | undefined;
    try {
        const validation = await getGitHubServices(
            ctx.context.secrets,
        ).tokenService.validateToken();
        githubOk = validation.valid;
        user = validation.user;
    } catch {
        githubOk = false;
    }
    if (!githubOk) {
        return {
            handoff: {
                needsAuth: 'github',
                message:
                    'GitHub sign-in required to create the storefront repo. Check get_auth_status, then sign_in(provider:"github", confirm:true).',
            },
        };
    }
    if (createsFromTemplate && isCompanyManagedLogin(user?.login)) {
        return { handoff: { ...companyManagedHandoff(user?.login), created: false } };
    }
    let daLiveOk: boolean;
    try {
        daLiveOk = await getDaLiveAuthService(ctx.context).isAuthenticated();
    } catch {
        daLiveOk = false;
    }
    if (!daLiveOk) {
        return {
            handoff: {
                needsAuth: 'dalive',
                message:
                    'DA.live sign-in required for content setup. sign_in(provider:"dalive", confirm:true), paste the token in VS Code, then retry.',
            },
        };
    }
    return { user };
}

/**
 * What an exported project file adds to a creation: the inputs `create_project`
 * leaves at their defaults. Built by `create_project_from_file`; the creation
 * path is the same one either way.
 */
export type CreationSeed = Partial<
    Pick<
        ProjectConfigSource,
        | 'componentConfigs'
        | 'selectedAddons'
        | 'selectedBlockLibraries'
        | 'customBlockLibraries'
        | 'selectedAppBuilderComponents'
        | 'appBuilderComponentSources'
        | 'selectedConsoleApis'
        | 'datapack'
        | 'storeDiscoveryData'
    >
>;

/** A new project's name, as every creating tool takes it (AI-86). */
export const NEW_PROJECT_NAME = z
    .string()
    .describe(
        'Name for the new project, as the user says it: spaces and capitals are fine ("Bodea B2B Demo"). ' +
            'It becomes the title, and the folder name is made from it ("bodea-b2b-demo"). The answer has both.',
    );

/** What the two creation paths share: the ids, and the row when the package is an added demo (D2). */
interface CreateArgs {
    /** The folder name. */
    projectName: string;
    /** What the SC called it, as the wizard keeps it. */
    title: string;
    pkgId: string;
    stackId: string;
    demo?: AddedDemo;
    seed?: CreationSeed;
    /** A demo bundle the project is made from (EDS-72): setup makes the repository from its files. */
    importedFrom?: ImportedFrom;
    /** The store scope the caller chose, already checked by `parseStoreScope` (AI-11). */
    storeScope?: StoreScope;
    /** EDS: the repository and DA.live site already exist; use them as they are. */
    adoptExisting?: boolean;
    /** EDS: the repository exists; reset it to the template, as the wizard's Reset to Template. */
    resetExisting?: boolean;
    /** Added to a successful answer (what a file brought, what is still needed). */
    report?: Record<string, unknown>;
}

type AdobeContext = Exclude<Awaited<ReturnType<typeof requireAdobeWorkspace>>, { error: object }>;

/**
 * The Adobe context a creation records. One that deploys (a mesh the package + stack requires, or
 * the integrations a project file names) needs the workspace it deploys into. One on ACCS that
 * deploys nothing still records its organization, as the wizard's Sign-in step does for every
 * ACCS project (owner, 2026-11-04: `patch-canary-b2b` was made with none, and a Commerce write on
 * it later had no credential). Anything else needs no Adobe sign-in and gets none.
 */
async function adobeIfDeploying(
    ctx: HandlerContext,
    args: CreateArgs,
    pkg: DemoPackage,
): Promise<{ adobe?: Partial<AdobeContext> } | { error: object }> {
    const deploys =
        isMeshRequired(pkg, args.stackId) ||
        (args.seed?.selectedAppBuilderComponents?.length ?? 0) > 0;
    if (deploys) {
        const resolved = await requireAdobeWorkspace(ctx);
        return 'error' in resolved ? resolved : { adobe: resolved };
    }
    const backend = getStackById(args.stackId)?.backend;
    if (commerceBackendOf({ componentSelections: { backend } }) !== 'accs') return {};
    const org = await requireAdobeOrg(ctx);
    return 'error' in org ? org : { adobe: { org: org.org } };
}

/** A file's settings under the call's own: a value the call states wins. */
function mergedConfigs(
    seeded: ProjectConfigSource['componentConfigs'],
    stated: ProjectConfigSource['componentConfigs'],
): ProjectConfigSource['componentConfigs'] {
    const merged = { ...(seeded ?? {}) };
    for (const [id, config] of Object.entries(stated ?? {})) {
        merged[id] = { ...(merged[id] ?? {}), ...config };
    }
    return merged;
}

/** The creation inputs with a project file's selections laid in. No seed, no change. */
function withSeed(state: ProjectConfigSource, seed: CreationSeed | undefined): ProjectConfigSource {
    if (!seed) return state;
    return {
        ...state,
        componentConfigs: mergedConfigs(seed.componentConfigs, state.componentConfigs),
        selectedAppBuilderComponents: [
            ...new Set([
                ...(seed.selectedAppBuilderComponents ?? []),
                ...(state.selectedAppBuilderComponents ?? []),
            ]),
        ],
        appBuilderComponentSources: seed.appBuilderComponentSources,
        selectedConsoleApis: seed.selectedConsoleApis,
        selectedAddons: seed.selectedAddons ?? state.selectedAddons,
        selectedBlockLibraries: seed.selectedBlockLibraries ?? state.selectedBlockLibraries,
        customBlockLibraries: seed.customBlockLibraries ?? state.customBlockLibraries,
        datapack: seed.datapack,
        storeDiscoveryData: seed.storeDiscoveryData ?? state.storeDiscoveryData,
    };
}

/** What only an Edge Delivery creation adds: its storefront, and the endpoint its backend records. */
interface StorefrontPart {
    accsEndpoint?: string;
    edsConfig: ProjectConfigSource['edsConfig'];
    /** The backend's store list, which config.json's analytics names the store from (EDS-123). */
    storeList?: ProjectConfigSource['storeDiscoveryData'];
}

/**
 * The creation config, assembled once for both stacks through the wizard's own
 * `buildProjectConfig`. Built here, not by hand in each path: two hand copies drifted
 * once already (EDS-51 was a field one of them dropped), PL-104 fix 14.
 *
 * @param args - the creation's ids, row, seed and scope
 * @param adobe - the Adobe context it records, when it needs one
 * @param packages - the demo packages, for the config's package-derived fields
 * @param storefront - Edge Delivery only: the storefront setup made
 * @returns the config the creation run is handed
 */
async function creationConfig(
    args: CreateArgs,
    adobe: Partial<AdobeContext> | undefined,
    packages: DemoPackage[],
    storefront?: StorefrontPart,
): Promise<ProjectCreationConfig> {
    const state: ProjectConfigSource = {
        projectName: args.projectName,
        projectTitle: args.title,
        selectedPackage: args.pkgId,
        selectedStack: args.stackId,
        // Mesh ids ride selectedAppBuilderComponents (D3) — buildProjectConfig
        // derives the wire's dependencies list from them.
        selectedAppBuilderComponents: await getAutoSelectedOptionalDependencies(
            args.pkgId,
            args.stackId,
            packages,
        ),
        demo: args.demo,
        ...importedFromOf(args.importedFrom),
        adobeOrg: adobe?.org,
        adobeProject: adobe?.project,
        adobeWorkspace: adobe?.workspace,
        componentConfigs: backendEndpointConfig(args.stackId, storefront?.accsEndpoint, args.storeScope),
        selectedAddons: [],
        selectedBlockLibraries: [],
        customBlockLibraries: [],
        ...(storefront ? { edsConfig: storefront.edsConfig, storeDiscoveryData: storefront.storeList } : {}),
    };
    return buildProjectConfig(withSeed(state, args.seed), null, packages);
}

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

/** The part of a seed storefront setup reads, in the payload's own field names. */
function seededSetup(args: CreateArgs & { accsEndpoint?: string }): Record<string, unknown> {
    const { seed } = args;
    if (!seed) return {};
    return {
        componentConfigs: mergedConfigs(
            seed.componentConfigs,
            backendEndpointConfig(args.stackId, args.accsEndpoint, args.storeScope),
        ),
        selectedAddons: seed.selectedAddons,
        selectedBlockLibraries: seed.selectedBlockLibraries,
        customBlockLibraries: seed.customBlockLibraries,
    };
}

/** A demo bundle's part of the setup config (EDS-72): setup makes the repository from its files. */
function bundleSourceOf(importedFrom: ImportedFrom | undefined): { bundleSource?: { bundlePath: string } } {
    return importedFrom ? { bundleSource: { bundlePath: importedFrom.bundlePath } } : {};
}

/** The import, for creation to record (EDS-72); nothing for any other project. */
function importedFromOf(importedFrom: ImportedFrom | undefined): { importedFrom?: ImportedFrom } {
    return importedFrom ? { importedFrom } : {};
}

/** What setup made from a bundle, for creation to record (EDS-72); nothing for any other project. */
function bundleImportOf(made: BundleImportResult | undefined): { bundleImport?: BundleImportResult } {
    return made ? { bundleImport: made } : {};
}

/** A creation someone stopped says so: it did not fail, and an agent must not retry it. */
function stoppedOf(error: unknown): { stopped?: true } {
    return (error as { code?: unknown } | undefined)?.code === ErrorCode.CANCELLED ? { stopped: true } : {};
}

/**
 * The answer when the run was stopped during storefront setup (F275): setup finished its
 * running step, started no other, and removed what it made; `left` names what it could not.
 */
function stoppedDuringSetup(setupRes: HandlerResponse, events: CapturedEvent[]) {
    const { left } = (setupRes.data ?? {}) as { left?: string[] };
    return asText({
        created: false,
        stopped: true,
        stage: 'storefront-setup',
        message: setupRes.error ?? 'Storefront setup stopped.',
        left: left ?? [],
        phases: toPhaseTimeline(events),
    });
}

/** EDS creation path: provision the storefront (captured), then create the project. */

/**
 * The wizard's repository choice, for an agent: a new repository; one used as it is
 * (adoptExisting, with the site's content kept); or one reset to the template
 * (resetExisting, with the site's content copied fresh, as the wizard's Reset to Template).
 */
function repoChoice(
    args: { repoName?: string; daLiveSite?: string; adoptExisting?: boolean; resetExisting?: boolean },
    githubOwner: string,
): Pick<StorefrontSetupStartPayload['edsConfig'], 'repoMode' | 'existingRepo' | 'selectedSite' | 'resetToTemplate'> {
    if (args.resetExisting) {
        return { repoMode: 'existing', existingRepo: `${githubOwner}/${args.repoName}`, resetToTemplate: true };
    }
    if (args.adoptExisting) {
        return {
            repoMode: 'existing',
            existingRepo: `${githubOwner}/${args.repoName}`,
            selectedSite: { id: args.daLiveSite ?? '', name: args.daLiveSite ?? '' },
        };
    }
    return { repoMode: 'new' };
}

/** An Edge Delivery creation's arguments. */
type EdsCreateArgs = CreateArgs & {
    repoName?: string;
    githubOwner?: string;
    daLiveOrg?: string;
    daLiveSite?: string;
    accsEndpoint?: string;
    /** The run's stop (F275), held by `runProjectCreation` for setup and creation both. */
    stopSignal?: AbortSignal;
};

/** What the storefront setup and the creation after it share. */
interface EdsRun {
    args: EdsCreateArgs;
    adobe: Partial<AdobeContext> | undefined;
    authUser: { login?: string } | undefined;
    packages: DemoPackage[];
    storefront: Storefront;
    edsConfigInput: StorefrontSetupStartPayload['edsConfig'];
    capturing: HandlerContext;
    events: CapturedEvent[];
}

async function createEds(
    ctx: HandlerContext,
    args: EdsCreateArgs,
    pkg: DemoPackage,
    storefront: Storefront,
    packages: DemoPackage[],
) {
    // The endpoint is resolved by now: an added demo's own has been read (resolveAndCreate).
    const missing = missingStackInputs(args.stackId, args, false);
    if (missing.length > 0 || !hasEdsInputs(args)) return notCreated(missingInputsRefusal(missing));

    // Adobe is required only when this package + stack actually deploys a mesh —
    // the same question `createHeadless` asks. Unconditionally, this refused EVERY
    // EDS creation an agent attempted: all EDS packages except BuildRight declare
    // `requiresMesh: false`, and the refusal named API Mesh for projects that
    // declare they need none, which sends the reader hunting a mesh that is not
    // there. GitHub + DA.live are required for EDS regardless, below.
    const resolved = await adobeIfDeploying(ctx, args, pkg);
    if ('error' in resolved) return notCreated(resolved.error);
    const { adobe } = resolved;
    // A new repository from a shipped, public template. An existing one, a colleague's demo (which
    // the company may hold itself) and an imported bundle are GitHub's to allow or refuse.
    const createsFromTemplate = !args.adoptExisting && !args.resetExisting && !args.demo && !args.importedFrom;
    const auth = await edsAuthHandoff(ctx, createsFromTemplate);
    if ('handoff' in auth) return asText(auth.handoff);
    const githubOwner = args.githubOwner ?? auth.user?.login;
    if (!githubOwner) {
        return notCreated({
            error: 'GitHub did not name the signed-in account; pass githubOwner (your login or an organization you belong to).',
        });
    }

    const events: CapturedEvent[] = [];
    const capturing = withCapturedProgress(ctx, events);

    const edsConfigInput: StorefrontSetupStartPayload['edsConfig'] = {
        repoName: args.repoName,
        // The wizard's "use existing" choice for both: the repository is used as it
        // is (no reset to the template) and the site's content is not copied over
        // again, because a selected site with no reset keeps its content.
        ...repoChoice(args, githubOwner),
        githubOwner,
        // As the wizard sends it: the log names the account, and setup tells a personal namespace from
        // an organization by it, and gives it access when DA.live names no one.
        githubAuth: { isAuthenticated: true, user: auth.user },
        daLiveOrg: args.daLiveOrg,
        daLiveSite: args.daLiveSite,
        templateOwner: storefront.templateOwner,
        templateRepo: storefront.templateRepo,
        contentSource: storefront.contentSource,
        // A demo bundle: the repository is made from its files, as the wizard's import does (EDS-72).
        ...bundleSourceOf(args.importedFrom),
    };

    // Setup and creation are ONE run the agent waits on, so a pause during setup answers the
    // call as a failed step's pause does (F307). Until 2026-12-07 setup ran before that wait, so
    // the AEM Code Sync app wait answered nothing and the agent's call timed out (AI-94).
    const run: EdsRun = { args, adobe, authUser: auth.user, packages, storefront, edsConfigInput, capturing, events };
    const ended = setupThenCreate(run).catch((err: unknown) =>
        asText({ created: false, error: err instanceof Error ? err.message : String(err) }, knownCause(err)),
    );
    return untilAgentHearsBack(capturing, args.projectName, ended);
}

/** Provision the storefront (captured), then create the project: the run an agent waits on. */
async function setupThenCreate(run: EdsRun): Promise<ReturnType<typeof asText>> {
    const { args, adobe, packages, storefront, edsConfigInput, capturing, events } = run;
    // Phase 1: storefront setup (repo + DA.live content + Helix), reusing the
    // wizard's orchestration; progress is captured into `events`. Run under the
    // stored session org context so any `aio` work (mesh) targets the selected
    // org/workspace via env (no global mutation).
    const setupDeps = await getAutoSelectedOptionalDependencies(args.pkgId, args.stackId, packages);
    const setupRes = await runWithAdobeTarget(() =>
        dispatchHandler(edsHandlers, capturing, 'storefront-setup-start', {
            projectName: args.projectName,
            selectedPackage: args.pkgId,
            // Rehydration of package-derived config (brandAssets, codePatches,
            // …) requires BOTH the package and the stack id.
            selectedStack: args.stackId,
            dependencies: [
                ...new Set([
                    ...setupDeps,
                    ...(args.seed?.selectedAppBuilderComponents ?? []).filter(isMeshComponentId),
                ]),
            ],
            // A project file's settings and libraries, which the wizard sends
            // here too; absent for a plain create_project.
            ...seededSetup(args),
            // The row rides too: the phases read it for the repo branch and the
            // pages, exactly as the wizard sends it.
            demo: args.demo,
            edsConfig: edsConfigInput,
            // Stopped, setup removes what it made; nobody here can answer a sign-in.
            nobodyToAsk: true,
        }),
    );
    if (setupRes.code === ErrorCode.CANCELLED) return stoppedDuringSetup(setupRes, events);
    if (!setupRes.success) {
        const error = setupRes.error ?? plain('Storefront setup did not complete.');
        const accountRefused = setupRes.code === ErrorCode.GITHUB_ACCOUNT_MANAGED;
        return asText(
            {
                created: false,
                ...(accountRefused ? companyManagedHandoff(run.authUser?.login) : {}),
                stage: 'storefront-setup',
                error,
                ...(setupRes.agentDetail ? { agentDetail: setupRes.agentDetail } : {}),
                phases: toPhaseTimeline(events),
                rerunSafe: true,
                hint:
                    // Not an expired sign-in: signing in again would bring the same account back.
                    (accountRefused
                        ? 'Switch the GitHub account as `next` says, then call create_project again. '
                        : 'Fix the cause (e.g. re-auth via sign_in) and call create_project again. ') +
                    'If this run already ' +
                    'created the repository, add adoptExisting:true so the retry uses it rather than failing on its name.',
            },
            error,
        );
    }
    // The completion payload names the repository `githubRepo` (typed on
    // StorefrontSetupCompletePayload); `repoUrl` was an invented key, read as
    // undefined for every agent creation until 2026-09-12, so the project was
    // saved without its repository and reset refused it.
    const complete: Partial<StorefrontSetupCompletePayload> = lastCompleteData(events) ?? {};
    const repoUrl = complete.githubRepo;
    // What the setup said about the storefront, in the words the wizard's card shows
    // (what the content copy could not do, among others). The agent never heard them
    // before; the card was the only reader.
    const caveats = complete.warnings;
    // Recorded on the project, as the wizard does, and answered here.
    const brokenLinks = complete.brokenLinks;

    // Phase 2: create the project, with preflight results threaded in.
    const storeList = await storeListForCreation(capturing, {
        stackId: args.stackId,
        accsEndpoint: args.accsEndpoint,
        orgId: adobe?.org?.id,
        seeded: args.seed?.storeDiscoveryData,
    });
    const config = await creationConfig(args, adobe, packages, {
        accsEndpoint: args.accsEndpoint,
        storeList,
        edsConfig: {
            ...edsConfigInput,
            // Every field the storefront contributes, from the wizard's one list. A
            // hand-copied subset left out codePatches/codePatchSource, so an agent's
            // project recorded no tested-version source and was updated like a plain
            // fork, against Adobe's latest commit (EDS-51).
            ...pickStorefrontDerived(storefront),
            accsHost: args.accsEndpoint,
            repoUrl,
            preflightComplete: true,
            ...(brokenLinks?.length ? { brokenLinks } : {}),
            // Recorded on THIS project by creation, as the wizard does (EDS-37).
            installedBlockLibraries: complete.installedBlockLibraries,
            // Stamped on THIS project by creation, as the wizard does ("Needs reset").
            storefrontBuildComplete: complete.storefrontBuildComplete,
            // The Draft Examples tile's count, recorded as the wizard does (EDS-71 step 4c).
            blocksNeedingExamples: complete.blocksNeedingExamples,
            // An imported project's commit, recorded for Reset as the wizard does (EDS-72).
            ...bundleImportOf(complete.bundleImport),
        },
    });
    const ended = (async () => {
        try {
            // The boundary between setup and creation: a stop that arrived after setup ended
            // ends the run here, as a stopped creation (F275).
            stepBoundary(args.stopSignal)();
            await runWithAdobeTarget(() => runCreation(capturing, config));
        } catch (err) {
            // Undo what the failed creation built, as the wizard does (owner, 2026-10-16).
            // The storefront it provisioned first stays, as it does in the wizard.
            await cleanupFailedCreation(capturing, config);
            if (isOrgMismatchError(err)) return orgMismatchResult(leanOrg(adobe?.org));
            const stop = stoppedOf(err);
            const next = stop.stopped
                ? { hint: 'Someone stopped it. The storefront this run made was kept. Ask the user before creating the project again.' }
                : {
                      rerunSafe: true,
                      hint:
                          'The storefront was provisioned but project finalization failed. Call create_project again ' +
                          'with adoptExisting:true, which uses the repository and site this run made.',
                  };
            return asText(
                {
                    created: false,
                    ...stop,
                    stage: 'project-creation',
                    error: err instanceof Error ? err.message : String(err),
                    phases: toPhaseTimeline(events),
                    ...next,
                },
                knownCause(err),
            );
        }

        return asText({
            created: true,
            name: args.projectName,
            title: args.title,
            path: path.join(projectsDir(), args.projectName),
            repoUrl,
            ...(caveats?.length ? { caveats } : {}),
            phases: toPhaseTimeline(events),
            hint: 'Operate on it by name (list_blocks, sync_storefront, …).',
            ...args.report,
        });
    })();
    return ended;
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

/**
 * Signed in with no organization chosen this session: the one case the creation refuses for the
 * organization itself (`requireAdobeOrg`). Signed out, it asks for the sign-in first, which
 * select_org would ask for too.
 */
async function orgToChoose(ctx: HandlerContext): Promise<boolean> {
    if (getAdobeTarget()?.orgId) return false;
    return (await ctx.authManager?.isAuthenticated()) === true;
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
