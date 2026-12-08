/**
 * Default deps factory for the deploy-contract runner (Step 08).
 *
 * The runner ({@link appBuilderComponentRunner}) is pure orchestration with every boundary
 * injected; this wires the REAL implementations (deploy tails, API subscriber, storefront
 * republish). The cross-feature seam: it imports mesh and eds so the runner need not.
 */

import * as fsPromises from 'fs/promises';
import * as vscode from 'vscode';
import { readComponentRelease } from '@/core/releases/componentRelease';
import type { CommandExecutor } from '@/core/shell/commandExecutor';
import { DEFAULT_SHELL } from '@/core/shell/defaultShell';
import type { CachedOrgRef } from '@/core/shell/orgContextEnv';
import { resolveDesiredApis } from '@/core/state/componentApiPicks';
import { PlainError, plain } from '@/core/utils/plainText';
import { formatDuration } from '@/core/utils/timeFormatting';
import { TIMEOUTS } from '@/core/utils/timeoutConfig';
import { askDuringOperation } from '@/core/vscode/operationPrompt';
import { showPlainWarning } from '@/core/vscode/plainNotice';
import { deriveAllowedDomain } from '@/features/app-builder/services/allowedDomain';
import {
    subscribeRequiredApis,
    type ApiSubscriberClient,
} from '@/features/app-builder/services/apiSubscriber';
import { createApiSubscriberClient } from '@/features/app-builder/services/apiSubscriberClientAdapter';
import type { AppBuilderComponentRunnerDeps } from '@/features/app-builder/services/appBuilderComponentRunner';
import type { AppManagementAuth } from '@/features/app-builder/services/appManagementClient';
import { installAppManagementApp } from '@/features/app-builder/services/appManagementInstaller';
import { uninstallAppManagementApp } from '@/features/app-builder/services/appManagementUninstaller';
import { readAppManifestVersion } from '@/features/app-builder/services/appManifestVersion';
import { forgetAppBuilderComponentSecrets, resolveSecretDeployEnv } from '@/features/app-builder/services/componentSettingSecrets';
import {
    deployWorkspaceId,
    ensureComponentWorkspace,
} from '@/features/app-builder/services/componentWorkspace';
import { buildWorkspaceReleaseDeps } from '@/features/app-builder/services/componentWorkspaceRelease';
import { githubRepoTextReader, customIntegrationNodeResolver } from '@/features/app-builder/services/customIntegrationNode';
import { deployAppComponentIsolated } from '@/features/app-builder/services/deployAppIsolated';
import { displayNameInProject } from '@/features/app-builder/services/deployInputs';
import { subscriberTarget } from '@/features/app-builder/services/ensureMeshApiSubscribed';
import { checkComponentSource, updateComponentSource } from '@/features/app-builder/services/integrationReleaseSource';
import {
    readCloneCommit,
    type GitRunner,
} from '@/features/app-builder/services/integrationSourceUpdate';
import { deleteUndeclaredActions } from '@/features/app-builder/services/runtimeUndeclaredActions';
import { buildS2SDeployEnv } from '@/features/app-builder/services/s2sDeployEnv';
import type { AuthenticationService } from '@/features/authentication/services/authenticationService';
import { getAvailableAppBuilderComponents } from '@/features/components/services/appBuilderComponentCatalogLoader';
import type { ComponentManager } from '@/features/components/services/componentManager';
import { ensureNode, prerequisitesOf, type AdobeCliPrerequisites } from '@/features/components/services/nodeEnsure';
import { ensureDaLiveAuth, getGitHubServices } from '@/features/eds/handlers/edsHelpers';
import { deployMeshComponent } from '@/features/mesh/services/meshDeployment';
import { readMeshEnvVarsFromFile } from '@/features/mesh/services/meshEnvVars';
import { calculateMeshSourceHash } from '@/features/mesh/services/meshSourceHash';
import { regenerateComponentEnvFile } from '@/features/project-creation/helpers/envFileRegeneration';
import { erpRunnerDeps } from '@/features/project-creation/services/erpRunnerDeps';
import { refreshStorefront } from '@/features/project-creation/services/meshAddressRepublish';
import { buildWorkspaceRegistryDeps } from '@/features/project-creation/services/workspaceRegistryDeps';
import type { AppBuilderComponentCatalogEntry } from '@/types/appBuilderComponents';
import type { Project } from '@/types/base';
import type { ComponentRegistry } from '@/types/components';
import type { HandlerContext } from '@/types/handlers';
import type { Logger } from '@/types/logger';
import type { OperationPosition } from '@/types/webviewPayloads';

/** Collaborators the factory needs from the host (extension) context. */
export interface RunnerDepsContext {
    componentManager: ComponentManager;
    commandManager: CommandExecutor;
    /** ADR-015: the auth service, so the factory never reaches for it. */
    authManager: AuthenticationService;
    /** Where the Adobe CLI's install commands come from (`nodeEnsure`). */
    prerequisites: AdobeCliPrerequisites;
    logger: Logger;
    saveProject: (project: Project) => Promise<void>;
    getCachedOrganization: () => CachedOrgRef | undefined;
    /** See `AppBuilderComponentRunnerDeps.refreshAiBundle`. */
    refreshAiBundle: (project: Project) => Promise<void>;
    subscriberClient: ApiSubscriberClient;
    catalog: AppBuilderComponentCatalogEntry[];
    secrets: vscode.SecretStorage;
    /** The DA.live sign-in ask before a republish's CDN publish (`RepublishParams.ensureDaLiveSession`). */
    ensureDaLiveSession: () => Promise<{ authenticated: boolean; error?: string }>;
    /**
     * Load the component registry — the source of a mesh's `requiredEnvVars`.
     *
     * A thunk rather than a loaded registry so the remove path, which needs no
     * env file, never pays for the load.
     */
    loadRegistry: () => Promise<ComponentRegistry>;
}

/**
 * The UI-default toolchain-refresh consent: one notification, two buttons.
 * Callers with NO interactive surface (the MCP handlers when `context.panel`
 * is absent) pass their own flag-based consent instead — a handler must never
 * park an agent on a dialog.
 */
async function promptForToolchainRefresh(): Promise<boolean> {
    const choice = await askDuringOperation(
        { title: plain('Update the Adobe CLI'), message: plain('The Adobe CLI is out of date. Update it and try again?') },
        'Update & Retry',
        'Not Now',
    );
    return choice === 'Update & Retry';
}

/**
 * IMS auth for an app's own App Management API: the signed-in token + the IMS
 * org CODE (`…@AdobeOrg` — the `x-gw-ims-org-id` header wants the code, not
 * the numeric Console id the manifest stores). The cached org answers when it
 * matches the project; otherwise the org list resolves the code by id.
 *
 * Exported for the install-status/install handlers (AB-5), which drive the
 * same per-app API outside a deploy.
 */
export async function resolveAppManagementAuth(
    project: Project,
    authManager: AuthenticationService,
): Promise<AppManagementAuth | undefined> {
    const inspection = await authManager.getTokenManager().inspectToken();
    if (!inspection.valid || !inspection.token) {
        return undefined;
    }
    const orgId = project.adobe?.organization;
    if (!orgId) {
        return undefined;
    }
    const cached = authManager.getCacheManager().getCachedOrganization();
    const code =
        cached?.id === orgId
            ? cached.code
            : (await authManager.getOrganizations()).find((org) => org.id === orgId)?.code;
    return code ? { accessToken: inspection.token, imsOrgId: code } : undefined;
}

/** A component's persisted per-action URL map — where its install API lives. */
function deployedUrlsOf(project: Project, componentId: string): Record<string, string> | undefined {
    return project.appBuilderComponents?.[componentId]?.deployedUrls;
}

export function buildDefaultRunnerDeps(
    ctx: RunnerDepsContext,
    onProgress?: (message: string, subMessage?: string, position?: OperationPosition) => void,
    confirmToolchainRefresh?: () => Promise<boolean>,
): AppBuilderComponentRunnerDeps {
    const entities = () => ctx.authManager.getEntityServices();
    // Git in an integration's clone: update, its check, and the commit a deploy ships.
    const gitIn: GitRunner = (command, cwd) =>
        ctx.commandManager.execute(command, {
            cwd,
            enhancePath: true,
            shell: DEFAULT_SHELL,
            timeout: TIMEOUTS.LONG,
        });
    const readRelease = (repo: string) => readComponentRelease(repo, ctx.logger);
    // The signed-in identity every per-app API call carries (five callers below).
    const authFor = (project: Project) => () => resolveAppManagementAuth(project, ctx.authManager);
    return {
        confirmToolchainRefresh: confirmToolchainRefresh ?? promptForToolchainRefresh,
        // Where the deploy tails' steps go. Callers with a progress notification
        // pass their reporter; headless/MCP callers pass nothing.
        onProgress,
        componentManager: ctx.componentManager,
        commandManager: ctx.commandManager,
        logger: ctx.logger,
        saveProject: ctx.saveProject,
        componentFolderExists: (componentPath) =>
            fsPromises.access(componentPath).then(() => true, () => false),
        refreshAiBundle: ctx.refreshAiBundle,
        getCachedOrganization: ctx.getCachedOrganization,
        catalog: ctx.catalog,
        secrets: ctx.secrets,
        deployMesh: deployMeshComponent,
        // The staleness baseline the headless path gets from updateMeshState. Both helpers
        // swallow their own I/O errors (missing .env → {}, unreadable source → null), so a
        // capture failure degrades staleness detection rather than failing a deployed deploy.
        captureMeshBaseline: async (componentPath) => ({
            envVars: await readMeshEnvVarsFromFile(componentPath),
            sourceHash: await calculateMeshSourceHash(componentPath),
        }),
        // The same registry-driven .env path project creation and EDS Reset use —
        // not a dashboard-local variant. Loading the registry lazily keeps it off
        // the remove path, which needs no env file.
        writeComponentEnv: async (project, componentId, componentPath) => {
            const registry = await ctx.loadRegistry();
            await regenerateComponentEnvFile(
                project,
                registry,
                ctx.logger,
                componentId,
                componentPath,
                ctx.secrets,
            );
        },
        // The ONE isolating deploy seam (ADR-011 D3 Step 03) — every deploy routes
        // through it, so no un-isolated deploy survives.
        deployApp: deployAppComponentIsolated,
        // The add door's Node and the Adobe CLI under it; a custom integration's Node from its package.json.
        ensureNodeVersion: (version) =>
            ensureNode(ctx.commandManager, ctx.prerequisites, { major: version, adobeCli: true }, ctx.logger),
        resolveCustomIntegrationNode: (source) => customIntegrationNodeResolver(githubRepoTextReader(
            getGitHubServices(ctx.secrets).fileOperations), ctx.commandManager, ctx.logger)(source),
        // Post-deploy install for app-management lifecycle apps (automatic with
        // hands-back — owner decision 2026-08-27). The runner records the
        // outcome; a failure never fails the deploy.
        installAppManagement: (project, componentId, installProgress, options) =>
            installAppManagementApp(project, componentId, deployedUrlsOf(project, componentId), {
                getAuth: authFor(project),
                logger: ctx.logger,
                onProgress: installProgress,
                appVersion: options?.appVersion,
                since: options?.since,
            }),
        ...erpRunnerDeps(ctx, authFor, onProgress),
        readAppVersion: readAppManifestVersion,
        // Update: move the clone to the newer code, then the same dependency install the
        // add path runs (ComponentManager, with the entry's Node version).
        // The commit every successful deploy records as shipped (AB-71).
        readCloneCommit: (componentPath) => readCloneCommit(componentPath, gitIn),
        fetchComponentSource: (componentPath, branch, repoUrl) =>
            updateComponentSource(componentPath, branch, gitIn, readRelease, repoUrl),
        checkComponentSource: (componentPath, branch, repoUrl) =>
            checkComponentSource(componentPath, branch, gitIn, readRelease, repoUrl),
        installComponentDependencies: (componentPath, definition, nodeVersion) =>
            ctx.componentManager.installNpmDependencies(componentPath, definition, nodeVersion),
        // The app's own uninstall API ahead of a remove (the ERP undo and wipe: erpRunnerDeps):
        uninstallAppManagement: (project, componentId, uninstallProgress) =>
            uninstallAppManagementApp(project, componentId, deployedUrlsOf(project, componentId), {
                getAuth: authFor(project),
                logger: ctx.logger,
                onProgress: uninstallProgress,
            }),
        resolveSecretEnv: (project, entry) =>
            resolveSecretDeployEnv(ctx.secrets, project.path, entry),
        forgetSecrets: (project, entry) => forgetAppBuilderComponentSecrets([entry], project.path, ctx.secrets),
        // The AIO_COMMERCE_AUTH_IMS_* deploy env for app-management entries:
        // the workspace S2S credential's full identity (ensured + read via the
        // Console SDK), mapped by s2sDeployEnv. The secret rides the
        // per-invocation env only.
        resolveAppManagementEnv: async (project, componentId) => {
            const adobe = project.adobe;
            // The workspace the app is deployed into: its credential is the one the
            // app's actions must authenticate with.
            const workspaceId = deployWorkspaceId(project, componentId);
            if (!adobe?.organization || !adobe.projectId || !workspaceId) {
                throw new PlainError(
                    plain('The project has no Adobe org/project/workspace context to resolve credentials from.'),
                );
            }
            const credentials = await (await entities()).credentials.getS2SDeployCredentials(
                adobe.organization,
                adobe.projectId,
                workspaceId,
            );
            return buildS2SDeployEnv(credentials);
        },
        createComponentWorkspace: (project, entry, onMaking) =>
            ensureComponentWorkspace(project, entry, {
                onMaking,
                maker: {
                    createWorkspace: async (title, description, target) =>
                        (await entities()).workspaceOps.createWorkspace(title, description, target),
                },
                saveProject: ctx.saveProject,
                // The name the SC gave it (a rename, else the one typed at add),
                // never the catalog's generic word for it.
                nameOf: (named) => displayNameInProject(project, named),
                catalog: ctx.catalog,
            }),
        deleteUndeclaredActions: (componentPaths) => deleteUndeclaredActions(ctx, componentPaths),
        ...buildWorkspaceReleaseDeps(
            ctx,
            (message) => void showPlainWarning(message),
        ),
        // The workspace deps: delete on removal, and the registry read and unpublish.
        ...buildWorkspaceRegistryDeps(ctx.authManager),
        // The runner's dep contract is void — swallow the returned API list.
        subscribeRequiredApis: async (appBuilderComponents, project, onStep, scope) => {
            const started = Date.now();
            // The component this subscribe is FOR, named by the caller. It used to be
            // guessed from the list's length, and a project with a mesh always passed
            // two or more, so every add subscribed to the project's workspace.
            const forComponent = scope?.forComponent;
            const apis = await subscribeRequiredApis(
                appBuilderComponents,
                // One component's subscribe targets THAT component's workspace; the
                // project-wide reconcile still belongs to the project's own.
                subscriberTarget(project, forComponent),
                ctx.subscriberClient,
                deriveAllowedDomain(project),
                // Runtime-added APIs (add_console_apis) must ride every reconcile. Narrowed
                // to THIS component when one is being subscribed: it may hold a workspace of
                // its own, and the project's union would entitle that credential to APIs
                // belonging to integrations living elsewhere.
                resolveDesiredApis(project, forComponent),
                undefined,
                [],
                {
                    onStep,
                    log: (message) => ctx.logger.debug(message),
                    skipCoverageCheck: scope?.adding,
                    // Kept on the project so the NEXT workspace can subscribe even on
                    // the days Adobe's catalog lists no profiles for Commerce at all
                    // (2026-09-21, 2026-09-22). Written only when it changed.
                    onProfileResolved: async (profile) => {
                        const held = project.adobe?.commerceProfile;
                        if (held?.id === profile.id && held.tenant === profile.tenant) return;
                        project.adobe = { ...(project.adobe ?? {}), commerceProfile: profile };
                        await ctx.saveProject(project);
                    },
                },
            );
            // Which APIs, and how long: the step that stalled Bodea's redeploys
            // left no trace of either (2026-09-18).
            ctx.logger.debug(
                `[APIs] ${apis.length} API(s) in place in ${formatDuration(Date.now() - started)}: ` +
                    apis.map((api) => api.code).join(', '),
            );
        },
        republishStorefront: ({ project }) => refreshStorefront(project, ctx),
    };
}

/** Resolve the project's stack-filtered catalog (axis-filtered by selection). */
function resolveCatalog(project: Project): AppBuilderComponentCatalogEntry[] {
    return getAvailableAppBuilderComponents(
        project.componentSelections?.backend ?? '',
        project.componentSelections?.frontend ?? '',
    );
}

/**
 * Assemble the {@link RunnerDepsContext} for a host (extension) invocation. Wires
 * the extension collaborators the runner needs: the component manager, command
 * executor, logger, project persistence, the cached-org read, the Track A
 * subscriber adapter, the stack-filtered catalog, and the extension secrets.
 *
 * Shared by the dashboard add/deploy/remove handlers AND the wizard creation-flow
 * integrations phase (Rule of Three: identical second use → extracted here).
 */
export async function buildRunnerDepsContext(
    context: HandlerContext,
    project: Project,
    /**
     * ADR-015: a `create...Deps` builder may CONSTRUCT its feature's parts, but
     * fetching is a boundary privilege — so the shared singletons arrive from
     * the handler that calls this.
     */
    services: { authManager: AuthenticationService; commandManager: CommandExecutor },
): Promise<RunnerDepsContext> {
    const { ComponentManager } = await import('@/features/components/services/componentManager');
    const { authManager, commandManager } = services;
    return {
        componentManager: new ComponentManager(context.logger, commandManager),
        commandManager,
        authManager,
        prerequisites: prerequisitesOf(context),
        logger: context.logger,
        saveProject: (p: Project) => context.stateManager.saveProject(p),
        // Tiers 1+2 and the stamp. Package INSTALLS (tier 3) are not needed
        // here and are not attempted: a composition change that makes a new
        // package applicable is exactly what the freshness badge already
        // catches, and installing during a deploy would be a surprise.
        refreshAiBundle: async (p: Project) => {
            const { generateAIContextFiles } = await import(
                '@/features/project-creation/services/aiBundle/aiBundleService'
            );
            await generateAIContextFiles(p.path, p, context.context.extensionPath);
            // The stamp and the file hashes were assigned to `p`; without this
            // the manifest keeps the old ones and every later refresh misreads
            // the files we just wrote as user-edited.
            await context.stateManager.saveProjectConfigOnly(p);
        },
        getCachedOrganization: () => authManager.getCacheManager().getCachedOrganization(),
        subscriberClient: createApiSubscriberClient(authManager),
        catalog: resolveCatalog(project),
        secrets: context.context.secrets,
        ensureDaLiveSession: () => ensureDaLiveAuth(context, '[AppBuilderComponent Runner]'),
        loadRegistry: async () => {
            const { ComponentRegistryManager } = await import(
                '@/features/components/services/ComponentRegistryManager'
            );
            return new ComponentRegistryManager(context.context.extensionPath).loadRegistry();
        },
    };
}
