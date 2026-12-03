import * as fs from 'fs';
import * as path from 'path';
import * as vscode from 'vscode';
import { BaseCommand } from '@/core/base/baseCommand';
import { BaseWebviewCommand } from '@/core/base/baseWebviewCommand';
import { ServiceLocator } from '@/core/di/serviceLocator';
import { DEFAULT_SHELL } from '@/core/shell/defaultShell';
import { demoBuilderNode } from '@/core/shell/demoBuilderNode';
import { fnmTerminalCommand } from '@/core/shell/nodeFolder';
import { ProcessCleanup } from '@/core/shell/processCleanup';
import { updateFrontendState } from '@/core/state/frontendEnvDrift';
import { ExecutionLock } from '@/core/utils/executionLock';
import { plain, plainLine, plainName } from '@/core/utils/plainText';
import { sleep } from '@/core/utils/sleep';
import { TIMEOUTS } from '@/core/utils/timeoutConfig';
import { validateNodeVersion } from '@/core/validation/validators/NodeVersionValidator';
import { showPlainWarning } from '@/core/vscode/plainNotice';
import { getComponentIds, getComponentInstancesByType, getComponentInstanceValues } from '@/types/typeGuards';
import type { DemoStateChangedPayload } from '@/types/webviewPayloads';

/**
 * Command to start the demo frontend server
 *
 * Features:
 * - Validates project and frontend component exist
 * - Checks port availability before starting
 * - Resolves port conflicts using ProcessCleanup (event-driven, no hardcoded delays)
 * - Waits for demo to actually start (polls until port is in use)
 * - Graceful timeout handling (30 seconds) with user warning
 * - State updates reflect actual process state, not just "commands were sent"
 * - Execution lock prevents duplicate concurrent execution
 */
export class StartDemoCommand extends BaseCommand {
    /** ProcessCleanup instance for event-driven process termination */
    private _processCleanup: ProcessCleanup | null = null;

    /** Execution lock to prevent duplicate concurrent execution */
    private static lock = new ExecutionLock('StartDemo');

    /** Maximum time to wait for demo to start */
    private readonly STARTUP_TIMEOUT = TIMEOUTS.NORMAL;

    /** Interval between port availability checks */
    private readonly PORT_CHECK_INTERVAL = TIMEOUTS.POLL.INTERVAL;

    /**
     * Get ProcessCleanup instance (lazy initialization)
     */
    private get processCleanup(): ProcessCleanup {
        if (!this._processCleanup) {
            this._processCleanup = new ProcessCleanup({ gracefulTimeout: TIMEOUTS.PROCESS_GRACEFUL_SHUTDOWN });
        }
        return this._processCleanup;
    }

    /**
     * Wait for port to be in use (demo started)
     *
     * Polls isPortAvailable until port is detected in use,
     * indicating the demo server has started listening.
     *
     * @param port Port to check
     * @param timeoutMs Maximum time to wait (default: STARTUP_TIMEOUT)
     * @returns true if port is in use (demo started), false if timeout
     */
    private async waitForPortInUse(port: number, timeoutMs: number = this.STARTUP_TIMEOUT): Promise<boolean> {
        const commandManager = ServiceLocator.getCommandExecutor();
        const startTime = Date.now();

        while (Date.now() - startTime < timeoutMs) {
            const available = await commandManager.isPortAvailable(port);
            if (!available) {
                // Port is in use = demo started
                this.logger.debug(`[Start Demo] Demo started on port ${port} after ${Date.now() - startTime}ms`);
                return true;
            }
            await sleep(this.PORT_CHECK_INTERVAL);
        }

        // Timeout - port never became in use
        this.logger.warn(`[Start Demo] Timeout waiting for port ${port} to be in use after ${timeoutMs}ms`);
        return false;
    }

    /**
     * Kill process on port using ProcessCleanup (event-driven)
     *
     * Uses lsof to find the process PID(s), then ProcessCleanup.killProcessTree
     * for reliable, event-driven process termination. Handles multiple processes
     * on same port and verifies port is actually free after killing.
     *
     * @param port Port number to find and kill process
     * @returns true if port is now free, false otherwise
     * @throws Error if ProcessCleanup fails (e.g., EPERM)
     */
    private async killProcessOnPort(port: number): Promise<boolean> {
        const commandManager = ServiceLocator.getCommandExecutor();

        // Find PID(s) using lsof - may return multiple PIDs
        const result = await commandManager.execute(`lsof -ti:${port}`, {
            timeout: TIMEOUTS.QUICK,
            configureTelemetry: false,
            useNodeVersion: null,
            enhancePath: false,
            shell: DEFAULT_SHELL,
        });

        if (result.code !== 0 || !result.stdout.trim()) {
            this.logger.debug(`[Start Demo] No process found on port ${port}`);
            return false;
        }

        // Parse all PIDs (there may be multiple processes on the same port).
        // No trimming: parseInt ignores surrounding whitespace and the filter
        // drops the NaN a blank line parses to — a mutation run showed both
        // trims here were unobservable.
        const pids = result.stdout.split('\n')
            .map(line => parseInt(line, 10))
            .filter(pid => !isNaN(pid) && pid > 0);

        if (pids.length === 0) {
            this.logger.warn(`[Start Demo] Invalid PID(s) from lsof: ${result.stdout}`);
            return false;
        }

        this.logger.debug(`[Start Demo] Found ${pids.length} process(es) on port ${port}: ${pids.join(', ')}`);

        // Kill all processes on the port
        for (const pid of pids) {
            this.logger.debug(`[Start Demo] Killing process tree for PID ${pid}`);
            try {
                await this.processCleanup.killProcessTree(pid, 'SIGTERM');
                this.logger.debug(`[Start Demo] Process ${pid} terminated`);
            } catch (error) {
                this.logger.warn(`[Start Demo] Failed to kill PID ${pid}:`, error as Error);
                // Continue trying to kill other processes
            }
        }

        // Verify port is actually free now (wait up to 2 seconds)
        const maxWait = TIMEOUTS.POLL.MAX;
        const checkInterval = TIMEOUTS.POLL.PROCESS_CHECK;
        const startTime = Date.now();

        while (Date.now() - startTime < maxWait) {
            const portFree = await commandManager.isPortAvailable(port);
            if (portFree) {
                this.logger.debug(`[Start Demo] Port ${port} is now free`);
                return true;
            }
            await sleep(checkInterval);
        }

        // Port still not free after waiting
        this.logger.warn(`[Start Demo] Port ${port} still in use after killing processes`);
        return false;
    }
    public async execute(projectPath?: unknown): Promise<void> {
        // The project a screen or agent named, else the current one (AI-15).
        const state = this.stateFor(projectPath);
        // Never two starts. The caller hears when the one in progress ends: what it then answers is true.
        // So no notice in here is awaited: it would end only when the SC closes it.
        if (StartDemoCommand.lock.isLocked()) {
            this.logger.debug('[Start Demo] Already in progress');
            return StartDemoCommand.lock.whenFree(this.STARTUP_TIMEOUT);
        }

        await StartDemoCommand.lock.run(async () => {
            try {
            const project = await state.getCurrentProject();
            if (!project) {
                await this.showWarning(plain('No project found. Create a project first.'));
                const create = await vscode.window.showInformationMessage(
                    'No Demo Builder project found.',
                    'Create Project',
                    'Cancel',
                );
                if (create === 'Create Project') {
                    await vscode.commands.executeCommand('demoBuilder.createProject');
                }
                return;
            }

            // Check if demo is already running
            if (project.status === 'running') {
                void this.showInfo('Demo is already running');
                return;
            }

            // Pre-flight check: port availability (outside progress to allow user interaction)
            const commandManager = ServiceLocator.getCommandExecutor();
            // Find frontend component dynamically by type (not hardcoded ID)
            const frontendComponent = getComponentInstancesByType(project, 'frontend')[0];
            
            // Get port: use component's configured port, fallback to extension setting, then 3000
            const defaultPort = vscode.workspace.getConfiguration('demoBuilder').get<number>('defaultPort', 3000);
            const port = frontendComponent?.port || defaultPort;

            // SECURITY: Validate port number to prevent command injection
            // Port must be a number between 1 and 65535
            if (!Number.isInteger(port) || port < 1 || port > 65535) {
                this.logger.error(`[Start Demo] Invalid port number: ${port}`);
                void this.showError(
                    plainLine`Invalid port number: ${plainName(String(port))}. Must be between 1 and 65535.`,
                );
                return;
            }

            const portAvailable = await commandManager.isPortAvailable(port);
            if (!portAvailable) {
                // Find out what's running on the port
                let processInfo = 'Unknown process';
                try {
                    // SECURITY: port is validated above as a valid integer
                    const result = await commandManager.execute(`lsof -i:${port}`, {
                        timeout: TIMEOUTS.QUICK,
                        configureTelemetry: false,
                        useNodeVersion: null,
                        enhancePath: false,
                        shell: DEFAULT_SHELL,  // Required for command syntax
                    });
                    
                    if (result.code === 0 && result.stdout) {
                        // Parse lsof output (skip header line, take first process line)
                        const lines = result.stdout.trim().split('\n');
                        if (lines.length > 1) {
                            const processLine = lines[1].trim();
                            const parts = processLine.split(/\s+/);
                            const processName = parts[0] || 'Unknown';
                            const pid = parts[1] || 'Unknown';
                            processInfo = `${processName} (PID: ${pid})`;
                        }
                    }
                } catch (error) {
                    this.logger.warn(`[Start Demo] Could not identify process on port ${port}:`, error as Error);
                }
                
                this.logger.warn(`[Start Demo] Port ${port} is in use by: ${processInfo}`);
                
                // Ask user if they want to stop the process
                const action = await showPlainWarning(
                    plainLine`Port ${plainName(String(port))} in use by ${plainName(processInfo)}. Stop it and start demo?`,
                    'Stop & Start',
                    'Cancel',
                );
                
                if (action !== 'Stop & Start') {
                    this.logger.debug('[Start Demo] User cancelled demo start due to port conflict');
                    return;
                }

                // Kill the process using ProcessCleanup (event-driven, no hardcoded delay)
                this.logger.debug(`[Start Demo] Stopping process on port ${port}`);
                try {
                    const portFreed = await this.killProcessOnPort(port);
                    if (!portFreed) {
                        this.logger.error(`[Start Demo] Could not free port ${port}`);
                        void this.showError(
                            plainLine`Could not stop process on port ${plainName(String(port))}. Try stopping it manually.`,
                        );
                        return;
                    }
                    this.logger.info('[Start Demo] Process stopped successfully');
                } catch (error) {
                    this.logger.error('[Start Demo] Failed to stop process:', error as Error);
                    void this.showError(
                        plainLine`Failed to stop process on port ${plainName(String(port))}. Try stopping it manually.`,
                    );
                    return;
                }
            }

            await this.withProgress('Starting demo', async (progress) => {
                // Validate frontend component
                if (!frontendComponent?.path) {
                    const debugInfo = JSON.stringify({
                        hasComponentInstances: !!project.componentInstances,
                        componentKeys: getComponentIds(project.componentInstances),
                        frontendComponent: frontendComponent,
                    });
                    this.logger.error(`[Start Demo] Frontend component not found: ${debugInfo}`);
                    void this.showError(plain('Frontend component not found or path not set'));
                    return;
                }
                
                const frontendPath = frontendComponent.path;
                // Extract nodeVersion from metadata with proper type coercion
                const rawNodeVersion = frontendComponent.metadata?.nodeVersion;
                const nodeVersion = typeof rawNodeVersion === 'string' ? rawNodeVersion : demoBuilderNode();

                // SECURITY: Validate nodeVersion before using in terminal command
                // Prevents command injection (CWE-77) if project state is corrupted
                try {
                    validateNodeVersion(nodeVersion);
                } catch {
                    this.logger.error(`[Start Demo] Invalid Node version: ${nodeVersion}`);
                    void this.showError(
                        plainLine`Invalid Node version "${plainName(String(nodeVersion))}". Must be a number like 18, 20, or semver like 20.11.0`,
                    );
                    return;
                }

                this.logger.debug(`[Start Demo] Starting demo in: ${frontendPath}`);
                this.logger.debug(`[Start Demo] Using Node ${nodeVersion}`);
                
                // Set status to 'starting' immediately
                project.status = 'starting';
                frontendComponent.status = 'starting';
                frontendComponent.port = port;
                await state.saveProject(project);

                // Create project-specific terminal name (allows us to identify which project is running)
                const terminalName = `${project.name} - Frontend`;
                const terminal = this.createTerminal(terminalName);
                
                // Navigate to frontend directory and start
                terminal.sendText(`cd "${frontendPath}"`);
                terminal.sendText(fnmTerminalCommand(nodeVersion, 'npm run dev'));

                // Wait for demo to actually start (poll until port is in use)
                const started = await this.waitForPortInUse(port);

                if (!started) {
                    // Timeout - demo didn't start within expected time
                    this.logger.warn('[Start Demo] Demo startup timed out - port not in use');
                    void this.showWarning(plain('Demo startup timed out. Check the terminal for errors.'));
                    // Status remains 'starting' - user can check terminal
                    return;
                }

                // Demo started successfully - update status to 'running'
                frontendComponent.status = 'running';
                project.status = 'running';

                // Capture frontend env vars for change detection
                updateFrontendState(project);

                await state.saveProject(project);
                
                // Notify extension to suppress env change notifications during startup
                await vscode.commands.executeCommand('demoBuilder._internal.demoStarted');
                
                // Initialize file hashes for change detection (capture baseline state)
                // Find all .env files in component directories
                const envFiles: string[] = [];

                // Collect .env files from all component instances
                // SOP §4: Using helper instead of inline Object.values
                for (const componentInstance of getComponentInstanceValues(project)) {
                    if (componentInstance.path) {
                        const componentPath = componentInstance.path;
                        const envPath = path.join(componentPath, '.env');
                        const envLocalPath = path.join(componentPath, '.env.local');

                        // Check if files exist using static fs import
                        try {
                            await fs.promises.access(envPath);
                            envFiles.push(envPath);
                        } catch {
                            // File doesn't exist
                        }

                        try {
                            await fs.promises.access(envLocalPath);
                            envFiles.push(envLocalPath);
                        } catch {
                            // File doesn't exist
                        }
                    }
                }
                
                if (envFiles.length > 0) {
                    await vscode.commands.executeCommand('demoBuilder._internal.initializeFileHashes', envFiles);
                }

                // Notify Projects Dashboard if it's open (so card status updates to "STARTED")
                const projectsPanel = BaseWebviewCommand.getActivePanel('demoBuilder.projectsList');
                this.logger.debug(`[Start Demo] Projects panel found: ${!!projectsPanel}`);
                if (projectsPanel) {
                    this.logger.debug(`[Start Demo] Sending demoStateChanged with runningProjectPath: ${project.path}`);
                    await projectsPanel.webview.postMessage({
                        type: 'demoStateChanged',
                        payload: { runningProjectPath: project.path } satisfies DemoStateChangedPayload,
                    });
                }

                // Update notification in place and pause briefly so user can see success
                progress.report({ message: `✓ Started at http://localhost:${port}` });
                await sleep(TIMEOUTS.UI.MIN_LOADING);
            });

            // Reset restart notification flag (user has restarted)
            await vscode.commands.executeCommand('demoBuilder._internal.restartActionTaken');

            } catch (error) {
                void this.showError(plain('Failed to start demo'), error as Error);
            }
        });
    }
}