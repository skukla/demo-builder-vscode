/**
 * The Edge Delivery path of an agent's project creation (AI-95: split out of
 * `createProjectTool.ts`).
 *
 * Runs the wizard's storefront-setup orchestration (`storefront-setup-start`: the GitHub
 * repository from the template, DA.live content, Helix config) through a CAPTURING context,
 * so the one tool call answers the whole per-phase timeline, then creates the project with
 * what setup made. Failures answer a structured, re-runnable result: setup skips what it
 * already made on a retry.
 */

import * as path from 'path';
import { runWithAdobeTarget } from './adobeTargetStore';
import { isOrgMismatchError, orgMismatchResult } from './adobeTools';
import { untilAgentHearsBack } from './continueProjectCreationTool';
import { adobeIfDeploying, leanOrg } from './createProjectAdobe';
import {
    backendEndpointConfig,
    creationConfig,
    mergedConfigs,
    projectsDir,
    stoppedOf,
    type AdobeContext,
    type CreateArgs,
} from './createProjectConfig';
import { hasEdsInputs, missingInputsRefusal, missingStackInputs } from './createProjectInputs';
import { storeListForCreation } from './creationStoreList';
import { asText, notCreated } from './mcpToolResult';
import {
    lastCompleteData,
    toPhaseTimeline,
    withCapturedProgress,
    type CapturedEvent,
} from './progressCapture';
import { isMeshComponentId } from '@/core/constants';
import { dispatchHandler } from '@/core/handlers/dispatchHandler';
import { knownCause } from '@/core/utils/failureSentence';
import { plain } from '@/core/utils/plainText';
import { getAutoSelectedOptionalDependencies } from '@/features/components/services/demoPackageLoader';
import { edsHandlers } from '@/features/eds/handlers/edsHandlers';
import { getDaLiveAuthService, getGitHubServices } from '@/features/eds/handlers/edsHelpers';
import {
    companyManagedHandoff,
    isCompanyManagedLogin,
} from '@/features/eds/services/github/companyManagedAccount';
import { cleanupFailedCreation } from '@/features/project-creation/handlers/creationFailureCleanup';
import { runCreation } from '@/features/project-creation/handlers/creationRun';
import { stepBoundary } from '@/features/project-creation/handlers/creationStop';
import { pickStorefrontDerived } from '@/features/project-creation/ui/steps/edsConfigFromStorefront';
import type { DemoPackage, Storefront } from '@/types/demoPackages';
import { ErrorCode } from '@/types/errorCodes';
import type { HandlerContext, HandlerResponse } from '@/types/handlers';
import type { BundleImportResult, ImportedFrom } from '@/types/projectFile';
import type { GitHubUser, StorefrontSetupCompletePayload } from '@/types/webviewPayloads';
import type { StorefrontSetupStartPayload } from '@/types/webviewRequests';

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
function bundleSourceOf(importedFrom: ImportedFrom | undefined): {
    bundleSource?: { bundlePath: string };
} {
    return importedFrom ? { bundleSource: { bundlePath: importedFrom.bundlePath } } : {};
}

/** What setup made from a bundle, for creation to record (EDS-72); nothing for any other project. */
function bundleImportOf(made: BundleImportResult | undefined): {
    bundleImport?: BundleImportResult;
} {
    return made ? { bundleImport: made } : {};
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
    args: {
        repoName?: string;
        daLiveSite?: string;
        adoptExisting?: boolean;
        resetExisting?: boolean;
    },
    githubOwner: string,
): Pick<
    StorefrontSetupStartPayload['edsConfig'],
    'repoMode' | 'existingRepo' | 'selectedSite' | 'resetToTemplate'
> {
    if (args.resetExisting) {
        return {
            repoMode: 'existing',
            existingRepo: `${githubOwner}/${args.repoName}`,
            resetToTemplate: true,
        };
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

export async function createEds(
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
    const createsFromTemplate =
        !args.adoptExisting && !args.resetExisting && !args.demo && !args.importedFrom;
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
    const run: EdsRun = {
        args,
        adobe,
        authUser: auth.user,
        packages,
        storefront,
        edsConfigInput,
        capturing,
        events,
    };
    const ended = setupThenCreate(run).catch((err: unknown) =>
        asText(
            { created: false, error: err instanceof Error ? err.message : String(err) },
            knownCause(err),
        ),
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
            // Saved as the project's Finish Setup steps, as the wizard does (PL-101). This door
            // dropped `codeNotServed` until 2026-12-11: no agent's project got Republish the Code.
            codeNotServed: complete.codeNotServed,
            ...(complete.siteConfigNotWritten
                ? { siteConfigNotWritten: complete.siteConfigNotWritten }
                : {}),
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
                ? {
                      hint: 'Someone stopped it. The storefront this run made was kept. Ask the user before creating the project again.',
                  }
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
