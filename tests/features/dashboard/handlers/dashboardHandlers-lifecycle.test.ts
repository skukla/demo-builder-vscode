/**
 * Dashboard Handlers - Lifecycle Tests
 *
 * Tests for demo lifecycle handlers:
 * - handleStartDemo: starts the demo server
 * - handleStopDemo: stops the demo server
 * - handleRestartDemo: stop + start, for a config change that needs a reload
 */

import * as vscode from 'vscode';
// First: `dashboardHandlers.testUtils` installs this family's module wall, and
// jest.mock hoists above the imports of the module it appears in — not across
// modules — so it has to register before the handlers below bind.
import { setupMocks } from './dashboardHandlers.testUtils';
import {
    handleRestartDemo,
    handleStartDemo,
    handleStopDemo,
} from '@/features/dashboard/handlers/dashboardHandlers';
import { sendDemoStatusUpdate } from '@/features/dashboard/handlers/meshStatusHelpers';
import { ServiceLocator } from '@/core/di/serviceLocator';
import { createMockCommandExecutor } from '../../../helpers/commandExecutorFake';
import { TIMEOUTS } from '@/core/utils/timeoutConfig';
import { hasActivePhaseSinks } from '@/core/utils/agentPhaseChannel';

// Only the deferred refresh is faked; the rest of the module stays real so the
// other suites' view of it is unchanged.
jest.mock('@/features/dashboard/handlers/meshStatusHelpers', () => ({
    ...jest.requireActual('@/features/dashboard/handlers/meshStatusHelpers'),
    sendDemoStatusUpdate: jest.fn(),
}));

// Mock vscode
// Own vscode mock: this suite imports vscode and the handlers before dashboardHandlers.testUtils,
//   whose own factory would otherwise reach only some of them; one factory here gives the suite and
//   the handlers the same copy (resolving executeCommand, activeColorTheme).
jest.mock('vscode', () => ({
    commands: {
        executeCommand: jest.fn().mockResolvedValue(undefined),
    },
    window: {
        activeColorTheme: { kind: 1 },
    },
    ColorThemeKind: { Dark: 2, Light: 1 },
    env: {
        openExternal: jest.fn(),
    },
    Uri: {
        parse: jest.fn((url: string) => ({ toString: () => url })),
    },
}), { virtual: true });

// Mock authentication

describe('Dashboard Lifecycle Handlers', () => {
    const mockExecuteCommand = vscode.commands.executeCommand as jest.Mock;

    /** Whether the project's port is free, as the command leaves it. */
    let portFree = true;

    /**
     * The handlers' mocks, and commands that leave the demo as they do when they work. A project's
     * status is `running` or `stopped`, by whether its terminal is open (`detectDemoStatus`).
     */
    function setupDemo(over?: Parameters<typeof setupMocks>[0]): ReturnType<typeof setupMocks> {
        const mocks = setupMocks(over);
        const isPortAvailable = jest.fn(async (_port: number) => portFree);
        jest.mocked(ServiceLocator.getCommandExecutor).mockReturnValue(createMockCommandExecutor({ isPortAvailable }));
        mockExecuteCommand.mockImplementation(async (commandId: string) => {
            portFree = commandId === 'demoBuilder.stopDemo';
            mocks.mockProject.status = portFree ? 'stopped' : 'running';
        });
        return mocks;
    }

    beforeEach(() => {
        // Fake timers: both handlers schedule a deferred sendDemoStatusUpdate via
        // setTimeout (DEMO_STATUS_UPDATE_DELAY). A real pending timer outlives the
        // suite and keeps the Jest worker alive past its exit grace period
        // ("worker process has failed to exit gracefully").
        jest.useFakeTimers();
        jest.clearAllMocks();
    });

    afterEach(() => {
        jest.clearAllTimers();
        jest.useRealTimers();
    });

    describe('handleStartDemo', () => {
        it('should execute startDemo command', async () => {
            const { mockContext } = setupDemo();

            const result = await handleStartDemo(mockContext);

            expect(result).toEqual({ success: true });
            expect(mockExecuteCommand).toHaveBeenCalledWith('demoBuilder.startDemo', '/path/to/project');
        });

        it('should return success even with stopped project', async () => {
            const { mockContext } = setupDemo({ status: 'stopped' });

            const result = await handleStartDemo(mockContext);

            expect(result).toEqual({ success: true });
            expect(mockExecuteCommand).toHaveBeenCalledWith('demoBuilder.startDemo', '/path/to/project');
        });
    });

    // The command tells the SC what went wrong and its caller nothing, so an agent's start that
    // failed read as done (AI-91).
    describe('answers whether it did, by what the command left', () => {
        it.each([
            ['start', handleStartDemo, 'a demo that is up', 'stopped', 'running', false, true],
            ['start', handleStartDemo, 'a terminal whose server crashed', 'stopped', 'running', true, false],
            ['start', handleStartDemo, 'another app on its port, kept by the SC', 'stopped', 'stopped', false, false],
            ['stop', handleStopDemo, 'nothing', 'running', 'stopped', true, true],
            ['stop', handleStopDemo, 'a server it could not end', 'running', 'stopped', false, false],
            ['stop', handleStopDemo, 'another app on the port of a demo that was not up', 'stopped', 'stopped', false, true],
            ['restart', handleRestartDemo, 'a demo that is up', 'running', 'running', false, true],
            ['restart', handleRestartDemo, 'a terminal whose server crashed', 'running', 'running', true, false],
        ] as const)('%s left %s', async (verb, handler, _left, before, after, free, did) => {
            const { mockContext, mockProject } = setupDemo({ status: before });
            mockExecuteCommand.mockImplementation(async () => {
                mockProject.status = after;
                portFree = free;
            });

            expect(await handler(mockContext)).toStrictEqual(
                did ? { success: true } : { success: false, error: `The demo did not ${verb}.` }
            );
        });
    });

    describe('EDS projects have no local server', () => {
        // The invariant is documented on `isEdsProject` itself: "EDS projects use
        // static site hosting and don't have start/stop functionality."
        // The DASHBOARD honoured it by hiding the tile (`{!isEds && …}` in
        // ActionGrid); the MCP surface exposed start/stop/restart to every
        // project, so an agent could reach an action the human UI withholds and
        // report a no-op as success.
        const eds = { selectedStack: 'eds-accs' };

        it.each([
            ['start', handleStartDemo, 'demoBuilder.startDemo'],
            ['stop', handleStopDemo, 'demoBuilder.stopDemo'],
            ['restart', handleRestartDemo, 'demoBuilder.restartDemo'],
        ])('refuses %s and never issues the command', async (verb, handler, command) => {
            const { mockContext } = setupDemo(eds);

            const result = await handler(mockContext);

            expect(result.success).toBe(false);
            expect(mockExecuteCommand).not.toHaveBeenCalledWith(command);
        });

        it('says WHY, and what to do instead', async () => {
            // A reason teaches the agent what to do next; a bare failure teaches
            // it to retry. The refusal names the actions that DO apply.
            const { mockContext } = setupDemo(eds);

            const result = await handleStartDemo(mockContext);

            // The screen gets our sentence; the tool names are an agent's (PL-124 slice 5).
            expect(result.error).toContain('Edge Delivery CDN');
            expect(result.error).not.toContain('get_project_urls');
            expect(result.agentDetail).toContain('get_project_urls');
            expect(result.agentDetail).toContain('sync_storefront');
        });

        it.each([
            ['start', handleStartDemo],
            ['stop', handleStopDemo],
            ['restart', handleRestartDemo],
        ])('names the verb it refused: %s', async (verb, handler) => {
            const { mockContext } = setupDemo(eds);

            const result = await handler(mockContext);

            expect(result.error).toContain(`no local server to ${verb}:`);
        });

        // The command asked in a dialog whether to create one, and the agent waited on it (AI-91).
        it('says when no project is open, and never issues the command', async () => {
            const { mockContext } = setupDemo();
            (mockContext.stateManager.getCurrentProject as jest.Mock).mockResolvedValue(undefined);

            const result = await handleStartDemo(mockContext);

            expect(result).toMatchObject({ success: false, error: 'No project is open.' });
            expect(mockExecuteCommand).not.toHaveBeenCalled();
        });

        it('leaves non-EDS projects alone', async () => {
            // The guard must not cost every other project its lifecycle.
            const { mockContext } = setupDemo({ selectedStack: 'headless-accs' });

            const result = await handleStartDemo(mockContext);

            expect(result).toEqual({ success: true });
            expect(mockExecuteCommand).toHaveBeenCalledWith('demoBuilder.startDemo', '/path/to/project');
        });
    });

    /**
     * The refresh is DEFERRED on purpose: the command has to get the server into
     * its new state before the dashboard asks what that state is. Asserting the
     * argument, not just the call — the handler's own context is what carries the
     * panel the update is pushed to, and a mock answers the same either way.
     */
    describe('deferred demo-status refresh', () => {
        it.each([
            ['start', handleStartDemo],
            ['stop', handleStopDemo],
            ['restart', handleRestartDemo],
        ])('%s refreshes demo status once the delay has passed', async (_verb, handler) => {
            const { mockContext } = setupDemo();

            await handler(mockContext);
            expect(sendDemoStatusUpdate).not.toHaveBeenCalled();

            jest.advanceTimersByTime(TIMEOUTS.DEMO_STATUS_UPDATE_DELAY);

            expect(sendDemoStatusUpdate).toHaveBeenCalledWith(mockContext);
        });

        it('schedules nothing when the refusal path returns early', async () => {
            const { mockContext } = setupDemo({ selectedStack: 'eds-accs' });

            await handleStartDemo(mockContext);
            jest.advanceTimersByTime(TIMEOUTS.DEMO_STATUS_UPDATE_DELAY);

            expect(sendDemoStatusUpdate).not.toHaveBeenCalled();
        });
    });

    /**
     * The tile already shows the transition, so the command runs with its own
     * notification suppressed (PL-59 R5): a phase sink is active for exactly the
     * duration of the command, which is what the command reads to stay quiet.
     */
    describe('the command runs with its own notification suppressed', () => {
        it.each([
            ['start', handleStartDemo],
            ['stop', handleStopDemo],
            ['restart', handleRestartDemo],
        ])('%s', async (_verb, handler) => {
            const { mockContext } = setupDemo();
            const sinksDuringCommand: boolean[] = [];
            mockExecuteCommand.mockImplementationOnce(async () => {
                sinksDuringCommand.push(hasActivePhaseSinks());
            });

            await handler(mockContext);

            expect(sinksDuringCommand).toStrictEqual([true]);
            expect(hasActivePhaseSinks()).toBe(false);
        });
    });

    describe('handleStopDemo', () => {
        it('should execute stopDemo command', async () => {
            const { mockContext } = setupDemo();

            const result = await handleStopDemo(mockContext);

            expect(result).toEqual({ success: true });
            expect(mockExecuteCommand).toHaveBeenCalledWith('demoBuilder.stopDemo', '/path/to/project');
        });

        it('should return success even with running project', async () => {
            const { mockContext } = setupDemo({ status: 'running' });

            const result = await handleStopDemo(mockContext);

            expect(result).toEqual({ success: true });
            expect(mockExecuteCommand).toHaveBeenCalledWith('demoBuilder.stopDemo', '/path/to/project');
        });
    });

    /**
     * Restart exists because the dashboard could SAY "Restart needed" and offer
     * nothing: the status came from `frontendConfigChanged`, and the only way to
     * act on it was to press Stop and then Start.
     *
     * It delegates to `demoBuilder.restartDemo`, which already sequences the two
     * with a settle delay between them. Doing that sequencing in the webview
     * instead would race the stop.
     */
    describe('handleRestartDemo', () => {
        it('delegates to the restart command rather than sequencing stop/start itself', async () => {
            const { mockContext } = setupDemo({ status: 'running' });

            const result = await handleRestartDemo(mockContext);

            expect(result).toEqual({ success: true });
            expect(mockExecuteCommand).toHaveBeenCalledWith('demoBuilder.restartDemo', '/path/to/project');
            expect(mockExecuteCommand).toHaveBeenCalledTimes(1);
        });

        it('does NOT issue a bare stop or start', async () => {
            // The sequencing (and its settle delay) belongs to the command. A
            // handler that issued both would drop the delay and race the stop.
            const { mockContext } = setupDemo({ status: 'running' });

            await handleRestartDemo(mockContext);

            const commandsRun = mockExecuteCommand.mock.calls.map(([id]) => id);
            expect(commandsRun).not.toContain('demoBuilder.stopDemo');
            expect(commandsRun).not.toContain('demoBuilder.startDemo');
        });
    });
});
