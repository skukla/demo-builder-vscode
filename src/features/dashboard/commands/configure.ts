import * as path from 'path';
import * as vscode from 'vscode';
import { configureHandlers } from '../handlers/configureHandlers';
import { answerConnectionChange, connectionAnswerDeps } from './configureConnectionAnswer';
import { runConfigureRepublish } from './configureRepublishRun';
import { storefrontPrompt } from './configureStorefrontRepublish';
import { ProjectDashboardWebviewCommand } from './showDashboard';
import { BundledPanelCommand } from '@/commands/bundledPanelCommand';
import { BaseWebviewCommand } from '@/core/base/baseWebviewCommand';
import { WebviewCommunicationManager } from '@/core/communication/webviewCommunicationManager';
import { COMPONENT_IDS } from '@/core/constants';
import { ServiceLocator } from '@/core/di/serviceLocator';
import { dispatchHandler, getRegisteredTypes } from '@/core/handlers/dispatchHandler';
import { buildOrgTargetFromProjectAdobe, withOrgContext } from '@/core/shell/orgContextEnv';
import { resolveAdminExperience } from '@/core/utils/commerceAdmin';
import { PlainError, plain, plainLine, plainOf, type PlainText } from '@/core/utils/plainText';
import { showPlainError, showPlainWarning } from '@/core/vscode/plainNotice';
import { getComponentRegistryManager } from '@/features/components/services/componentRegistryInstance';
import { withEnvVarKeys } from '@/features/components/services/componentTransforms';
import { loadDeclaredSecretFlags } from '@/features/components/services/declaredSecretStore';
import {
    applyBlockLibrarySelection,
    buildBlockLibraryChoices,
    type BlockLibrarySelectionInput,
} from '@/features/dashboard/services/configureBlockLibraries';
import {
    describePendingBlockLibraryWork,
    hasPendingBlockLibraryWork,
} from '@/features/dashboard/services/configureBlockLibraryWork';
import type { InstalledDatapackAnswer } from '@/features/dashboard/services/connectionChange';
import { sendAuthoringExperienceUpdate } from '@/features/dashboard/services/projectPanelPushes';
import {
    readProjectSettings,
    stageSettingsChange,
} from '@/features/dashboard/services/projectSettingsChange';
import { getEwCanvasBranch, resolveProjectAuthoringExperience } from '@/features/eds/handlers/edsHelpers';
import { getGitHubServices } from '@/features/eds/handlers/edsServiceCache';
import {
    applyAuthoringExperienceFlip,
    reapplyEditorPath,
    type AuthoringExperienceFlipDeps,
} from '@/features/eds/services/authoringExperienceFlip';
import { markMeshUpdateDeclined } from '@/features/mesh/services/meshUpdateDecline';
import { detectMeshChanges } from '@/features/mesh/services/stalenessDetector';
import { regenerateProjectEnvFiles } from '@/features/project-creation/helpers/envFileRegeneration';
import { Project, type AuthoringExperience, type CommerceAdminExperience } from '@/types/base';
import { ErrorCode } from '@/types/errorCodes';
import { getComponentInstanceEntries, getEdsDaLiveUrl, hasAdminExperienceChoice, isEdsProject } from '@/types/typeGuards';
import type { ComponentConfigs } from '@/types/webview';
import type {
    ConfigureInitialData,
    CustomBlockLibraryDefaultsUpdatedPayload,
    DeploymentStatusPayload,
} from '@/types/webviewPayloads';

/** The setting custom block libraries are defined in. */
const CUSTOM_BLOCK_LIBRARY_SETTING = 'demoBuilder.blockLibraries.custom';

/** The custom-library setting as read; `buildBlockLibraryChoices` checks its shape. */
function readCustomLibrarySetting(): unknown {
    return vscode.workspace.getConfiguration('demoBuilder').get<unknown>('blockLibraries.custom');
}

const AUTHORING_EXPERIENCES: ReadonlySet<AuthoringExperience> = new Set<AuthoringExperience>([
    'da-live-classic',
    'experience-workspace',
]);

interface SaveConfigurationData extends BlockLibrarySelectionInput {
    /** Only the values the SC changed; laid over the settings as they are now (PL-76). */
    configChanges?: ComponentConfigs;
    authoringExperience?: AuthoringExperience;
    commerceAdminExperience?: CommerceAdminExperience;
    /** The SC's answer when the save points a project holding a datapack at another instance. */
    installedDatapack?: InstalledDatapackAnswer;
}

export class ConfigureProjectWebviewCommand extends BundledPanelCommand<ConfigureInitialData> {
    protected readonly bundleName = 'configure';
    protected override readonly servesLocalMedia = true;

    /**
     * Helix seam, forwarded to the shared authoring-experience flip. Production
     * leaves it undefined and the flip builds the real service.
     *
     * It lives on the COMMAND because the command is this path's composition root —
     * the flip takes no other collaborator from here. Without it the suite had to
     * `jest.mock` the Helix module purely so a construction it never asserts on would
     * not run (ADR-016's wall).
     */
    public helixService?: AuthoringExperienceFlipDeps['helixService'];
    /**
     * GitHub token-service seam, same shape as `helixService` above.
     *
     * Production leaves it unset and the shared instance is resolved lazily at the
     * call site. It exists because `getGitHubServices` calls `getLogger()`, which
     * throws when no logger has been initialised — so resolving it eagerly here
     * would make every test of this command depend on logger setup it does not
     * otherwise need.
     */
    public githubTokenService?: AuthoringExperienceFlipDeps['githubTokenService'];

    /**
     * Static method to dispose any active Configure panel
     * Useful for cleanup during navigation
     */
    public static disposeActivePanel(): void {
        const panel = BaseWebviewCommand.getActivePanel('demoBuilder.configureProject');
        if (panel) {
            try {
                panel.dispose();
            } catch {
                // Panel may already be disposed - this is OK
            }
        }
    }

    /**
     * Configure used to open only beside the dashboard. Since Edit can hand over to
     * it, it can be the only screen open, so closing it must land somewhere; the
     * disposal callback in extension.ts (`screenAfterClose`) decides where.
     */
    protected shouldReopenWelcomeOnDispose(): boolean {
        return true;
    }

    protected getWebviewId(): string {
        return 'demoBuilder.configureProject';
    }

    protected getWebviewTitle(): string {
        return 'Configure Project';
    }

    protected getLoadingMessage(): string {
        return 'Loading project configuration';
    }

    /** Project name captured in execute() so the loading screen can show it. */
    private loadingProjectName?: string;

    /** This screen's own Save is running: the saves it makes are not news to the screen. */
    private savingHere = false;

    protected getLoadingHeader(): { title: string; subtitle?: string } {
        return { title: this.getWebviewTitle(), subtitle: this.loadingProjectName };
    }

    public async execute(projectPath?: unknown): Promise<void> {
        try {
            // The project this screen is for, kept after the current project moves (AI-15)
            const project = await this.openForCurrentProject(projectPath);
            if (!project) {
                await this.showWarning(plain('No project found to configure.'));
                return;
            }
            this.loadingProjectName = project.name;

            // Create or reveal the webview panel
            await this.createOrRevealPanel();

            // Initialize communication if needed
            if (!this.communicationManager) {
                await this.initializeCommunication();
            }

            this.logger.debug(`[Configure] Opened configuration for project: ${project.name}`);
        } catch (error) {
            await this.showError(plain('Failed to open configuration'), error as Error);
        }
    }

    protected async getInitialData(): Promise<ConfigureInitialData> {
        const project = await this.stateManager.getCurrentProject();
        if (!project) {
            throw new PlainError(plain('No project found'));
        }

        // Load and transform components data using ComponentRegistryManager
        const registryManager = getComponentRegistryManager(this.context.extensionPath);
        const registry = await registryManager.loadRegistry();

        // Send both the categorized components structure AND the top-level envVars
        const componentsData = {
            frontends: registry.components.frontends,
            backends: registry.components.backends,
            dependencies: registry.components.dependencies,
            mesh: registry.components.mesh,
            integrations: registry.components.integrations,
            envVars: withEnvVarKeys(registry.envVars),
        };

        // Load existing env values from component .env files
        const existingEnvValues = await this.loadExistingEnvValues(project);

        // Get current theme
        const theme =
            vscode.window.activeColorTheme.kind === vscode.ColorThemeKind.Dark ? 'dark' : 'light';

        // Whether each COMPONENT-declared secret is stored. The webview cannot read
        // the keychain, and two things there depend on knowing a value exists: the
        // store-discovery trigger, and the password field, which would otherwise
        // render empty and let a blank be saved over a good credential.
        const componentSecretFlags = await loadDeclaredSecretFlags(
            Object.keys(project.componentConfigs ?? {}),
            project.path,
            this.context.secrets,
        );

        return {
            theme,
            project,
            componentsData,
            existingEnvValues,
            isEds: isEdsProject(project),
            authoringExperience: resolveProjectAuthoringExperience(project),
            hasAdminChoice: hasAdminExperienceChoice(project),
            commerceAdminExperience: resolveAdminExperience(project),
            // The setting is read HERE, at the boundary; the lists are built by a
            // `vscode`-free function from the same loader the wizard's picker uses.
            blockLibraryChoices: buildBlockLibraryChoices(project, readCustomLibrarySetting()),
            componentSecretFlags,
        };
    }

    protected initializeMessageHandlers(comm: WebviewCommunicationManager): void {
        // Register standard handlers from handler map (cancel,
        // openExternal, open-eds-settings, discover-store-structure)
        const messageTypes = getRegisteredTypes(configureHandlers);
        for (const messageType of messageTypes) {
            comm.onStreaming(messageType, async (data: unknown) => {
                const context = this.createHandlerContext();
                return dispatchHandler(configureHandlers, context, messageType, data);
            });
        }

        // save-configuration routes to a private method — it depends on private
        // notification/deployment methods that need `this` binding (same mixed
        // pattern as Wizard); the body lives in handleSaveConfiguration.
        comm.onStreaming('save-configuration', async (data: SaveConfigurationData) => {
            this.savingHere = true;
            try {
                return await this.handleSaveConfiguration(data);
            } finally {
                this.savingHere = false;
            }
        });

        // A save made elsewhere (an agent's tool) is told to the screen, which asks for its data
        // again once it has nothing unsaved (AI-101). The saves inside its own Save are not told.
        // The authoring switch's deferred work saves later and is told: the screen, settled after
        // its Save, reads the project again and stays on its section. A save from elsewhere while
        // its Save runs is not told either; the next one is.
        this.disposables.add(
            this.onOwnProjectSaved(() => {
                if (this.savingHere) return;
                this.sendMessage('projectSaved').catch((error: unknown) =>
                    this.logger.warn('[Configure] Could not tell the screen of a save', error),
                );
            }),
        );
        // The Republish progress modal's Retry (CONFIGURE_REPUBLISH_OPERATION_ID).
        comm.onStreaming('republish-storefront', async () => this.retryRepublish());
        // The screen's data read again, the read opening it does, after a save made elsewhere.
        comm.onStreaming('configure-reload', async () => this.getInitialData());

        // The picker's "Configure custom libraries in Settings" link sends the SC to
        // the setting while this screen stays open: push the new list, as the wizard does.
        this.disposables.add(
            vscode.workspace.onDidChangeConfiguration((event) => {
                if (event.affectsConfiguration(CUSTOM_BLOCK_LIBRARY_SETTING)) {
                    this.sendCustomLibraryChoices().catch((error: unknown) =>
                        this.logger.warn('[Configure] Could not refresh custom block libraries', error),
                    );
                }
            }),
        );
    }

    /** Push the custom block libraries this project can now choose from. */
    private async sendCustomLibraryChoices(): Promise<void> {
        const project = await this.stateManager.getCurrentProject();
        if (!project) return;
        const { customDefaults } = buildBlockLibraryChoices(project, readCustomLibrarySetting());
        await this.sendMessage('customBlockLibraryDefaultsUpdated', {
            customBlockLibraryDefaults: customDefaults,
        } satisfies CustomBlockLibraryDefaultsUpdatedPayload);
    }

    /** The save-configuration message body (extracted 2026-08-24, function-length pass). */
    private async handleSaveConfiguration(data: SaveConfigurationData): Promise<unknown> {
        try {
            const project = await this.stateManager.getCurrentProject();
            if (!project) {
                throw new PlainError(plain('No project found'));
            }
            // A datapack in the instance this moves away from: asked first, nothing saved (step-07 D6).
            const asked = await answerConnectionChange(project, data.configChanges ?? {}, data.installedDatapack, connectionAnswerDeps(this.createHandlerContext()));
            if (asked) return asked;

            // The screen sends only what the SC changed (PL-76). Staging lays it over
            // the settings as they are now, keeps integration settings, moves secrets,
            // and marks the mesh and storefront: the same steps configure_project runs.
            const { configs: sanitizedConfigs, meshChanges, storefrontChanges } =
                await stageSettingsChange(project, data.configChanges ?? {}, {
                    secrets: this.context.secrets,
                    // Against the DEPLOYED mesh. Org-targeted: with an empty
                    // staleness baseline this fetches the deployed config over the
                    // `aio` CLI, and an unwrapped call queries whatever org the
                    // CLI's process-global selection happens to hold.
                    detectMeshChanges: (staged, configs) =>
                        withOrgContext(buildOrgTargetFromProjectAdobe(staged.adobe), () =>
                            detectMeshChanges(staged, configs, {
                                commandManager: ServiceLocator.getCommandExecutor(),
                                authManager: ServiceLocator.getAuthenticationService(),
                            }),
                        ),
                    log: (line) => this.logger.info(`[Configure] ${line}`),
                    warn: (line) => this.logger.warn(`[Configure] ${line}`),
                });

            // Record the ticked block libraries (EDS-39). What the storefront gains or
            // loses is then read from the project, so a "Later" is offered again.
            applyBlockLibrarySelection(project, data);
            const libraryWorkPending = hasPendingBlockLibraryWork(project);

            // Re-arm the apply prompts for THIS change. Without it, a
            // single earlier "Later" muted them for the whole session:
            // the handlers below saw `shouldShow === false`, returned
            // before prompting, and the save reported success while the
            // storefront kept serving the previous config. Any changed setting
            // re-arms the restart prompt too: a running demo reads its `.env` once.
            const settingsChanged = Object.keys(data.configChanges ?? {}).length > 0;
            if (
                settingsChanged ||
                meshChanges.hasChanges ||
                storefrontChanges.hasChanges ||
                libraryWorkPending
            ) {
                await vscode.commands.executeCommand('demoBuilder._internal.configChanged');
            }

            // Persist the EDS authoring-experience preference (setup-time choice).
            // A change gates the rest of the switch; the editor.path row is re-applied every save.
            const authoringChanged = this.applyAuthoringExperienceMetadata(
                project,
                data.authoringExperience,
            );

            if (data.commerceAdminExperience === 'unified-shell' || data.commerceAdminExperience === 'classic') {
                project.commerceAdminExperience = data.commerceAdminExperience;
            }

            await this.stateManager.saveProject(project);

            // Push the new Author label + DA URL to an already-open dashboard
            // immediately (a fast, local postMessage — NOT a network call, so
            // it stays in the synchronous save path; the deferred DA side-
            // effects below are the slow network work). Non-fatal: a missing
            // dashboard or a postMessage failure must never block the save.
            if (authoringChanged && data.authoringExperience) {
                try {
                    const edsDaLiveUrl = getEdsDaLiveUrl(
                        project,
                        data.authoringExperience,
                        getEwCanvasBranch(),
                    );
                    await sendAuthoringExperienceUpdate(
                        edsDaLiveUrl,
                    );
                } catch (error) {
                    this.logger.warn(
                        `[Configure] Failed to push authoring-experience update to dashboard: ${(error as Error).message}`,
                    );
                }
            }

            // Register programmatic writes BEFORE writing files
            await this.registerProgrammaticWrites(project, sanitizedConfigs);

            // Regenerate .env files
            await this.regenerateEnvFiles(project);

            // Return success immediately so the Save button resets. The
            // authoring-experience side-effects below are network-bound (DA
            // editor.path, Quick Edit vendoring, Helix code preview), so they
            // run AFTER the response behind a progress toast — the button never
            // appears to hang. All side-effects are individually non-fatal.
            const result = { success: true };

            if (authoringChanged && data.authoringExperience) {
                const experience = data.authoringExperience;
                const flippedProject = project;
                setImmediate(() => {
                    void this.applyAuthoringSideEffects(flippedProject, experience);
                });
            } else if (isEdsProject(project)) {
                // Unchanged: still bring the site's editor row in line, so an old
                // Universal Editor row on a DA.live Classic site goes on any save
                // (EDS-71 step 5b). Read-merge-write, non-fatal, nothing else runs.
                const experience = resolveProjectAuthoringExperience(project);
                setImmediate(() => {
                    void reapplyEditorPath(project, experience, { context: this.context, logger: this.logger });
                });
            }

            // Show success notification after returning (non-blocking). When the
            // authoring experience changed, its own progress toast is the
            // confirmation, so suppress the generic "saved" toast to avoid a
            // double notification. A failure here (a dashboard refresh that throws)
            // is logged: unhandled, it left no prompt and no trace (PL-76).
            setImmediate(() => {
                this.showPostSaveNotifications(project, meshChanges, storefrontChanges, authoringChanged)
                    .catch((error: unknown) =>
                        this.logger.error('[Configure] Post-save prompts failed:', error as Error),
                    );
            });

            return result;
        } catch (error) {
            this.logger.error('[Configure] Failed to save configuration:', error as Error);
            // Our own sentence after the colon; another failure's words are in the log above.
            const said = plainOf(error);
            const sentence = said
                ? plainLine`Failed to save configuration: ${said}`
                : plain('Failed to save configuration.');
            await showPlainError(sentence);
            return {
                success: false,
                error: sentence,
                code: ErrorCode.CONFIG_INVALID,
            };
        }
    }

    /**
     * Persist the EDS authoring-experience preference onto the project's EDS
     * component-instance metadata. No-op for non-EDS projects or unrecognized
     * values. Returns whether the stored value actually changed (so the caller
     * runs the rest of the switch only on a real change).
     */
    private applyAuthoringExperienceMetadata(
        project: Project,
        experience: AuthoringExperience | undefined,
    ): boolean {
        if (!experience || !AUTHORING_EXPERIENCES.has(experience) || !isEdsProject(project)) {
            return false;
        }
        const edsInstance = project.componentInstances?.[COMPONENT_IDS.EDS_STOREFRONT];
        if (!edsInstance) {
            return false;
        }
        const previous = edsInstance.metadata?.authoringExperience as
            | AuthoringExperience
            | undefined;
        if (previous === experience) {
            return false;
        }
        edsInstance.metadata = { ...edsInstance.metadata, authoringExperience: experience };
        return true;
    }

    /**
     * Run the authoring-experience DA side-effects behind a progress toast, after
     * the save response has returned. Both steps are network-bound and already
     * non-fatal, so the toast gives the user immediate "this is working" feedback
     * without ever blocking the Save button.
     */
    private async applyAuthoringSideEffects(
        project: Project,
        experience: AuthoringExperience,
    ): Promise<void> {
        await vscode.window.withProgress(
            {
                location: vscode.ProgressLocation.Notification,
                title: 'Switching Author Mode',
                cancellable: false,
            },
            async (progress) => {
                // Narrate the steps the shared flip runs (editor.path always;
                // Quick Edit + config.json regen are Experience-Workspace-only).
                // The shared service performs the ordering internally.
                progress.report({ message: 'Updating the editor link' });
                if (experience === 'experience-workspace') {
                    progress.report({ message: 'Adding Quick Edit' });
                }
                await applyAuthoringExperienceFlip(project, experience, {
                    context: this.context,
                    logger: this.logger,
                    saveProject: (p) => this.stateManager.saveProject(p),
                    helixService: this.helixService,
                    // The SHARED instance — a fresh one would re-validate against GitHub.
                    githubTokenService:
                        this.githubTokenService ??
                        getGitHubServices(this.context.secrets).tokenService,
                });
            },
        );
    }

    /**
     * Load existing environment variable values from component .env files
     * and project root .env (for values from non-installed components like backends)
     */
    /** The settings as the screen shows them (`readProjectSettings`). */
    private async loadExistingEnvValues(
        project: Project,
    ): Promise<Record<string, Record<string, string>>> {
        return readProjectSettings(project);
    }

    /**
     * Register programmatic writes to suppress file watcher notifications
     */
    private async registerProgrammaticWrites(
        project: Project,
        componentConfigs: ComponentConfigs,
    ): Promise<void> {
        const filePaths: string[] = [];

        // Project root .env
        filePaths.push(path.join(project.path, '.env'));

        // Component .env files
        // SOP §4: Using helper instead of inline Object.entries
        for (const [componentId, instance] of getComponentInstanceEntries(project)) {
            if (instance.path && componentConfigs[componentId]) {
                const envFileName = componentId.includes('nextjs') ? '.env.local' : '.env';
                filePaths.push(path.join(instance.path, envFileName));
            }
        }

        // Register all paths with file watcher (silent - internal coordination)
        await vscode.commands.executeCommand(
            'demoBuilder._internal.registerProgrammaticWrites',
            filePaths,
        );
    }

    /**
     * Regenerate .env files for the project's installed components.
     *
     * Delegates to the canonical regenerateProjectEnvFiles helper — the same
     * registry-driven path used at creation and by EDS Reset — so Configure-saved
     * .env files match creation exactly (derived values, grouping, per-component
     * resolution) instead of a hand-rolled flat dump. Reads componentConfigs from
     * the (already-updated) project; the root .env is written by ProjectConfigWriter
     * on saveProject.
     */
    private async regenerateEnvFiles(project: Project): Promise<void> {
        const registryManager = getComponentRegistryManager(this.context.extensionPath);
        const registry = await registryManager.loadRegistry();
        await regenerateProjectEnvFiles(project, registry, this.logger, this.context.secrets);
    }

    /**
     * Run an operation while notifying the frontend that deployment is in progress.
     * This keeps the Save button disabled during the operation.
     */
    private async withDeploymentStatus<T>(operation: () => Promise<T>): Promise<T> {
        const deploying: DeploymentStatusPayload = { isDeploying: true };
        await this.communicationManager?.sendMessage('deployment-status', deploying);
        try {
            return await operation();
        } finally {
            const done: DeploymentStatusPayload = { isDeploying: false };
            await this.communicationManager?.sendMessage('deployment-status', done);
        }
    }

    /**
     * Republish the storefront for EDS projects: block libraries, config.json and —
     * after a store change — the product and category pages (EDS-44). Told in this
     * screen's progress modal while it is open, else in a notification
     * (`configureRepublishRun.ts`).
     */
    private async republishStorefront(project: Project): Promise<void> {
        const { context, stateManager, logger, communicationManager } = this;
        await runConfigureRepublish(project, {
            parts: { context, stateManager, logger },
            sendToScreen: communicationManager
                ? (type, data) => communicationManager.sendMessage(type, data)
                : undefined,
            showSuccess: (message) => void this.showSuccessMessage(message),
        });
    }

    /** The progress modal's Retry: the storefront half again, for the project as saved. */
    private async retryRepublish(): Promise<{ success: boolean }> {
        const project = await this.stateManager.getCurrentProject();
        if (!project) return { success: false };
        await this.withDeploymentStatus(() => this.republishStorefront(project));
        return { success: true };
    }

    /**
     * Show post-save notifications based on what changed.
     * Determines the right notification scenario and delegates to specific handlers.
     */
    private async showPostSaveNotifications(
        project: Project,
        meshChanges: { hasChanges: boolean },
        storefrontChanges: { hasChanges: boolean },
        authoringChanged = false,
    ): Promise<void> {
        await ProjectDashboardWebviewCommand.refreshStatus();

        let contextualNotificationShown = false;
        const isEds = isEdsProject(project);
        // Pending block library work rides the storefront prompt and its action (EDS-39).
        const storefrontWork = storefrontChanges.hasChanges || hasPendingBlockLibraryWork(project);

        if (meshChanges.hasChanges && storefrontWork && isEds) {
            contextualNotificationShown =
                await this.handleCombinedMeshStorefrontNotification(project);
        } else if (storefrontWork && isEds) {
            contextualNotificationShown = await this.handleStorefrontOnlyNotification(project);
        } else if (meshChanges.hasChanges) {
            contextualNotificationShown = await this.handleMeshOnlyNotification(project);
        } else if (project.status === 'running') {
            contextualNotificationShown = await this.handleRestartNotification();
        }

        // An authoring-experience change shows its own progress toast (the
        // confirmation), so skip the generic "saved" toast to avoid doubling up.
        if (!contextualNotificationShown && !authoringChanged) {
            this.showSuccessMessage('Configuration saved');
        }
    }

    /** Handle notification when both mesh and storefront changed */
    private async handleCombinedMeshStorefrontNotification(project: Project): Promise<boolean> {
        const shouldShowMesh = await vscode.commands.executeCommand(
            'demoBuilder._internal.shouldShowMeshNotification',
        );
        const shouldShowStorefront = await vscode.commands.executeCommand(
            'demoBuilder._internal.shouldShowStorefrontNotification',
        );

        if (!shouldShowMesh && !shouldShowStorefront) {
            this.logger.debug(
                '[Configure] Combined notification already shown this session, suppressing',
            );
            return false;
        }

        await vscode.commands.executeCommand('demoBuilder._internal.markMeshNotificationShown');
        await vscode.commands.executeCommand(
            'demoBuilder._internal.markStorefrontNotificationShown',
        );

        const prompt = storefrontPrompt(project, true);
        const pending = describePendingBlockLibraryWork(project);
        const selection = await showPlainWarning(
            plainLine`${prompt}${pending}`,
            'Apply Changes',
            'Later',
        );

        if (selection === 'Apply Changes') {
            await this.ensureAuthAndApply(
                () =>
                    this.withDeploymentStatus(async () => {
                        await this.runForThisProject('demoBuilder.deployMesh');
                        const freshProject = await this.stateManager.getCurrentProject();
                        if (freshProject) {
                            await this.republishStorefront(freshProject);
                        }
                    }),
                plain('apply changes to mesh and storefront'),
            );
        } else if (selection === 'Later') {
            // Keyed-only write (ADR-011 D3 Step 07): the decline lands on the keyed mesh entry.
            markMeshUpdateDeclined(project);
            if (project.edsStorefrontState) {
                project.edsStorefrontState.userDeclinedUpdate = true;
                project.edsStorefrontState.declinedAt = new Date().toISOString();
                project.edsStorefrontStatusSummary = 'update-declined';
            }
            await this.stateManager.saveProject(project);
            await ProjectDashboardWebviewCommand.refreshStatus();
        }

        return true;
    }

    /** Handle notification when only storefront changed */
    private async handleStorefrontOnlyNotification(project: Project): Promise<boolean> {
        const shouldShow = await vscode.commands.executeCommand(
            'demoBuilder._internal.shouldShowStorefrontNotification',
        );
        if (!shouldShow) {
            this.logger.debug(
                '[Configure] Storefront notification already shown this session, suppressing',
            );
            return false;
        }

        await vscode.commands.executeCommand(
            'demoBuilder._internal.markStorefrontNotificationShown',
        );

        // After a store change it says so: the Republish replaces the pages (EDS-44).
        const selection = await vscode.window.showInformationMessage(
            storefrontPrompt(project, false) + describePendingBlockLibraryWork(project),
            'Republish',
            'Later',
        );

        if (selection === 'Republish') {
            await this.withDeploymentStatus(() => this.republishStorefront(project));
        } else if (selection === 'Later') {
            if (project.edsStorefrontState) {
                project.edsStorefrontState.userDeclinedUpdate = true;
                project.edsStorefrontState.declinedAt = new Date().toISOString();
            }
            project.edsStorefrontStatusSummary = 'update-declined';
            await this.stateManager.saveProject(project);
            await ProjectDashboardWebviewCommand.refreshStatus();
        }

        return true;
    }

    /** Handle notification when mesh changed (with or without running demo) */
    private async handleMeshOnlyNotification(project: Project): Promise<boolean> {
        const shouldShow = await vscode.commands.executeCommand(
            'demoBuilder._internal.shouldShowMeshNotification',
        );
        if (!shouldShow) {
            this.logger.debug(
                '[Configure] Mesh notification already shown this session, suppressing',
            );
            return false;
        }

        await vscode.commands.executeCommand('demoBuilder._internal.markMeshNotificationShown');

        // A running demo read its `.env` when it started, so it needs a restart as
        // well as the redeploy. The button used to say so and only redeploy.
        const isRunning = project.status === 'running';
        const apply = isRunning ? 'Redeploy and Restart' : 'Redeploy Mesh';
        const message = isRunning
            ? plain('Configuration saved. Redeploy mesh and restart demo to apply changes.')
            : plain('Configuration saved. Redeploy mesh to apply changes.');

        const selection = await (isRunning
            ? showPlainWarning(message, apply, 'Later')
            : vscode.window.showInformationMessage(message, apply, 'Later'));

        if (selection === apply) {
            await this.ensureAuthAndApply(
                () =>
                    this.withDeploymentStatus(async () => {
                        await this.runForThisProject('demoBuilder.deployMesh');
                        if (isRunning) await this.restartDemo();
                    }),
                isRunning ? plain('redeploy mesh and restart demo') : plain('redeploy mesh'),
            );
        } else if (selection === 'Later') {
            // Keyed-only write (ADR-011 D3 Step 07): the decline lands on the keyed mesh entry.
            if (markMeshUpdateDeclined(project)) {
                await this.stateManager.saveProject(project);
                await ProjectDashboardWebviewCommand.refreshStatus();
            }
        }

        return true;
    }

    /** Handle notification when only non-mesh configs changed and demo is running */
    private async handleRestartNotification(): Promise<boolean> {
        const shouldShow = await vscode.commands.executeCommand(
            'demoBuilder._internal.shouldShowRestartNotification',
        );
        if (!shouldShow) {
            this.logger.debug(
                '[Configure] Restart notification already shown this session, suppressing',
            );
            return false;
        }

        await vscode.commands.executeCommand('demoBuilder._internal.markRestartNotificationShown');

        // Later is a real answer: the next save that changes a setting asks again
        // (`_internal.configChanged` re-arms this prompt).
        const selection = await vscode.window.showInformationMessage(
            'Configuration saved. Restart the demo to apply changes.',
            'Restart Demo',
            'Later',
        );

        if (selection === 'Restart Demo') await this.restartDemo();

        return true;
    }

    /** Run a project command for THIS screen's project, not whichever is current (AI-15). */
    private async runForThisProject(commandId: string): Promise<void> {
        const project = await this.stateManager.getCurrentProject();
        await vscode.commands.executeCommand(commandId, project?.path);
    }

    /** Restart the demo so it reads the new `.env`, through the one restart; a failure is logged. */
    private async restartDemo(): Promise<void> {
        try {
            await this.runForThisProject('demoBuilder.restartDemo');
        } catch (error) {
            this.logger.error('[Configure] Failed to restart demo:', error as Error);
        }
    }

    /**
     * Ensure Adobe authentication before applying changes.
     * If not authenticated, prompts the user to sign in inline and restores project context.
     * After successful sign-in, continues with the provided operation.
     *
     * @param operation - The async operation to run after auth is confirmed
     * @param operationDescription - Description for the notification (e.g., "deploy mesh")
     * @returns true if operation completed, false if cancelled or auth failed
     */
    private async ensureAuthAndApply(
        operation: () => Promise<void>,
        operationDescription: PlainText,
    ): Promise<boolean> {
        const authManager = ServiceLocator.getAuthenticationService();
        const project = await this.stateManager.getCurrentProject();

        const { ensureAdobeIOAuth } = await import('@/core/auth/adobeAuthGuard');
        const authResult = await ensureAdobeIOAuth({
            authManager,
            logger: this.logger,
            logPrefix: '[Configure]',
            projectContext: {
                organization: project?.adobe?.organization,
                projectId: project?.adobe?.projectId,
                workspace: project?.adobe?.workspace,
            },
            warningMessage: plainLine`Adobe sign-in required to ${operationDescription}.`,
        });

        if (!authResult.authenticated) {
            if (!authResult.cancelled) {
                showPlainError(
                    plain('Sign-in failed or was cancelled. Please try again.'),
                );
            }
            return false;
        }

        // Auth confirmed, run the operation
        try {
            await operation();
            return true;
        } catch (error) {
            this.logger.error(`[Configure] Failed to ${operationDescription}:`, error as Error);
            return false;
        }
    }
}

