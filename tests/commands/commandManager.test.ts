/**
 * CommandManager Tests
 *
 * Tests command registration and panel disposal logic.
 *
 * Target Coverage: 75%+
 */

import { CommandManager } from '@/commands/commandManager';
import * as vscode from 'vscode';
import { StateManager } from '@/core/state/stateManager';
import type { Logger } from '@/types/logger';
import { ProjectDashboardWebviewCommand } from '@/features/dashboard/commands/showDashboard';
import { ConfigureProjectWebviewCommand } from '@/features/dashboard/commands/configure';
import { ShowProjectsListCommand } from '@/features/projects-dashboard/commands/showProjectsList';
import { createMockLogger } from '../helpers/loggerFake';
import { createMockExtensionContext } from '../helpers/extensionContextFake';

/*
 * These reaches deliberately do NOT use the shared `internals()` helper: they sit
 * inside `jest.mock` FACTORIES, which babel hoists above this module's imports, so
 * calling an imported function there fails with "Cannot access before
 * initialization". A local named cast is hoisting-safe and still names its target.
 */
// Mock VS Code API

// The sign-in commands (PL-5 / EDS-9). The locator hands back a controllable
// auth service; the DA.live QuickPick is a spy so the command's delegation —
// not the flow itself — is what these tests pin.
const mockGetTokenStatus = jest.fn();
const mockLogin = jest.fn();
const mockLoginAndRestore = jest.fn();
const mockLogout = jest.fn();
jest.mock('@/core/di/serviceLocator', () => ({
    ServiceLocator: {
        isSidebarInitialized: jest.fn(() => false),
        getSidebarProvider: jest.fn(),
        getAuthenticationService: jest.fn(() => ({
            getTokenStatus: mockGetTokenStatus,
            login: mockLogin,
            loginAndRestoreProjectContext: mockLoginAndRestore,
            logout: mockLogout,
        })),
    },
}));
const mockDaLivePick = jest.fn();
jest.mock('@/features/eds/handlers/daLive/daLiveAuthPrompt', () => ({
    showDaLiveAuthQuickPick: (...a: unknown[]) => mockDaLivePick(...a),
}));

// Mock all command classes with proper implementations
jest.mock('@/features/projects-dashboard/commands/showProjectsList', () => {
    const MockShowProjectsListCommand = jest.fn().mockImplementation(function (this: any) {
        this.execute = jest.fn().mockResolvedValue(undefined);
    });
    (MockShowProjectsListCommand as unknown as { disposeActivePanel: jest.Mock }).disposeActivePanel = jest.fn();

    return {
        ShowProjectsListCommand: MockShowProjectsListCommand,
    };
});
jest.mock('@/features/project-creation/commands/createProject');
jest.mock('@/features/dashboard/commands/showDashboard');
jest.mock('@/features/dashboard/commands/configure', () => {
    const MockConfigureProjectWebviewCommand = jest.fn().mockImplementation(function (this: any) {
        this.execute = jest.fn().mockResolvedValue(undefined);
    });
    (MockConfigureProjectWebviewCommand as unknown as { disposeActivePanel: jest.Mock }).disposeActivePanel = jest.fn();

    return {
        ConfigureProjectWebviewCommand: MockConfigureProjectWebviewCommand,
    };
});
jest.mock('@/features/dashboard/commands/openAi', () => {
    const MockShowAiCommand = jest.fn().mockImplementation(function (this: any) {
        this.execute = jest.fn().mockResolvedValue(undefined);
    });
    (MockShowAiCommand as unknown as { disposeActivePanel: jest.Mock }).disposeActivePanel = jest.fn();

    return {
        ShowAiCommand: MockShowAiCommand,
    };
});
jest.mock('@/commands/showPromptsPicker', () => {
    const MockShowPromptsPickerCommand = jest.fn().mockImplementation(function (this: any) {
        this.execute = jest.fn().mockResolvedValue(undefined);
    });
    return { ShowPromptsPickerCommand: MockShowPromptsPickerCommand };
});
jest.mock('@/commands/openInClaude', () => {
    const MockOpenInClaudeCommand = jest.fn().mockImplementation(function (this: any) {
        this.execute = jest.fn().mockResolvedValue(undefined);
    });
    return { OpenInClaudeCommand: MockOpenInClaudeCommand };
});
jest.mock('@/commands/configure');
jest.mock('@/commands/diagnostics');
jest.mock('@/commands/ResetAllCommand');
jest.mock('@/features/lifecycle/commands/viewStatus');
jest.mock('@/features/lifecycle/commands/startDemo');
jest.mock('@/features/lifecycle/commands/stopDemo');
jest.mock('@/features/mesh/commands/deployMesh');
jest.mock('@/features/updates/commands/checkUpdates');
jest.mock('@/core/utils/browserUtils', () => ({
    openUrl: jest.fn().mockResolvedValue(undefined),
}));
jest.mock('@/features/eds/ui/helpers/bookmarkletSetupPage', () => ({
    getBookmarkletSetupPageUrl: jest.fn().mockReturnValue('http://setup-page'),
}));
jest.mock('@/features/eds/utils/daLiveTokenBookmarklet', () => ({
    getBookmarkletUrl: jest.fn().mockReturnValue('javascript:void(0)'),
}));

// Mock StateManager, Logger

describe('CommandManager', () => {
    let commandManager: CommandManager;
    let mockContext: vscode.ExtensionContext;
    let mockStateManager: StateManager;
    let mockLogger: Logger;
    let mockDisposable: vscode.Disposable;

    beforeEach(() => {
        jest.clearAllMocks();

        // Create mock context
        mockContext = createMockExtensionContext();

        // Create mock dependencies
        mockStateManager = new StateManager(mockContext);
        mockLogger = createMockLogger() as Logger;

        // Mock disposable
        mockDisposable = {
            dispose: jest.fn(),
        };

        // Mock vscode.commands.registerCommand
        (vscode.commands.registerCommand as jest.Mock) = jest.fn().mockReturnValue(mockDisposable);

        // Create command manager
        commandManager = new CommandManager(mockContext, mockStateManager, mockLogger);
    });

    describe('Command Registration', () => {
        it('should register showProjectsList command', () => {
            commandManager.registerCommands();

            // Verify ShowProjectsListCommand was instantiated
            expect(ShowProjectsListCommand).toHaveBeenCalledWith(
                mockContext,
                mockStateManager,
                mockLogger
            );

            // Verify command was registered
            expect(vscode.commands.registerCommand).toHaveBeenCalledWith(
                'demoBuilder.showProjectsList',
                expect.any(Function)
            );
        });

        it('should register all 42 commands (resetAll only in dev mode)', () => {
            commandManager.registerCommands();

            // 34 → 37: `signInAdobe` (PL-5), `signInDaLive` (EDS-9) and
            // `signInGitHub` (2026-09-17), the command-palette doors to re-auth —
            // until each, an expired token outside a wizard flow had no
            // human-reachable handle. GitHub's was the last one missing, and a
            // stale GitHub token refused a colleague's public demo.
            // 37 → 36: `deleteProject` removed (PL-64) — nothing called it; the
            // card menu and `delete_project` go through projectDeletionService.
            // resetAll stays excluded, dev mode only.
            // 37 since EDS-13f added demoBuilder.storefrontReport.
            // 38 since AI-4b added demoBuilder.pickAiChat.
            // 37 since EDS-64 removed demoBuilder.storefrontReport: Diagnostics and the
            // get_storefront_report tool carry what it said (owner, 2026-10-23).
            // 38 since demoBuilder.showDatapackLibrary: the Datapack Library, from the sidebar
            // and the palette, beside a project's Datapacks (owner, 2026-11-07).
            // 40 since demoBuilder.clearDemoData and demoBuilder.clearCommerceInstance: the
            // Command Palette's doors to the Datapacks header's two Clear windows (step 06 C5, P6-Q5).
            // 41 since demoBuilder.signOutAdobe: Sign In's counterpart (owner, 2026-11-19).
            // 42 since demoBuilder.unregisterGlobalMcp: the undo of registerGlobalMcp (AI-84).
            expect(vscode.commands.registerCommand).toHaveBeenCalledTimes(42);

            // Verify all commands are registered (in order of registration)
            const expectedCommands = [
                'demoBuilder.showProjectsList',
                'demoBuilder.createProject',
                'demoBuilder.showProjectDashboard',
                // The dedicated integrations surface, opened from the dashboard's
                // summary tile (registered right after the dashboard it replaces
                // the grid section of).
                'demoBuilder.showIntegrations',
                'demoBuilder.showDataInstaller',
                'demoBuilder.showDatapackLibrary',
                'demoBuilder.clearDemoData',
                'demoBuilder.clearCommerceInstance',
                'demoBuilder.loadProject',
                'demoBuilder.startDemo',
                'demoBuilder.stopDemo',
                'demoBuilder.viewStatus',
                'demoBuilder.configure',
                'demoBuilder.configureProject',
                'demoBuilder.navigate',
                'demoBuilder.deployMesh',
                'demoBuilder.syncStorefront',
                'demoBuilder.refreshBlockLibrary',
                'demoBuilder.manageSiteAccess',
                'demoBuilder.repairSiteConfiguration',
                'demoBuilder.checkForUpdates',
                'demoBuilder.openInClaude',
                'demoBuilder.openAi',
                // Registered between openAi and openAiExperience — see
                // commandManager.registerCommands().
                        'demoBuilder.openAiExperience',
                'demoBuilder.newAiChat',
                'demoBuilder.pickAiChat',
                'demoBuilder.showPromptsPicker',
                'demoBuilder.openModernizationAgent',
                'demoBuilder.diagnostics',
            'demoBuilder.signInAdobe',
            'demoBuilder.signInDaLive',
            'demoBuilder.signInGitHub',
                'demoBuilder.signOutAdobe',
                'demoBuilder.registerGlobalMcp',
                'demoBuilder.unregisterGlobalMcp',
                'demoBuilder.migrateStorefrontNames',
                'demoBuilder.setRecommendedZoom',
                'demoBuilder.resetZoom',
                'demoBuilder.toggleSidebar',
                'demoBuilder.showSidebar',
                'demoBuilder.openDaLiveBookmarkletSetup',
                'demoBuilder.openComponent',
                // Note: resetAll not included - only registers in Development mode
            ];

            expectedCommands.forEach((commandId) => {
                expect(vscode.commands.registerCommand).toHaveBeenCalledWith(
                    commandId,
                    expect.any(Function)
                );
            });
        });

        it('should register demoBuilder.openAi command', () => {
            commandManager.registerCommands();

            expect(vscode.commands.registerCommand).toHaveBeenCalledWith(
                'demoBuilder.openAi',
                expect.any(Function)
            );
        });

        it('invokes ShowAiCommand.execute (the prompt library) with no arg', async () => {
            commandManager.registerCommands();

            const openAiHandler = (vscode.commands.registerCommand as jest.Mock).mock.calls.find(
                (call) => call[0] === 'demoBuilder.openAi'
            )?.[1];
            expect(openAiHandler).toBeDefined();

            const ShowAiCmd = require('@/features/dashboard/commands/openAi').ShowAiCommand;
            const aiInstance = ShowAiCmd.mock.instances[0];
            aiInstance.execute.mockClear();

            await openAiHandler();

            expect(aiInstance.execute).toHaveBeenCalledWith();
        });
    });

    describe('Zoom commands', () => {
        let mockConfig: { update: jest.Mock; get: jest.Mock };

        /**
         * Stub `getConfiguration('window')` with both `update` (the zoom write)
         * and `get` (the `zoomPerWindow` read the fix branches on).
         */
        const setupConfig = (zoomPerWindow: boolean | undefined): void => {
            mockConfig = {
                update: jest.fn().mockResolvedValue(undefined),
                get: jest.fn().mockReturnValue(zoomPerWindow),
            };
            (vscode.workspace.getConfiguration as jest.Mock).mockReturnValue(mockConfig);
        };

        describe('sign-in commands (PL-5 / EDS-9)', () => {
            const handlerFor = (commandId: string): ((...a: unknown[]) => Promise<void>) => {
                commandManager.registerCommands();
                const h = (vscode.commands.registerCommand as jest.Mock).mock.calls.find(
                    (call) => call[0] === commandId
                )?.[1];
                expect(h).toBeDefined();
                return h;
            };

            beforeEach(() => {
                mockGetTokenStatus.mockReset();
                mockLogin.mockReset().mockResolvedValue(true);
                mockLoginAndRestore.mockReset().mockResolvedValue(true);
                mockDaLivePick.mockReset().mockResolvedValue({ success: true });
                // The Sign In runs behind the browser notice, which hands the task a cancel token.
                (vscode.window.withProgress as jest.Mock).mockImplementation(
                    async (_o: unknown, fn: (p: unknown, t: unknown) => Promise<unknown>) =>
                        fn({ report: jest.fn() }, { onCancellationRequested: jest.fn() })
                );
            });

            it('signInAdobe runs the one Sign In (never forced) when not signed in', async () => {
                mockGetTokenStatus.mockResolvedValue({ isAuthenticated: false });

                await handlerFor('demoBuilder.signInAdobe')();

                expect(mockLogin).toHaveBeenCalledWith();
                expect(mockLoginAndRestore).not.toHaveBeenCalled();
            });

            it('signInAdobe offers a fresh sign-in when already signed in', async () => {
                // "Sign In Again" renews the same account: a forced sign-in through the
                // one Sign In, not the org switch (owner, 2026-11-18: "just because I
                // want to sign in again doesn't mean I want to switch the org"). An
                // un-forced login on a valid session succeeds without changing anything,
                // which is the silent no-op this branch exists to avoid.
                mockGetTokenStatus.mockResolvedValue({
                    isAuthenticated: true,
                    expiresInMinutes: 420,
                });
                (vscode.window.showInformationMessage as jest.Mock).mockResolvedValue(
                    'Sign In Again'
                );

                await handlerFor('demoBuilder.signInAdobe')();

                expect(mockLogin).toHaveBeenCalledWith(true);
                expect(mockLoginAndRestore).not.toHaveBeenCalled();
                expect((vscode.window.withProgress as jest.Mock).mock.calls[0][0].title).toBe(
                    'Signing In to Adobe in Your Browser'
                );
                // Humanized, not raw: 420 minutes reads "7h", because "~420 min"
                // makes the reader do the arithmetic (owner, first live use).
                expect(
                    (vscode.window.showInformationMessage as jest.Mock).mock.calls[0][1].detail
                ).toContain('7h');
            });

            it('signInAdobe does nothing when the user declines the re-login', async () => {
                mockGetTokenStatus.mockResolvedValue({ isAuthenticated: true });
                (vscode.window.showInformationMessage as jest.Mock).mockResolvedValue(undefined);

                await handlerFor('demoBuilder.signInAdobe')();

                expect(mockLogin).not.toHaveBeenCalled();
                expect(mockLoginAndRestore).not.toHaveBeenCalled();
            });

            it('signOutAdobe signs out when signed in', async () => {
                mockGetTokenStatus.mockResolvedValue({ isAuthenticated: true });
                mockLogout.mockReset().mockResolvedValue(undefined);

                await handlerFor('demoBuilder.signOutAdobe')();

                expect(mockLogout).toHaveBeenCalledTimes(1);
                // Only the green check says it (extension.ts, onDidSignOut): no notification
                // as well (owner, 2026-11-19).
                expect(vscode.window.showInformationMessage).not.toHaveBeenCalled();
                expect(vscode.window.showWarningMessage).not.toHaveBeenCalled();
            });

            it('signOutAdobe says so, and signs nothing out, when not signed in', async () => {
                mockGetTokenStatus.mockResolvedValue({ isAuthenticated: false });
                mockLogout.mockReset();

                await handlerFor('demoBuilder.signOutAdobe')();

                expect(mockLogout).not.toHaveBeenCalled();
                expect(vscode.window.showInformationMessage).toHaveBeenCalledWith(
                    'Not signed in to Adobe.'
                );
            });

            it('signOutAdobe warns when the sign-out fails', async () => {
                mockGetTokenStatus.mockResolvedValue({ isAuthenticated: true });
                mockLogout.mockReset().mockRejectedValue(new Error('aio failed'));

                await handlerFor('demoBuilder.signOutAdobe')();

                expect(vscode.window.showWarningMessage).toHaveBeenCalledWith(
                    'Adobe sign-out did not complete.'
                );
            });

            it('signInDaLive delegates to the ONE shared QuickPick flow', async () => {
                await handlerFor('demoBuilder.signInDaLive')();

                expect(mockDaLivePick).toHaveBeenCalledTimes(1);
            });
        });

        const invokeZoomCommand = async (commandId: string): Promise<void> => {
            commandManager.registerCommands();
            const handler = (vscode.commands.registerCommand as jest.Mock).mock.calls.find(
                (call) => call[0] === commandId
            )?.[1];
            expect(handler).toBeDefined();
            await handler();
        };

        describe('demoBuilder.setRecommendedZoom', () => {
            it('sets window.zoomLevel to 1 (120%) globally', async () => {
                setupConfig(true);

                await invokeZoomCommand('demoBuilder.setRecommendedZoom');

                expect(mockConfig.update).toHaveBeenCalledWith(
                    'zoomLevel',
                    1,
                    vscode.ConfigurationTarget.Global
                );
            });

            it('clears the per-window zoom override via zoomReset when zoomPerWindow is on', async () => {
                // A transient Cmd+/Cmd- override outranks the zoomLevel setting; the
                // command must reset the window so the new level takes effect.
                setupConfig(true);

                await invokeZoomCommand('demoBuilder.setRecommendedZoom');

                expect(vscode.commands.executeCommand).toHaveBeenCalledWith(
                    'workbench.action.zoomReset'
                );
            });

            it('does NOT call zoomReset when zoomPerWindow is off (all-windows mode)', async () => {
                // In all-windows mode there is no per-window override, and zoomReset
                // would force 100%, clobbering the 120% we just set.
                setupConfig(false);

                await invokeZoomCommand('demoBuilder.setRecommendedZoom');

                expect(vscode.commands.executeCommand).not.toHaveBeenCalledWith(
                    'workbench.action.zoomReset'
                );
            });

            it('defaults to per-window behavior when zoomPerWindow is unset', async () => {
                // window.zoomPerWindow defaults to true in VS Code.
                setupConfig(undefined);

                await invokeZoomCommand('demoBuilder.setRecommendedZoom');

                expect(vscode.commands.executeCommand).toHaveBeenCalledWith(
                    'workbench.action.zoomReset'
                );
            });
        });

        describe('demoBuilder.resetZoom', () => {
            it('sets window.zoomLevel to 0 (100%) globally', async () => {
                setupConfig(true);

                await invokeZoomCommand('demoBuilder.resetZoom');

                expect(mockConfig.update).toHaveBeenCalledWith(
                    'zoomLevel',
                    0,
                    vscode.ConfigurationTarget.Global
                );
            });

            it('clears the per-window zoom override via zoomReset when zoomPerWindow is on', async () => {
                setupConfig(true);

                await invokeZoomCommand('demoBuilder.resetZoom');

                expect(vscode.commands.executeCommand).toHaveBeenCalledWith(
                    'workbench.action.zoomReset'
                );
            });

            it('does NOT call zoomReset when zoomPerWindow is off (all-windows mode)', async () => {
                setupConfig(false);

                await invokeZoomCommand('demoBuilder.resetZoom');

                expect(vscode.commands.executeCommand).not.toHaveBeenCalledWith(
                    'workbench.action.zoomReset'
                );
            });
        });
    });

    describe('Navigate Routing', () => {
        it('should route the ai target to demoBuilder.openAiExperience (chat-first)', async () => {
            commandManager.registerCommands();

            const navigateHandler = (vscode.commands.registerCommand as jest.Mock).mock.calls.find(
                (call) => call[0] === 'demoBuilder.navigate'
            )?.[1];
            expect(navigateHandler).toBeDefined();

            (vscode.commands.executeCommand as jest.Mock).mockClear();

            await navigateHandler({ target: 'ai' });

            // Chat-first: navigate('ai') opens the AI experience directly.
            // The prompt manager (openAi) stays reachable via the prompt picker's
            // "Manage prompts…" row.
            expect(vscode.commands.executeCommand).toHaveBeenCalledWith(
                'demoBuilder.openAiExperience'
            );
        });

        it('should warn on unknown target (legacy ai-setup is no longer routed)', async () => {
            commandManager.registerCommands();

            const navigateHandler = (vscode.commands.registerCommand as jest.Mock).mock.calls.find(
                (call) => call[0] === 'demoBuilder.navigate'
            )?.[1];
            expect(navigateHandler).toBeDefined();

            const ConfigureCmd =
                require('@/features/dashboard/commands/configure').ConfigureProjectWebviewCommand;
            const ShowAiCmd = require('@/features/dashboard/commands/openAi').ShowAiCommand;

            const configureInstance = ConfigureCmd.mock.instances[0];
            const aiInstance = ShowAiCmd.mock.instances[0];
            configureInstance.execute.mockClear();
            aiInstance.execute.mockClear();

            await navigateHandler({ target: 'ai-setup' });

            // The legacy 'ai-setup' route was removed — neither command runs.
            expect(configureInstance.execute).not.toHaveBeenCalled();
            expect(aiInstance.execute).not.toHaveBeenCalled();
        });
    });

    describe('Projects List Command Disposal', () => {
        beforeEach(() => {
            // Mock static disposeActivePanel methods
            (ProjectDashboardWebviewCommand.disposeActivePanel as jest.Mock) = jest.fn();
            (ConfigureProjectWebviewCommand.disposeActivePanel as jest.Mock) = jest.fn();
        });

        it('should dispose dashboard and configure panels when showing projects list', async () => {
            commandManager.registerCommands();

            // Get the showProjectsList command handler
            const projectsListHandler = (
                vscode.commands.registerCommand as jest.Mock
            ).mock.calls.find((call) => call[0] === 'demoBuilder.showProjectsList')?.[1];

            expect(projectsListHandler).toBeDefined();

            // Execute showProjectsList command
            await projectsListHandler();

            // Verify panels were disposed
            expect(ProjectDashboardWebviewCommand.disposeActivePanel).toHaveBeenCalled();
            expect(ConfigureProjectWebviewCommand.disposeActivePanel).toHaveBeenCalled();
        });
    });

    describe('Command Manager Initialization', () => {
        it('should store all dependencies', () => {
            expect(commandManager).toHaveProperty('context');
            expect(commandManager).toHaveProperty('stateManager');
            expect(commandManager).toHaveProperty('logger');
        });

        it('should initialize empty commands map', () => {
            // Commands map should exist (private field)
            expect(commandManager).toBeDefined();
        });

        it('should expose createProjectWebview property', () => {
            commandManager.registerCommands();
            expect(commandManager.createProjectWebview).toBeDefined();
        });
    });
});
