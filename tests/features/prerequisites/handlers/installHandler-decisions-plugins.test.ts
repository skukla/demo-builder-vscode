/**
 * installHandler — decision coverage (PL-22): which Node versions a plugin is installed
 * for, and when a plugin is skipped entirely.
 *
 * The load-bearing assertion here is `useNodeVersion` on the executed command. Every
 * branch of `resolvePluginNodeVersions` ends in that one argument, so a wrong branch is
 * invisible in the return value and plain in the call.
 */

import './installHandler.mocks';

import { ServiceLocator } from '@/core/di/serviceLocator';
import { demoBuilderNode } from '@/core/shell/demoBuilderNode';
import * as shared from '@/features/prerequisites/handlers/shared';
import { handleInstallPrerequisite } from '@/features/prerequisites/handlers/installHandler';
import { TIMEOUTS } from '@/core/utils/timeoutConfig';
import type { PrerequisiteDefinition } from '@/features/prerequisites/services/types';
import type { HandlerContext } from '@/types/handlers';
import {
    createInstallHandlerContext,
    mockNodeResult,
    setupMockCommandExecutor,
    setupSharedUtilityMocks,
} from './installHandler.testUtils';

/**
 * The Node versions the plugin's install command actually ran under, in order.
 *
 * Assert this with `toStrictEqual`, never `toEqual`: Jest's `toEqual` ignores
 * undefined entries, so `[undefined]` — installed once with no Node version —
 * compares equal to `[]` — skipped entirely. Those are the two outcomes this
 * helper exists to tell apart, and a mutation that turned one into the other
 * survived behind a `toEqual` here.
 */
function pluginRunVersions(execute: jest.Mock, command: string): (string | undefined)[] {
    return execute.mock.calls
        .filter(([cmd]) => cmd === command)
        .map(([, opts]) => (opts as { useNodeVersion?: string }).useNodeVersion);
}

const PLUGIN_CMD = 'aio plugins:install @adobe/aio-cli-plugin-api-mesh';
/** The Node a per-node-version prerequisite and its plugins live under (`perNodeVersionMajors`). */
const CLI_NODE = demoBuilderNode();

function prereqWithPlugin(over: Partial<PrerequisiteDefinition> = {}, requiredFor?: string[]): PrerequisiteDefinition {
    return {
        id: 'adobe-cli',
        name: 'Adobe I/O CLI',
        description: 'Adobe I/O command-line tool',
        perNodeVersion: true,
        check: { command: 'aio --version' },
        plugins: [{
            id: 'api-mesh',
            name: 'API Mesh Plugin',
            description: 'Adobe API Mesh management plugin',
            check: { command: 'aio plugins' },
            install: { steps: [] },
            ...(requiredFor ? { requiredFor } : {}),
        }],
        ...over,
    };
}

let context: jest.Mocked<HandlerContext>;
let execute: jest.Mock;

beforeEach(() => {
    jest.clearAllMocks();
    execute = setupMockCommandExecutor();
    setupSharedUtilityMocks();
    context = createInstallHandlerContext();
    (context.prereqManager!.getPluginInstallCommands as jest.Mock).mockResolvedValue({
        commands: [PLUGIN_CMD],
    });
    (context.prereqManager!.getInstallSteps as jest.Mock).mockReturnValue({
        steps: [{ name: 'Install CLI', message: 'Installing CLI', commands: [] }],
    });
    // The tool is missing under its own Node, which fnm has.
    (shared.checkPerNodeVersionStatus as jest.Mock).mockResolvedValue({
        perNodeVersionStatus: [{ version: `Node ${CLI_NODE}`, component: '', installed: false }],
        perNodeVariantMissing: true,
        missingVariantMajors: [CLI_NODE],
    });
});

/** fnm without the CLI's Node: only 18 and 20 are installed. */
function withoutCliNode(): void {
    const base = execute.getMockImplementation()!;
    execute.mockImplementation((cmd: string, opts?: unknown) => (cmd === 'fnm list'
        ? Promise.resolve({ stdout: 'v18.20.8\nv20.19.5\n', stderr: '', code: 0, duration: 1 })
        : base(cmd, opts)));
}

function aim(prereq: PrerequisiteDefinition): void {
    context.sharedState.currentPrerequisiteStates = new Map([
        [0, { prereq, result: mockNodeResult }],
    ]);
}

describe('which Node versions a plugin is installed for', () => {
    it("installs it under the CLI's own Node, whatever component its requiredFor names", async () => {
        aim(prereqWithPlugin({}, ['React App']));

        await handleInstallPrerequisite(context, { prereqId: 0 });

        expect(pluginRunVersions(execute, PLUGIN_CMD)).toStrictEqual(shared.perNodeVersionMajors());
        expect(shared.getNodeVersionMapping).not.toHaveBeenCalled();
    });

    it("installs it under the CLI's own Node when the plugin names no component", async () => {
        aim(prereqWithPlugin());

        await handleInstallPrerequisite(context, { prereqId: 0 });

        expect(pluginRunVersions(execute, PLUGIN_CMD)).toStrictEqual([CLI_NODE]);
    });

    it("installs it under the CLI's own Node even when no component requires Node", async () => {
        (shared.getNodeVersionMapping as jest.Mock).mockResolvedValue({});
        aim(prereqWithPlugin({}, ['React App']));

        await handleInstallPrerequisite(context, { prereqId: 0 });

        expect(pluginRunVersions(execute, PLUGIN_CMD)).toStrictEqual([CLI_NODE]);
    });

    it('installs it once, with NO Node version, for a tool that is not per-node-version', async () => {
        aim(prereqWithPlugin({ perNodeVersion: false }, ['React App']));

        await handleInstallPrerequisite(context, { prereqId: 0 });

        expect(pluginRunVersions(execute, PLUGIN_CMD)).toStrictEqual([undefined]);
    });

    it('installs it with NO Node version for Node itself, even though Node has target versions', async () => {
        // Node is not per-node-version, but it is the one other prerequisite that
        // reaches the plugin loop holding a version list. That list says which
        // Nodes to install, not which Node a plugin belongs under.
        (shared.getNodeVersionMapping as jest.Mock).mockResolvedValue({});
        aim(prereqWithPlugin({ id: 'node', name: 'Node.js', perNodeVersion: false }));

        await handleInstallPrerequisite(context, { prereqId: 0, version: '20' });

        expect(context.prereqManager!.getInstallSteps).toHaveBeenCalledWith(
            expect.objectContaining({ id: 'node' }),
            { nodeVersions: ['20'] },
        );
        expect(pluginRunVersions(execute, PLUGIN_CMD)).toStrictEqual([undefined]);
    });

    it('installs the plugin beside the tool, on the Node the caller named', async () => {
        // The tool installs under Node 20; its plugin goes with it, not to the CLI's
        // default Node, so a CLI installed for a named Node is complete.
        withoutCliNode();
        (shared.checkPerNodeVersionStatus as jest.Mock).mockResolvedValue({
            perNodeVersionStatus: [{ version: 'Node 20', component: '', installed: false }],
            perNodeVariantMissing: true,
            missingVariantMajors: ['20'],
        });
        aim(prereqWithPlugin({}, ['React App']));

        const result = await handleInstallPrerequisite(context, { prereqId: 0, version: '20' });

        expect((context.progressUnifier!.executeStep as jest.Mock).mock.calls.map((c) => c[4]))
            .toEqual([{ nodeVersion: '20' }]);
        expect(pluginRunVersions(execute, PLUGIN_CMD)).toStrictEqual(['20']);
        expect(result).toEqual(expect.objectContaining({ success: true }));
    });

    it('installs the plugin ONCE when the tool goes under several Nodes (plugins are per user)', async () => {
        // `aio plugins:install` writes to the SC's user folder, shared by every aio
        // whatever Node runs it, so a second install would only repeat the first.
        jest.spyOn(shared, 'perNodeVersionMajors').mockReturnValue(['20', CLI_NODE]);
        (shared.checkPerNodeVersionStatus as jest.Mock).mockResolvedValue({
            perNodeVersionStatus: [],
            perNodeVariantMissing: true,
            missingVariantMajors: ['20', CLI_NODE],
        });
        aim(prereqWithPlugin({}, ['React App']));

        await handleInstallPrerequisite(context, { prereqId: 0 });

        expect((context.progressUnifier!.executeStep as jest.Mock).mock.calls.map((c) => c[4]))
            .toEqual([{ nodeVersion: '20' }, { nodeVersion: CLI_NODE }]);
        expect(pluginRunVersions(execute, PLUGIN_CMD)).toStrictEqual(['20']);
    });

    it('runs the plugin command with the long timeout', async () => {
        aim(prereqWithPlugin({}, ['React App']));

        await handleInstallPrerequisite(context, { prereqId: 0 });

        expect(execute).toHaveBeenCalledWith(PLUGIN_CMD, {
            timeout: TIMEOUTS.LONG,
            useNodeVersion: CLI_NODE,
        });
    });
});

describe('which majors the tool ITSELF is installed for', () => {
    it('stops when every major that lacks the tool is absent from fnm', async () => {
        // fnm has 18 and 20; the tool is missing only on 22, which fnm cannot install for.
        (shared.checkPerNodeVersionStatus as jest.Mock).mockResolvedValue({
            perNodeVersionStatus: [{ version: 'Node 22', component: '', installed: false }],
            perNodeVariantMissing: true,
            missingVariantMajors: ['22'],
        });
        aim(prereqWithPlugin({}, ['React App']));

        const result = await handleInstallPrerequisite(context, { prereqId: 0 });

        expect(context.progressUnifier!.executeStep).not.toHaveBeenCalled();
        expect(pluginRunVersions(execute, PLUGIN_CMD)).toStrictEqual([]);
        expect((context.sendMessage as jest.Mock).mock.calls
            .filter(([t]) => t === 'prerequisite-install-complete')
            .map(([, p]) => p),
        ).toEqual([{ index: 0, continueChecking: true, nothingToInstall: true }]);
        expect(result).toEqual({ success: true });
    });

    it('installs for the majors that lack the tool AND are present in fnm', async () => {
        (shared.checkPerNodeVersionStatus as jest.Mock).mockResolvedValue({
            perNodeVersionStatus: [
                { version: 'Node 18', component: '', installed: false },
                { version: 'Node 22', component: '', installed: false },
            ],
            perNodeVariantMissing: true,
            missingVariantMajors: ['18', '22'],
        });
        aim(prereqWithPlugin({}, ['React App']));

        await handleInstallPrerequisite(context, { prereqId: 0 });

        expect((context.progressUnifier!.executeStep as jest.Mock).mock.calls.map((c) => c[4]))
            .toEqual([{ nodeVersion: '18' }]);
    });
});

describe('the plugin loop itself', () => {
    it('does not ask for plugin commands for a prerequisite whose plugin list is empty', async () => {
        aim({
            id: 'git', name: 'Git', description: 'v', check: { command: 'git --version' }, plugins: [],
        });

        await handleInstallPrerequisite(context, { prereqId: 0 });

        expect(context.prereqManager!.getPluginInstallCommands).not.toHaveBeenCalled();
    });

    it('does not ask for plugin commands for a prerequisite with no plugins at all', async () => {
        aim({ id: 'git', name: 'Git', description: 'v', check: { command: 'git --version' } });

        const result = await handleInstallPrerequisite(context, { prereqId: 0 });

        expect(context.prereqManager!.getPluginInstallCommands).not.toHaveBeenCalled();
        // And the install goes on to its verdict rather than failing on the missing list.
        expect(result.success).toBe(true);
    });

    it('skips a plugin the manager has no install commands for', async () => {
        (context.prereqManager!.getPluginInstallCommands as jest.Mock).mockResolvedValue(undefined);
        aim(prereqWithPlugin({}, ['React App']));

        const result = await handleInstallPrerequisite(context, { prereqId: 0 });

        expect(context.prereqManager!.getPluginInstallCommands).toHaveBeenCalledWith('adobe-cli', 'api-mesh');
        expect(pluginRunVersions(execute, PLUGIN_CMD)).toStrictEqual([]);
        // Skipped, not crashed on the missing commands.
        expect(result.success).toBe(true);
    });

    it('announces each plugin install with the manager’s message and the tool’s requiredness', async () => {
        (context.prereqManager!.getPluginInstallCommands as jest.Mock).mockResolvedValue({
            commands: [PLUGIN_CMD],
            message: 'Installing the API Mesh plugin',
        });
        aim(prereqWithPlugin({ optional: true }, ['React App']));

        await handleInstallPrerequisite(context, { prereqId: 0 });

        expect((context.sendMessage as jest.Mock).mock.calls
            .filter(([t]) => t === 'prerequisite-status')
            .map(([, p]) => p)
            .find((p) => (p as { message?: string }).message === 'Installing the API Mesh plugin'),
        ).toEqual({
            index: 0,
            name: 'Adobe I/O CLI',
            status: 'checking',
            message: 'Installing the API Mesh plugin',
            required: false,
        });
    });

    it('names the plugin and its Node version when the manager supplies no message', async () => {
        aim(prereqWithPlugin({}, ['React App']));

        await handleInstallPrerequisite(context, { prereqId: 0 });

        expect((context.sendMessage as jest.Mock).mock.calls
            .filter(([t]) => t === 'prerequisite-status')
            .map(([, p]) => (p as { message?: string }).message),
        ).toContain(`Installing API Mesh Plugin for Node ${CLI_NODE}`);
    });

    it('carries on to the next command when one plugin command fails', async () => {
        (context.prereqManager!.getPluginInstallCommands as jest.Mock).mockResolvedValue({
            commands: [PLUGIN_CMD, 'aio plugins:install second'],
        });
        (ServiceLocator.getCommandExecutor as jest.Mock).mockReturnValue({
            execute: execute.mockImplementation(async (cmd: string) => {
                if (cmd === PLUGIN_CMD) throw new Error('registry down');
                return { stdout: `v18.20.8\nv${CLI_NODE}.1.0\n`, stderr: '', code: 0, duration: 1 };
            }),
        });
        aim(prereqWithPlugin({}, ['React App']));

        const result = await handleInstallPrerequisite(context, { prereqId: 0 });

        expect(execute).toHaveBeenCalledWith('aio plugins:install second', expect.anything());
        expect(result).toEqual(expect.objectContaining({ success: true }));
    });
});
