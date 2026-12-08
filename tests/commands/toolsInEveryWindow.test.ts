/**
 * Demo Builder's tools in every window's AI chat (AI-84): always on, kept at every start-up, with no
 * question (owner, 2026-12-08). A settings file that cannot be read is said once, not at every start.
 * Run on real settings files in a temp home. The merge rules are in `globalMcpRegistration.test.ts`.
 */

import * as fs from 'fs/promises';
import * as os from 'os';
import * as path from 'path';
import * as vscode from 'vscode';
import { keepToolsInEveryWindow } from '@/commands/toolsInEveryWindow';
import { createMockExtensionContext, createStatefulGlobalState } from '../helpers/extensionContextFake';
import { createMockLogger } from '../helpers/loggerFake';

jest.mock('os', () => ({
    ...jest.requireActual('os'),
    // Never the real home: these tests write agents' settings files.
    homedir: jest.fn(() => '/nonexistent-dbmcp-test-home'),
}));

const showErrorMessage = vscode.window.showErrorMessage as jest.Mock;
const NODE = '/usr/local/bin/node';
const EXTENSION = '/ext/skukla.adobe-demo-builder-1.0.0-beta.154';
const ENTRY = { command: NODE, args: [path.join(EXTENSION, 'dist', 'mcp-proxy.js')] };

let home: string;
let context: vscode.ExtensionContext;
const logger = createMockLogger();

const claude = () => path.join(home, '.claude.json');
const copilot = () => path.join(home, '.copilot', 'mcp-config.json');

async function writeConfig(file: string, config: unknown): Promise<void> {
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(file, typeof config === 'string' ? config : JSON.stringify(config));
}
const readConfig = async (file: string): Promise<unknown> =>
    JSON.parse(await fs.readFile(file, 'utf-8'));

const start = (): Promise<void> => keepToolsInEveryWindow(context, logger, NODE);

beforeEach(async () => {
    jest.clearAllMocks();
    home = await fs.mkdtemp(path.join(os.tmpdir(), 'dbmcp-every-window-'));
    (os.homedir as jest.Mock).mockReturnValue(home);
    const state = createStatefulGlobalState();
    context = createMockExtensionContext({
        globalState: state.globalState,
        extensionPath: EXTENSION,
    });
});

afterEach(() => fs.rm(home, { recursive: true, force: true }));

describe('at every start-up', () => {
    it("puts Demo Builder in both agents' settings, beside what is there, with no question", async () => {
        await writeConfig(claude(), { numStartups: 2, mcpServers: { serena: { command: 'uvx' } } });

        await start();

        expect(await readConfig(claude())).toEqual({
            numStartups: 2,
            mcpServers: { serena: { command: 'uvx' }, 'demo-builder': ENTRY },
        });
        expect(await readConfig(copilot())).toEqual({ mcpServers: { 'demo-builder': ENTRY } });
        expect(vscode.window.showInformationMessage).not.toHaveBeenCalled();
        expect(showErrorMessage).not.toHaveBeenCalled();
    });

    it('never stops a start-up', async () => {
        await writeConfig(claude(), '{ not json');

        await expect(start()).resolves.toBeUndefined();
    });
});

describe('a settings file that cannot be read', () => {
    it('is left as it is, the other agent still gets the tools, and the SC is told', async () => {
        await writeConfig(claude(), '{ not json');

        await start();

        expect(await fs.readFile(claude(), 'utf-8')).toBe('{ not json');
        expect(await readConfig(copilot())).toEqual({ mcpServers: { 'demo-builder': ENTRY } });
        expect(showErrorMessage).toHaveBeenCalledTimes(1);
        expect(showErrorMessage.mock.calls[0][0]).toContain(
            "Could not add Demo Builder's tools to every window's AI chat"
        );
    });

    it('is said once, not at every start, while nothing has changed', async () => {
        await writeConfig(claude(), '{ not json');

        await start();
        await start();

        expect(showErrorMessage).toHaveBeenCalledTimes(1);
        // Still written to the log each time, for anyone who looks.
        expect(logger.warn).toHaveBeenCalledTimes(2);
    });

    it('is said again when it breaks again after working', async () => {
        await writeConfig(claude(), '{ not json');
        await start();
        await writeConfig(claude(), {});
        await start();
        await writeConfig(claude(), '{ broken again');

        await start();

        expect(showErrorMessage).toHaveBeenCalledTimes(2);
    });
});
