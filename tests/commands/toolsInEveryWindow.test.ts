/**
 * Demo Builder's tools in every window's AI chat (AI-84): the SC is asked once, a no is remembered,
 * and what one press does another command undoes. Run on real settings files in a temp home.
 * Turning it on is in `commandManager-flows.test.ts`.
 */

import * as fs from 'fs/promises';
import * as os from 'os';
import * as path from 'path';
import * as vscode from 'vscode';
import {
    EVERY_WINDOW_ASKED_KEY,
    offerInEveryWindow,
    turnOffInEveryWindow,
} from '@/commands/toolsInEveryWindow';
import type { StateManager } from '@/types/state';
import { createMockExtensionContext, createStatefulGlobalState } from '../helpers/extensionContextFake';
import { createMockLogger } from '../helpers/loggerFake';

jest.mock('os', () => ({
    ...jest.requireActual('os'),
    // Never the real home: these tests write agents' settings files.
    homedir: jest.fn(() => '/nonexistent-dbmcp-test-home'),
}));

const showInformationMessage = vscode.window.showInformationMessage as jest.Mock;
const executeCommand = vscode.commands.executeCommand as jest.Mock;
const ENTRY = { command: 'node', args: ['/ext/dist/mcp-proxy.js'] };
const QUESTION = 'Use Demo Builder from AI chats in every window, not only its own?';

let home: string;
let store: Map<string, unknown>;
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

function projects(count: number): Pick<StateManager, 'getAllProjects'> {
    const all = Array.from({ length: count }, (_, i) => ({
        name: `demo-${i}`,
        path: `/projects/demo-${i}`,
        lastModified: new Date(0),
    }));
    return { getAllProjects: async () => all };
}
const offer = (count = 1): Promise<void> => offerInEveryWindow(context, projects(count), logger);

beforeEach(async () => {
    jest.clearAllMocks();
    showInformationMessage.mockResolvedValue(undefined);
    home = await fs.mkdtemp(path.join(os.tmpdir(), 'dbmcp-every-window-'));
    (os.homedir as jest.Mock).mockReturnValue(home);
    const state = createStatefulGlobalState();
    store = state.store;
    context = createMockExtensionContext({ globalState: state.globalState });
});

afterEach(() => fs.rm(home, { recursive: true, force: true }));

describe('the offer', () => {
    it('turns it on with one press', async () => {
        showInformationMessage.mockResolvedValue('Turn On');

        await offer();

        expect(showInformationMessage).toHaveBeenCalledWith(QUESTION, 'Turn On', 'No Thanks');
        expect(executeCommand.mock.calls).toEqual([['demoBuilder.registerGlobalMcp']]);
    });

    it.each(['No Thanks', undefined])(
        'changes nothing on %s, and is not made again',
        async (answer) => {
            showInformationMessage.mockResolvedValue(answer);

            await offer();
            await offer();

            expect(showInformationMessage).toHaveBeenCalledTimes(1);
            expect(executeCommand).not.toHaveBeenCalled();
        }
    );

    it('is not made when it is on already', async () => {
        await writeConfig(claude(), { mcpServers: { 'demo-builder': ENTRY } });
        await writeConfig(copilot(), { mcpServers: { 'demo-builder': ENTRY } });

        await offer();

        expect(showInformationMessage).not.toHaveBeenCalled();
    });

    // Registered before beta.152 wrote Copilot's file, which is the one VS Code's chat reads.
    it('is made when only one agent has it', async () => {
        await writeConfig(claude(), { mcpServers: { 'demo-builder': ENTRY } });

        await offer();

        expect(showInformationMessage).toHaveBeenCalledTimes(1);
    });

    it('waits until the SC has a project', async () => {
        await offer(0);
        expect(showInformationMessage).not.toHaveBeenCalled();

        await offer(1);
        expect(showInformationMessage).toHaveBeenCalledTimes(1);
    });

    it('never stops a start-up', async () => {
        const broken = { getAllProjects: () => Promise.reject(new Error('EACCES')) };

        await expect(offerInEveryWindow(context, broken, logger)).resolves.toBeUndefined();

        expect(showInformationMessage).not.toHaveBeenCalled();
    });
});

describe('turning it off', () => {
    it("takes Demo Builder out of both agents' settings and leaves the rest", async () => {
        const other = { command: 'other' };
        await writeConfig(claude(), {
            theme: 'dark',
            mcpServers: { other, 'demo-builder': ENTRY },
        });
        await writeConfig(copilot(), { mcpServers: { 'demo-builder': ENTRY } });

        await turnOffInEveryWindow(context, logger);

        expect(await readConfig(claude())).toEqual({ theme: 'dark', mcpServers: { other } });
        expect(await readConfig(copilot())).toEqual({ mcpServers: {} });
        expect(vscode.window.setStatusBarMessage).toHaveBeenCalledWith(
            "✅ Demo Builder's tools are on in its own window only",
            expect.any(Number)
        );
    });

    it('makes no file for an agent that has none', async () => {
        await turnOffInEveryWindow(context, logger);

        expect(await fs.readdir(home)).toStrictEqual([]);
    });

    it('is a no: the SC is not asked after it', async () => {
        await turnOffInEveryWindow(context, logger);
        expect(store.get(EVERY_WINDOW_ASKED_KEY)).toBe(true);

        await offer();

        expect(showInformationMessage).not.toHaveBeenCalled();
    });

    it('says so when a settings file cannot be read, leaves it as it is, and does the other', async () => {
        await writeConfig(claude(), '{ not json');
        await writeConfig(copilot(), { mcpServers: { 'demo-builder': ENTRY } });

        await turnOffInEveryWindow(context, logger);

        expect(await fs.readFile(claude(), 'utf-8')).toBe('{ not json');
        expect(await readConfig(copilot())).toEqual({ mcpServers: {} });
        // Their no stands.
        expect(store.get(EVERY_WINDOW_ASKED_KEY)).toBe(true);
        expect((vscode.window.showErrorMessage as jest.Mock).mock.calls[0][0]).toContain(
            "Could not turn off Demo Builder's tools in every window"
        );
        expect(vscode.window.setStatusBarMessage).not.toHaveBeenCalled();
    });
});
