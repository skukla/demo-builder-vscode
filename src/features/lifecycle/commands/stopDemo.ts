/**
 * StopDemoCommand - Stop running demo with event-driven process cleanup
 *
 * Uses ProcessCleanup service for reliable process termination instead of
 * polling-based port checking. This ensures processes actually exit before
 * updating state.
 *
 * Flow:
 * 1. Set status to 'stopping' immediately
 * 2. Find process PID using lsof (by port)
 * 3. Kill process tree using ProcessCleanup (SIGTERM with timeout fallback)
 * 4. Dispose terminal after process killed
 * 5. Update state to 'ready' only after process confirmed dead
 */

import * as vscode from 'vscode';
import { BaseCommand } from '@/core/base/baseCommand';
import { BaseWebviewCommand } from '@/core/base/baseWebviewCommand';
import { ServiceLocator } from '@/core/di/serviceLocator';
import { DEFAULT_SHELL } from '@/core/shell/defaultShell';
import { ProcessCleanup } from '@/core/shell/processCleanup';
import { ExecutionLock } from '@/core/utils/executionLock';
import { plain, plainLine, plainName } from '@/core/utils/plainText';
import { sleep } from '@/core/utils/sleep';
import { TIMEOUTS } from '@/core/utils/timeoutConfig';
import { getComponentInstancesByType } from '@/types/typeGuards';
import type { DemoStateChangedPayload } from '@/types/webviewPayloads';

export class StopDemoCommand extends BaseCommand {
    private _processCleanup: ProcessCleanup | null = null;

    /** Execution lock to prevent duplicate concurrent execution */
    private static lock = new ExecutionLock('StopDemo');

    /**
     * Get ProcessCleanup instance (lazy initialization)
     *
     * Lazy initialization enables proper mocking in tests.
     */
    private get processCleanup(): ProcessCleanup {
        if (!this._processCleanup) {
            this._processCleanup = new ProcessCleanup({ gracefulTimeout: TIMEOUTS.PROCESS_GRACEFUL_SHUTDOWN });
        }
        return this._processCleanup;
    }

    /**
     * Find process PID listening on the specified port
     *
     * Uses lsof to discover which process is bound to the port.
     * Security: Validates port number before executing shell command.
     *
     * @param port Port number to check (1-65535)
     * @returns PID if found, null otherwise
     */
    private async findProcessByPort(port: number): Promise<number | null> {
        // Security: Validate port number to prevent command injection
        // Note: Number.isInteger() already handles NaN (returns false for NaN)
        if (!Number.isInteger(port) || port < 1 || port > 65535) {
            this.logger.warn(`[Stop Demo] Invalid port number: ${port}`);
            return null;
        }

        try {
            const commandExecutor = ServiceLocator.getCommandExecutor();
            const result = await commandExecutor.execute(`lsof -ti:${port}`, {
                timeout: TIMEOUTS.QUICK,
                configureTelemetry: false,
                useNodeVersion: null,
                enhancePath: false,
                shell: DEFAULT_SHELL,
            });

            if (result.code === 0) {
                // May return multiple PIDs (parent + children), use first (parent).
                // Empty output parses to NaN and fails the `> 0` test below, so no
                // separate emptiness or NaN check — a mutation run showed both were
                // unobservable.
                const firstPid = result.stdout.trim().split('\n')[0];
                const pid = parseInt(firstPid, 10);

                if (pid > 0) {
                    return pid;
                }
            }
        } catch (error) {
            this.logger.debug(`[Stop Demo] No process found on port ${port}:`, error as Error);
        }

        return null;
    }

    /**
     * Dispose terminal by name
     *
     * Finds and disposes all terminals matching the given name.
     * Safe to call even if terminal doesn't exist.
     *
     * @param terminalName Name of terminal to dispose
     */
    private disposeTerminal(terminalName: string): void {
        vscode.window.terminals.forEach(terminal => {
            if (terminal.name === terminalName) {
                terminal.dispose();
            }
        });
    }

    public async execute(projectPath?: unknown): Promise<void> {
        // The project a screen or agent named, else the current one (AI-15).
        const state = this.stateFor(projectPath);
        // Never two stops, as StartDemoCommand.
        if (StopDemoCommand.lock.isLocked()) {
            this.logger.debug('[Stop Demo] Already in progress');
            return StopDemoCommand.lock.whenFree(TIMEOUTS.NORMAL);
        }

        await StopDemoCommand.lock.run(async () => {
            try {
            const project = await state.getCurrentProject();
            if (!project) {
                // Silently return - no project means nothing to stop
                // (often called programmatically during cleanup/reset)
                this.logger.debug('[Stop Demo] No project found, nothing to stop');
                return;
            }

            // Check if demo is running - use dynamic lookup (not hardcoded ID)
            const frontendComponent = getComponentInstancesByType(project, 'frontend')[0];
            if (!frontendComponent) {
                this.logger.debug('[Stop Demo] No frontend component, nothing to stop');
                return;
            }

            if (project.status !== 'running' && project.status !== 'starting') {
                this.logger.debug('[Stop Demo] Demo already stopped');
                return;
            }

            await this.withProgress('Stopping demo', async (progress) => {
                // STEP 1: Set status to 'stopping' immediately
                project.status = 'stopping';
                frontendComponent.status = 'stopping';
                await state.saveProject(project);

                // Get port for process discovery
                const defaultPort = vscode.workspace.getConfiguration('demoBuilder').get<number>('defaultPort', 3000);
                const port = frontendComponent.port || defaultPort;
                const terminalName = `${project.name} - Frontend`;

                // STEP 2: Find process by port
                const pid = await this.findProcessByPort(port);

                // STEP 3: Kill process tree if found
                if (pid) {
                    try {
                        await this.processCleanup.killProcessTree(pid, 'SIGTERM');
                        this.logger.debug(`[Stop Demo] Demo stopped on port ${port}`);
                    } catch (error: unknown) {
                        if (error instanceof Error && (error as NodeJS.ErrnoException).code === 'EPERM') {
                            void this.showError(
                                plainLine`Permission denied killing process ${plainName(String(pid))}. Try running VS Code as administrator or stop the process manually.`,
                            );
                            // Don't update state - process still running
                            // Dispose terminal anyway (attempt cleanup)
                            this.disposeTerminal(terminalName);
                            return;
                        }
                        // Log error but continue - show error and don't update state
                        this.logger.warn(`[Stop Demo] Error killing process:`, error as Error);
                        void this.showError(plain('Failed to stop demo process'), error instanceof Error ? error : new Error(String(error)));
                        // Dispose terminal anyway (attempt cleanup)
                        this.disposeTerminal(terminalName);
                        return;
                    }
                } else {
                    this.logger.debug('[Stop Demo] No process found on port, may have already exited');
                }

                // STEP 4: Dispose terminal (cleanup)
                this.disposeTerminal(terminalName);

                // STEP 5: Update project status to 'ready'
                frontendComponent.status = 'stopped';
                project.status = 'ready';

                // Clear frontend env state (config changes don't matter when stopped)
                project.frontendEnvState = undefined;

                await state.saveProject(project);

                // Notify extension to reset env change grace period
                await vscode.commands.executeCommand('demoBuilder._internal.demoStopped');

                // Notify Projects Dashboard if it's open (so card status updates to "STOPPED")
                const projectsPanel = BaseWebviewCommand.getActivePanel('demoBuilder.projectsList');
                if (projectsPanel) {
                    await projectsPanel.webview.postMessage({
                        type: 'demoStateChanged',
                        payload: { runningProjectPath: undefined } satisfies DemoStateChangedPayload,
                    });
                }

                // Update notification in place and pause briefly so user can see success
                progress.report({ message: '✓ Demo stopped' });
                await sleep(TIMEOUTS.UI.MIN_LOADING);
            });

            // Status bar update only (notification already shown above)
            this.showStatusMessage('Demo stopped');

            } catch (error) {
                void this.showError(plain('Failed to stop demo'), error as Error);
            }
        });
    }
}
