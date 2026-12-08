/**
 * globalMcpEntries — taking Demo Builder's entry out of each agent's own MCP settings, and reading
 * which agents have it. Runs from `dist/uninstall.js` with plain Node, so it must load without VS
 * Code.
 */

import * as fsPromises from 'fs/promises';
import * as os from 'os';
import * as path from 'path';

jest.mock('os', () => {
    const actual = jest.requireActual('os');
    return { ...actual, homedir: jest.fn(() => '/nonexistent-dbmcp-test-home') };
});

// Own vscode mock: the uninstall script runs outside VS Code, so anything in this module's imports
// that loads `vscode` would crash it there. The global vscode mock would hide that, so this suite
// makes `vscode` refuse.
jest.mock('vscode', () => {
    throw new Error('globalMcpEntries must not load vscode: it runs in the uninstall script');
});

import {
    agentsWithGlobalMcp,
    unregisterGlobalMcp,
} from '@/features/project-creation/services/aiBundle/globalMcpEntries';

let home: string;
let claudePath: string;
let copilotPath: string;

beforeEach(async () => {
    home = await fsPromises.mkdtemp(path.join(os.tmpdir(), 'dbmcp-entries-'));
    claudePath = path.join(home, '.claude.json');
    copilotPath = path.join(home, '.copilot/mcp-config.json');
    (os.homedir as jest.Mock).mockReturnValue(home);
});

afterEach(async () => {
    await fsPromises.rm(home, { recursive: true, force: true });
});

async function write(file: string, body: unknown): Promise<void> {
    await fsPromises.mkdir(path.dirname(file), { recursive: true });
    await fsPromises.writeFile(file, typeof body === 'string' ? body : JSON.stringify(body));
}

const read = async (file: string): Promise<Record<string, unknown>> =>
    JSON.parse(await fsPromises.readFile(file, 'utf-8'));

const ENTRY = { command: '/usr/local/bin/node', args: ['/ext/dist/mcp-proxy.js'] };

describe('unregisterGlobalMcp', () => {
    it('removes only our entry, from every agent, and answers which files changed', async () => {
        await write(claudePath, {
            numStartups: 3,
            mcpServers: { serena: { command: 'uvx' }, 'demo-builder': ENTRY },
        });
        await write(copilotPath, { mcpServers: { 'demo-builder': ENTRY }, trusted: ['/work'] });

        expect(await unregisterGlobalMcp()).toStrictEqual([claudePath, copilotPath]);

        expect(await read(claudePath)).toStrictEqual({
            numStartups: 3,
            mcpServers: { serena: { command: 'uvx' } },
        });
        expect(await read(copilotPath)).toStrictEqual({ mcpServers: {}, trusted: ['/work'] });
        // Written through a temporary file and a rename: none is left beside it.
        expect(await fsPromises.readdir(path.dirname(copilotPath))).toStrictEqual(['mcp-config.json']);
    });

    it('deletes a file and folder that held only our entry, as start-up made them', async () => {
        await write(copilotPath, { mcpServers: { 'demo-builder': ENTRY } });

        expect(await unregisterGlobalMcp()).toStrictEqual([copilotPath]);

        await expect(fsPromises.access(path.dirname(copilotPath))).rejects.toThrow();
        await expect(fsPromises.access(home)).resolves.toBeUndefined();
    });

    it('keeps the folder when the agent has other files in it', async () => {
        await write(copilotPath, { mcpServers: { 'demo-builder': ENTRY } });
        await write(path.join(path.dirname(copilotPath), 'config.json'), {});

        await unregisterGlobalMcp();

        await expect(fsPromises.access(copilotPath)).rejects.toThrow();
        expect(await fsPromises.readdir(path.dirname(copilotPath))).toStrictEqual(['config.json']);
    });

    it('never removes the home folder, for a ~/.claude.json that held only our entry', async () => {
        await write(claudePath, { mcpServers: { 'demo-builder': ENTRY } });

        await unregisterGlobalMcp();

        await expect(fsPromises.access(claudePath)).rejects.toThrow();
        await expect(fsPromises.access(home)).resolves.toBeUndefined();
    });

    it('leaves a file without our entry alone, and creates no missing file', async () => {
        await write(claudePath, { mcpServers: { serena: { command: 'uvx' } } });
        const before = await fsPromises.readFile(claudePath, 'utf-8');

        expect(await unregisterGlobalMcp()).toStrictEqual([]);

        expect(await fsPromises.readFile(claudePath, 'utf-8')).toBe(before);
        await expect(fsPromises.access(copilotPath)).rejects.toThrow();
    });

    it('refuses a malformed file without touching it, after doing the other one', async () => {
        await write(claudePath, '{ not json');
        await write(copilotPath, { mcpServers: { 'demo-builder': ENTRY } });

        await expect(unregisterGlobalMcp()).rejects.toThrow(/malformed/);

        await expect(fsPromises.readFile(claudePath, 'utf-8')).resolves.toBe('{ not json');
        await expect(fsPromises.access(copilotPath)).rejects.toThrow();
    });
});

describe('agentsWithGlobalMcp', () => {
    it('names the agents whose config has our entry', async () => {
        await write(copilotPath, { mcpServers: { 'demo-builder': ENTRY } });

        expect(await agentsWithGlobalMcp()).toStrictEqual(['copilot']);
    });

    it('names none when the files are absent or malformed', async () => {
        await write(claudePath, '{ not json');

        expect(await agentsWithGlobalMcp()).toStrictEqual([]);
    });
});
