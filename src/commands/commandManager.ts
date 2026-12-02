import * as fsPromises from 'fs/promises';
import * as os from 'os';
import * as path from 'path';
import * as vscode from 'vscode';
import { ConfigureCommand } from './configure';
import { DiagnosticsCommand } from './diagnostics';
import { MigrateStorefrontNamesCommand } from './migrateStorefrontNames';
import { OpenInClaudeCommand } from './openInClaude';
import { OpenModernizationAgentCommand } from './openModernizationAgent';
import { RefreshBlockLibraryCommand } from './refreshBlockLibrary';
import { RepairSiteConfigurationCommand } from './repairSiteConfiguration';
import { ResetAiOnboardingCommand } from './ResetAiOnboardingCommand';
import { ResetAllCommand } from './ResetAllCommand';
import { ShowPromptsPickerCommand } from './showPromptsPicker';
import { BaseWebviewCommand } from '@/core/base/baseWebviewCommand';
import { ServiceLocator } from '@/core/di/serviceLocator';
import { openUrl } from '@/core/utils/browserUtils';
import { notYetPlain, plain, plainLine, plainName } from '@/core/utils/plainText';
import { formatMinutes } from '@/core/utils/timeFormatting';
import { showPlainError, showPlainWarning } from '@/core/vscode/plainNotice';
import { showSuccessInStatusBar } from '@/core/vscode/statusBarSuccess';
import { signInToAdobe } from '@/features/authentication/handlers/signInToAdobe';
import { ConfigureProjectWebviewCommand } from '@/features/dashboard/commands/configure';
import { ShowAiCommand } from '@/features/dashboard/commands/openAi';
import { ProjectDashboardWebviewCommand } from '@/features/dashboard/commands/showDashboard';
import { ShowIntegrationsCommand } from '@/features/dashboard/commands/showIntegrations';
import { ShowDataInstallerCommand } from '@/features/data-installer/commands/showDataInstaller';
import { ShowSiteAccessCommand } from '@/features/eds/commands/showSiteAccess';
import { getBookmarkletSetupPageUrl } from '@/features/eds/ui/helpers/bookmarkletSetupPage';
import { getBookmarkletUrl } from '@/features/eds/utils/daLiveTokenBookmarklet';
import { StartDemoCommand } from '@/features/lifecycle/commands/startDemo';
import { StopDemoCommand } from '@/features/lifecycle/commands/stopDemo';
import { SyncStorefrontCommand } from '@/features/lifecycle/commands/syncStorefront';
import { ViewStatusCommand } from '@/features/lifecycle/commands/viewStatus';
import { DeployMeshCommand } from '@/features/mesh/commands/deployMesh';
import { CreateProjectWebviewCommand } from '@/features/project-creation/commands/createProject';
import { registerGlobalMcp } from '@/features/project-creation/services/aiBundle/globalMcpRegistration';
import { ShowProjectsListCommand } from '@/features/projects-dashboard/commands/showProjectsList';
import { CheckUpdatesCommand } from '@/features/updates/commands/checkUpdates';
import { Project } from '@/types/base';
import type { Logger } from '@/types/logger';
import type { StateManager } from '@/types/state';
import { isRecord } from '@/types/typeGuards';

export class CommandManager {
    private context: vscode.ExtensionContext;
    private stateManager: StateManager;
    private logger: Logger;
    private commands: Map<string, vscode.Disposable>;
    public createProjectWebview!: CreateProjectWebviewCommand;

    constructor(context: vscode.ExtensionContext, stateManager: StateManager, logger: Logger) {
        this.context = context;
        this.stateManager = stateManager;
        this.logger = logger;
        this.commands = new Map();
    }

    public registerCommands(): void {
        // Projects List (Home screen)
        const projectsList = new ShowProjectsListCommand(
            this.context,
            this.stateManager,
            this.logger,
        );
        this.registerCommand('demoBuilder.showProjectsList', async (options?: unknown) => {
            // Close other webviews when showing Projects List (tab replacement), inside a
            // webview transition, as swapWebviewSurface does. Outside one, the dashboard's
            // disposal callback (screenAfterClose) opened the list a second time while the
            // first was still loading; that reload dropped the Updates modal Review had
            // asked for (owner, 2026-10-30). A caller already in a transition owns it.
            const ownsTransition = !BaseWebviewCommand.isWebviewTransitionInProgress();
            if (ownsTransition) await BaseWebviewCommand.startWebviewTransition();
            try {
                ProjectDashboardWebviewCommand.disposeActivePanel();
                ConfigureProjectWebviewCommand.disposeActivePanel();
                // Check for Updates opens it with the Updates modal (PL-80).
                await projectsList.execute(projectsListOptionsOf(options));
            } finally {
                if (ownsTransition) BaseWebviewCommand.endWebviewTransition();
            }
        });

        // Create Project (Webview version)
        this.createProjectWebview = new CreateProjectWebviewCommand(
            this.context,
            this.stateManager,
            this.logger,
        );
        this.registerCommand('demoBuilder.createProject', async (...args: unknown[]) => {
            // Start transition to suppress disposal side-effects (e.g., wizard re-creation)
            // execute() calls endWebviewTransition() when the new panel is ready
            await BaseWebviewCommand.startWebviewTransition();
            // Close other webviews when starting project creation (tab replacement)
            CreateProjectWebviewCommand.disposeActivePanel();
            ShowProjectsListCommand.disposeActivePanel();
            ProjectDashboardWebviewCommand.disposeActivePanel();
            ConfigureProjectWebviewCommand.disposeActivePanel();
            // Port conflicts are automatically handled during project creation
            // (see executeProjectCreation in createProjectWebview.ts)
            // args[0] may contain { importedSettings, sourceDescription } when launched from Import
            const options = args[0] as
                | Parameters<typeof this.createProjectWebview.execute>[0]
                | undefined;
            await this.createProjectWebview.execute(options);
            // Wizard progress now renders inside the wizard webview's left
            // column; no sidebar reveal needed.
        });

        // Project Dashboard (Post-creation guide)
        const projectDashboard = new ProjectDashboardWebviewCommand(
            this.context,
            this.stateManager,
            this.logger,
        );
        this.registerCommand('demoBuilder.showProjectDashboard', async (options?: unknown) => {
            // Clear projects list context to show components tree in sidebar
            await vscode.commands.executeCommand(
                'setContext',
                'demoBuilder.showingProjectsList',
                false,
            );
            // Update sidebar context
            if (ServiceLocator.isSidebarInitialized()) {
                const sidebarProvider = ServiceLocator.getSidebarProvider();
                await sidebarProvider.setShowingProjectsList(false);
            }
            // Note: Projects List disposal is handled by showDashboard.execute() AFTER panel creation
            ShowIntegrationsCommand.disposeActivePanel();
            // The creation end screen's Finish Setup opens the dashboard on its guide (PL-101).
            await projectDashboard.execute({
                openFinishSetup: isRecord(options) && options.openFinishSetup === true,
            });
        });

        // Integrations surface (dedicated, opened from the dashboard summary tile)
        const integrations = new ShowIntegrationsCommand(
            this.context,
            this.stateManager,
            this.logger,
        );
        this.registerCommand('demoBuilder.showIntegrations', async () => {
            // Tab replacement, same as the other project-scoped surfaces. The
            // dashboard panel is disposed by handleOpenIntegrations inside a
            // webview transition; dispose the rest here.
            ShowProjectsListCommand.disposeActivePanel();
            ConfigureProjectWebviewCommand.disposeActivePanel();
            await integrations.execute();
        });

        // Load Project (from tree view click)
        this.registerCommand('demoBuilder.loadProject', async (...args: unknown[]) => {
            const projectPath = args[0] as string;

            // Check if current project has a running demo
            const currentProject = await this.stateManager.getCurrentProject();
            if (currentProject && currentProject.status === 'running') {
                const action = await showPlainWarning(
                    plainLine`Demo is currently running for "${plainName(currentProject.name)}". Stop it before switching projects?`,
                    'Stop & Switch',
                    'Cancel',
                );

                if (action !== 'Stop & Switch') {
                    // User cancelled - reopen Projects List if no project exists
                    const hasProject = await this.stateManager.hasProject();
                    if (!hasProject) {
                        this.logger.debug('[LoadProject] User cancelled, reopening Projects List');
                        await vscode.commands.executeCommand('demoBuilder.showProjectsList');
                    }
                    return;
                }

                // Stop the current demo
                this.logger.debug('[LoadProject] Stopping current demo before switching');
                await vscode.commands.executeCommand('demoBuilder.stopDemo');
            }

            const project = await this.stateManager.openProject(projectPath);
            if (project) {
                this.logger.info(`[LoadProject] Loaded project: ${project.name}`);
                vscode.commands.executeCommand('demoBuilder.showProjectDashboard');
            } else {
                showPlainError(plainLine`Failed to load project from ${notYetPlain(projectPath)}`);
            }
        });

        // Start Demo
        const startDemo = new StartDemoCommand(this.context, this.stateManager, this.logger);
        // A screen or agent passes the project it means; the palette passes nothing (AI-15).
        this.registerCommand('demoBuilder.startDemo', (projectPath?: unknown) => startDemo.execute(projectPath));

        // Stop Demo
        const stopDemo = new StopDemoCommand(this.context, this.stateManager, this.logger);
        this.registerCommand('demoBuilder.stopDemo', (projectPath?: unknown) => stopDemo.execute(projectPath));

        // View Status
        const viewStatus = new ViewStatusCommand(this.context, this.stateManager, this.logger);
        this.registerCommand('demoBuilder.viewStatus', () => viewStatus.execute());

        // Configure (Legacy - command palette)
        const configure = new ConfigureCommand(this.context, this.stateManager, this.logger);
        this.registerCommand('demoBuilder.configure', () => configure.execute());

        // Configure Project (Webview)
        const configureProject = new ConfigureProjectWebviewCommand(
            this.context,
            this.stateManager,
            this.logger,
        );
        this.registerCommand('demoBuilder.configureProject', async (projectPath?: unknown) => {
            await configureProject.execute(projectPath);
        });

        // Deploy Mesh
        const deployMesh = new DeployMeshCommand(this.context, this.stateManager, this.logger);
        this.registerCommand('demoBuilder.deployMesh', (projectPath?: unknown) => deployMesh.execute(projectPath));

        // Sync Storefront (EDS projects only — runs the same flow as the MCP
        // sync_storefront tool, with VS Code-native conflict resolution UX)
        const syncStorefront = new SyncStorefrontCommand(
            this.context,
            this.stateManager,
            this.logger,
        );
        this.registerCommand('demoBuilder.syncStorefront', () => syncStorefront.execute());

        // Refresh Block Library (EDS projects only — dashboard kebab) —
        // rebuild of the DA.live block list from the storefront's code and pages.
        // No package.json contribution: the
        // dashboard is the only entrypoint.
        const refreshBlockLibrary = new RefreshBlockLibraryCommand(
            this.context,
            this.stateManager,
            this.logger,
        );
        this.registerCommand('demoBuilder.refreshBlockLibrary', () =>
            refreshBlockLibrary.execute(),
        );

        // Manage Site Access — the Site access webview: who administers the
        // storefront's Configuration Service entry and who reads its DA.live
        // content. Palette-visible on purpose: the person who needs to run it is
        // often NOT the person whose project is broken (a teammate grants the role
        // on someone else's behalf), so it is its own webview rather than a modal
        // on a project-scoped surface.
        const manageSiteAccess = new ShowSiteAccessCommand(
            this.context,
            this.stateManager,
            this.logger,
        );
        this.registerCommand('demoBuilder.manageSiteAccess', () => manageSiteAccess.execute());

        // Repair Site Configuration — the retry for a refused overlay
        // registration. Separate from Manage Site Access because they are
        // different jobs: that one changes WHO may write, this one performs the
        // write that was refused, then republishes so the fix reaches the live
        // storefront.
        const repairSiteConfiguration = new RepairSiteConfigurationCommand(
            this.context,
            this.stateManager,
            this.logger,
        );
        this.registerCommand('demoBuilder.repairSiteConfiguration', (projectPath?: unknown) =>
            repairSiteConfiguration.execute(projectPath),
        );

        // Check Updates
        const checkUpdates = new CheckUpdatesCommand(this.context, this.stateManager, this.logger);
        // `background`: the startup and four-hourly checks, which notify instead of opening it.
        this.registerCommand('demoBuilder.checkForUpdates', (options?: unknown) =>
            checkUpdates.execute({ background: isRecord(options) && options.background === true }),
        );

        // Open in Claude Code (CLI) — terminal launch, always. The URI-handler surface
        // was retired (ADR-019), and with it `demoBuilder.ai.harness`, which this comment
        // named as the pathway for months after the setting stopped existing.
        // `demoBuilder.ai.engine` names the agent (features/ai/engine/agentEngine); this
        // launch still opens Claude Code only until AI-12 step 08 routes it by engine.
        // The executor is resolved per call: commands are built at activation, and
        // asking for a service then would pin whatever existed at that moment.
        const openInClaude = new OpenInClaudeCommand(this.context, this.stateManager, this.logger, {
            commandExists: (name) => ServiceLocator.getCommandExecutor().commandExists(name),
        });
        this.registerCommand('demoBuilder.openInClaude', async (...args: unknown[]) => {
            const project = args[0] as Project | undefined;
            await openInClaude.execute(project);
        });

        // AI — harness-agnostic prompt library webview (create/edit/delete/pin).
        const openAi = new ShowAiCommand(this.context, this.stateManager, this.logger);
        this.registerCommand('demoBuilder.openAi', async () => {
            await openAi.execute();
        });

        // Open AI Experience (chat-first) — onboarding + open the Claude Code
        // terminal/extension tab with no prompt. Delegates to openInClaude.execute().
        this.registerCommand('demoBuilder.openAiExperience', async () => {
            await openInClaude.execute();
        });

        // New AI Chat — the deliberate escape from `--continue`. Every other
        // entry point resumes, which means a long-running conversation never
        // re-reads AGENTS.md and keeps whatever guidance it was born with; this
        // is the one way to get a conversation on the current bundle.
        this.registerCommand('demoBuilder.newAiChat', async () => {
            await openInClaude.execute({ fresh: true });
        });

        // Pick an Earlier AI Chat — opens Claude Code's own session picker
        // (`claude --resume`), the way back to a conversation `--continue` no
        // longer lands on (AI-4b).
        this.registerCommand('demoBuilder.pickAiChat', async () => {
            await openInClaude.execute({ pickPast: true });
        });

        // Show Prompts Picker — single-purpose prompt QuickPick. Replaces the
        // state-aware AiMenuCommand. Always shows the picker; selection inserts
        // via openInClaude or routes to the prompt library.
        const showPromptsPicker = new ShowPromptsPickerCommand(
            this.context,
            this.stateManager,
            this.logger,
        );
        this.registerCommand('demoBuilder.showPromptsPicker', async () => {
            await showPromptsPicker.execute();
        });

        // Open AEM Modernization Agent — launches aemcoder.adobe.io in the
        // browser. Entry point for the Mod Agent workflow described in the
        // scrape-reference-site skill.
        const openModernizationAgent = new OpenModernizationAgentCommand(
            this.context,
            this.stateManager,
            this.logger,
        );
        this.registerCommand('demoBuilder.openModernizationAgent', async () => {
            await openModernizationAgent.execute();
        });

        // Navigate — internal routing command for sidebar nav clicks.
        // Intentionally omitted from package.json contributions (not user-facing).
        this.registerCommand('demoBuilder.navigate', async (...args: unknown[]) => {
            const payload = args[0] as { target?: string } | undefined;
            switch (payload?.target) {
                case 'overview':
                    await projectDashboard.execute();
                    break;
                case 'configure':
                    await configureProject.execute();
                    break;
                case 'ai':
                    // Chat-first: open the AI experience directly. The prompt
                    // manager (openAi) stays reachable via the Prompts picker's
                    // "Manage prompts…" row.
                    await vscode.commands.executeCommand('demoBuilder.openAiExperience');
                    break;
                case 'updates':
                    await checkUpdates.execute();
                    break;
                default:
                    this.logger.warn(`[Navigate] Unknown target: ${payload?.target}`);
            }
        });

        // Reset All (Development only)
        if (this.context.extensionMode === vscode.ExtensionMode.Development) {
            const resetAll = new ResetAllCommand(this.context, this.stateManager, this.logger);
            this.registerCommand('demoBuilder.resetAll', () => resetAll.execute());

            // Scoped: reset only AI onboarding state (flags + AI settings).
            // Doesn't touch projects, Adobe auth, or other state — for iterating
            // on the first-run AI launch experience.
            const resetAiOnboarding = new ResetAiOnboardingCommand(
                this.context,
                this.stateManager,
                this.logger,
            );
            this.registerCommand('demoBuilder.resetAiOnboarding', () =>
                resetAiOnboarding.execute(),
            );
        }

        // Diagnostics
        const diagnostics = new DiagnosticsCommand(this.context, this.stateManager, this.logger);
        this.registerCommand('demoBuilder.diagnostics', () => diagnostics.execute());

        // Sign in to Adobe (PL-5). Until now the only doors were the wizard's
        // auth step and an agent calling sign_in — an expired token outside a
        // wizard flow had no human-reachable handle. Checks state FIRST: an
        // already-valid session offers "Sign In Again", a fresh sign-in that renews
        // the same account, rather than silently re-running a login that would
        // succeed without changing anything. It is not the org switch: a new token
        // is not a new org (owner, 2026-11-18). Either way it is the one Sign In
        // (`signInToAdobe`) every screen and the agent run; `fresh` is its parameter.
        this.registerCommand('demoBuilder.signInAdobe', async () => {
            const auth = ServiceLocator.getAuthenticationService();
            const status = await auth.getTokenStatus();
            let fresh = false;
            if (status.isAuthenticated) {
                const minutes = status.expiresInMinutes;
                // A modal with a heading, like every other sign-in question, and no Cancel
                // of our own: VS Code adds one (owner, 2026-10-31).
                const pick = await vscode.window.showInformationMessage(
                    'Already signed in to Adobe',
                    {
                        modal: true,
                        detail: `${
                            // The house formatter, not raw minutes — "~487 min" made
                            // the owner do the arithmetic (first live use, 2026-08-27).
                            typeof minutes === 'number'
                                ? `Your sign-in lasts about ${formatMinutes(minutes)} more. `
                                : ''
                        }Signing in again can also sign you out of DA.live.`,
                    },
                    'Sign In Again',
                );
                if (pick !== 'Sign In Again') return;
                fresh = true;
            }
            const { success: ok } = await signInToAdobe(auth, this.logger, 'person', { fresh });
            // Success is announced by the sign-in itself (extension.ts, onDidSignIn).
            if (!ok) {
                void showPlainWarning(
                    plain('Adobe sign-in did not complete.'),
                );
            }
        });

        // Sign in to DA.live (EDS-9). Reuses the SAME QuickPick flow the rest of
        // the extension drives (org → browser → token) — a second sign-in path
        // would drift, and the drifting one would be whichever nobody watched.
        // Awaited, unlike the agent tool's fire-and-forget: a palette command IS
        // the user, so there is no headless client watching a timeout.
        this.registerCommand('demoBuilder.signInDaLive', async () => {
            const { showDaLiveAuthQuickPick } = await import(
                '@/features/eds/handlers/daLive/daLiveAuthPrompt'
            );
            const result = await showDaLiveAuthQuickPick({
                context: this.context,
                logger: this.logger,
            });
            // Success is announced by the sign-in flow itself (daLiveSignedInMessage). Its reason is
            // already in the log and, when the token was refused, already shown by the flow.
            if (!result.success && !result.cancelled) {
                void showPlainWarning(plain('DA.live sign-in failed.'));
            }
        });

        // Sign in to GitHub. GitHub auth is VS Code's, adopted silently when a
        // GitHub operation runs, so the only doors were the wizard's Storefront
        // step and that adoption — and neither helps when the stored token has
        // gone stale (2026-09-17: a colleague's public demo refused to import
        // because the token behind the window had expired). Same shape as
        // signInAdobe: state first, then an explicit "Sign in again" rather
        // than silently re-running a sign-in that would change nothing.
        this.registerCommand('demoBuilder.signInGitHub', async () => {
            const { getGitHubServices } = await import('@/features/eds/handlers/edsHelpers');
            const { signInToGitHub } = await import('@/features/eds/handlers/edsGitHubHandlers');
            const { tokenService } = getGitHubServices(this.context.secrets);
            // Reading must not delete the credential it reports on.
            const current = await tokenService.validateToken({ clearInvalid: false });
            let force = false;
            if (current.valid) {
                const pick = await vscode.window.showInformationMessage(
                    'Already signed in to GitHub',
                    {
                        modal: true,
                        detail: current.user?.login ? `Signed in as ${current.user.login}.` : undefined,
                    },
                    'Sign In Again',
                );
                if (pick !== 'Sign In Again') return;
                force = true;
            }
            const outcome = await vscode.window.withProgress(
                { location: vscode.ProgressLocation.Notification, title: 'Signing In to GitHub' },
                () => signInToGitHub(tokenService, this.logger, { force }),
            );
            // Success is announced by signInToGitHub itself.
            if ('login' in outcome) return;
            // A cancel is the SC's own choice; only a failure is worth a warning.
            if (!outcome.cancelled) {
                void showPlainWarning(
                    plainLine`GitHub sign-in did not complete: ${outcome.error}.`,
                );
            }
        });

        // Sign out of Adobe (owner, 2026-11-19): the counterpart of Sign In, so an SC can
        // end a session and start again from zero. Clears the local aio token; the
        // browser's Adobe session is left alone. Open screens hear it (onDidSignOut).
        this.registerCommand('demoBuilder.signOutAdobe', async () => {
            const auth = ServiceLocator.getAuthenticationService();
            const status = await auth.getTokenStatus();
            if (!status.isAuthenticated) {
                void vscode.window.showInformationMessage('Not signed in to Adobe.');
                return;
            }
            try {
                await auth.logout();
            } catch {
                void showPlainWarning(plain('Adobe sign-out did not complete.'));
            }
        });

        // Global MCP registration (~/.claude.json) — explicit opt-in. The entry
        // points at the proxy with no pinned socket, so it discovers a running
        // extension window from any cwd (global ops like create_project work
        // without an open project). Per-project .mcp.json remains the default.
        this.registerCommand('demoBuilder.registerGlobalMcp', async () => {
            try {
                const written = await registerGlobalMcp(
                    path.join(this.context.extensionPath, 'dist'),
                );
                this.logger.info(`[MCP] global registration written to ${written.join(', ')}`);
                // Just the files, by the paths an SC recognises: the longer sentence this
                // replaced was cut off in the toast before the second path (2026-10-22).
                const files = written.map((file) => file.replace(os.homedir(), '~')).join(' and ');
                // A success: a ✅ line that goes by itself (owner, 2026-10-15).
                showSuccessInStatusBar(`Registered in ${files}`);
            } catch (error) {
                this.logger.error('[MCP] global registration failed', error as Error);
                void showPlainError(
                    plainLine`Could not register the global MCP entry: ${notYetPlain(
                        error instanceof Error ? error.message : String(error),
                    )}`,
                );
            }
        });

        // Data Installer surface (palette-opened). Deliberately NOT a tab
        // replacement: the datapack catalog is global to the service rather than
        // project-scoped, so browsing it should not close whatever the user was
        // looking at.
        const dataInstaller = new ShowDataInstallerCommand(
            this.context,
            this.stateManager,
            this.logger,
        );
        this.registerCommand('demoBuilder.showDataInstaller', async () => {
            await dataInstaller.execute();
        });
        // The Datapack Library (sidebar, palette): the same screen, no project, no store actions.
        const datapackLibrary = new ShowDataInstallerCommand(this.context, this.stateManager, this.logger, 'library');
        this.registerCommand('demoBuilder.showDatapackLibrary', async () => {
            await datapackLibrary.execute();
        });
        // The Datapacks header's two Clear windows, from the palette (step 06 C5, P6-Q5): the current
        // project's Datapacks opens with the window open, refused without a project with Commerce.
        this.registerCommand('demoBuilder.clearDemoData', async () => {
            await dataInstaller.openClearWindow('project');
        });
        this.registerCommand('demoBuilder.clearCommerceInstance', async () => {
            await dataInstaller.openClearWindow('instance');
        });

        // One-shot storefront name migration (heals pre-`7979493b` storefronts
        // without requiring a destructive reset).
        const migrateStorefrontNames = new MigrateStorefrontNamesCommand(
            this.context,
            this.stateManager,
            this.logger,
        );
        this.registerCommand('demoBuilder.migrateStorefrontNames', () =>
            migrateStorefrontNames.execute(),
        );

        // Set Recommended Zoom (120% for better visibility during demos)
        this.registerCommand('demoBuilder.setRecommendedZoom', async () => {
            const config = vscode.workspace.getConfiguration('window');
            await config.update('zoomLevel', 1, vscode.ConfigurationTarget.Global);
            await this.applyConfiguredZoomLevel(config);
            // Use status bar message for auto-dismiss (3 seconds)
            vscode.window.setStatusBarMessage(
                '$(check) Zoom set to 120% for optimal demo visibility',
                3000,
            );
        });

        // Reset Zoom (back to 100%)
        this.registerCommand('demoBuilder.resetZoom', async () => {
            const config = vscode.workspace.getConfiguration('window');
            await config.update('zoomLevel', 0, vscode.ConfigurationTarget.Global);
            await this.applyConfiguredZoomLevel(config);
            // Use status bar message for auto-dismiss (3 seconds)
            vscode.window.setStatusBarMessage('$(check) Zoom reset to 100%', 3000);
        });

        // Toggle Sidebar (show/hide Demo Builder sidebar)
        this.registerCommand('demoBuilder.toggleSidebar', async () => {
            await vscode.commands.executeCommand('workbench.action.toggleSidebarVisibility');
        });

        // Show Sidebar (explicit show command - used by dashboard button)
        this.registerCommand('demoBuilder.showSidebar', async () => {
            await vscode.commands.executeCommand('workbench.view.extension.demoBuilder');
        });

        // DA.live Bookmarklet Setup (recall the setup page)
        this.registerCommand('demoBuilder.openDaLiveBookmarkletSetup', async () => {
            const bookmarkletUrl = getBookmarkletUrl();
            const setupPageUrl = getBookmarkletSetupPageUrl(bookmarkletUrl);
            await openUrl(setupPageUrl, 'demo-builder-bookmarklet-setup.html');
        });

        // Open Component (reveal in Explorer)
        this.registerCommand('demoBuilder.openComponent', async (...args: unknown[]) => {
            const componentId = args[0] as string;
            let project = args[1] as Project | undefined;

            try {
                // Get project if not provided
                if (!project) {
                    project = await this.stateManager.getCurrentProject();
                }

                if (!project?.componentInstances?.[componentId]) {
                    showPlainError(plainLine`Component ${notYetPlain(componentId)} not found`);
                    return;
                }

                const component = project.componentInstances[componentId];

                if (!component.path) {
                    showPlainError(
                        plainLine`Component ${plainName(component.name)} has no local files`,
                    );
                    return;
                }

                const componentUri = vscode.Uri.file(component.path);

                // Switch to Explorer view
                await vscode.commands.executeCommand('workbench.view.explorer');

                // Reveal in Explorer
                await vscode.commands.executeCommand('revealInExplorer', componentUri);

                // Try to open README.md or package.json for quick reference
                try {
                    const readmePath = path.join(component.path, 'README.md');
                    await fsPromises.access(readmePath);
                    await vscode.commands.executeCommand(
                        'vscode.open',
                        vscode.Uri.file(readmePath),
                    );
                } catch {
                    // No README, try package.json
                    try {
                        const packagePath = path.join(component.path, 'package.json');
                        await fsPromises.access(packagePath);
                        await vscode.commands.executeCommand(
                            'vscode.open',
                            vscode.Uri.file(packagePath),
                        );
                    } catch {
                        // No package.json either, just reveal the folder
                        this.logger.debug(
                            `[OpenComponent] No README or package.json found for ${componentId}`,
                        );
                    }
                }

                this.logger.info(`[OpenComponent] Opened ${component.name} in Explorer`);
            } catch (error) {
                this.logger.error('[OpenComponent] Failed to open component', error as Error);
                // The reason is in the log above.
                showPlainError(plain('Failed to open component.'));
            }
        });
    }

    private registerCommand(command: string, callback: (...args: unknown[]) => unknown): void {
        const disposable = vscode.commands.registerCommand(command, callback);
        this.commands.set(command, disposable);
        this.context.subscriptions.push(disposable);
    }

    /**
     * Make the configured `window.zoomLevel` take effect on the current window.
     *
     * When `window.zoomPerWindow` is on (VS Code's default), Cmd+/Cmd- set a
     * transient per-window zoom that outranks the `zoomLevel` setting, so writing
     * the setting alone does nothing visible. `zoomReset` reverts the window to its
     * configured `zoomLevel`, applying the value we just wrote. In all-windows mode
     * there is no per-window override and `zoomReset` would force 100%, so it is
     * skipped there.
     */
    private async applyConfiguredZoomLevel(config: vscode.WorkspaceConfiguration): Promise<void> {
        const zoomPerWindow = config.get<boolean>('zoomPerWindow') ?? true;
        if (zoomPerWindow) {
            await vscode.commands.executeCommand('workbench.action.zoomReset');
        }
    }

    public dispose(): void {
        this.commands.forEach((disposable) => disposable.dispose());
        this.commands.clear();
    }
}

/**
 * What `demoBuilder.showProjectsList` was asked to open on the list: the Updates modal (Check
 * for Updates, PL-80). Anything else is ignored.
 */
function projectsListOptionsOf(options: unknown): { showUpdates: boolean } {
    return { showUpdates: isRecord(options) && options.showUpdates === true };
}
