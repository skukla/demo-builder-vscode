/**
 * The uninstall script (AI-84): VS Code runs `node ./dist/uninstall.js` after Demo Builder is
 * uninstalled, outside the extension host. It takes Demo Builder's entry out of each agent's own
 * MCP settings and nothing else, and a failure ends with exit code 1 rather than silently.
 */

import * as fsPromises from 'fs/promises';
import * as os from 'os';
import * as path from 'path';

jest.mock('os', () => {
    const actual = jest.requireActual('os');
    return { ...actual, homedir: jest.fn(() => '/nonexistent-dbmcp-uninstall-home') };
});

// Own vscode mock: the script runs with plain Node, where `vscode` does not exist, so refuse it as
// Node would. The global vscode mock would hide an import that crashes the real uninstall.
jest.mock('vscode', () => {
    throw new Error('the uninstall script must not load vscode');
});

import { runUninstall } from '../src/uninstall';

let home: string;

beforeEach(async () => {
    home = await fsPromises.mkdtemp(path.join(os.tmpdir(), 'dbmcp-uninstall-'));
    (os.homedir as jest.Mock).mockReturnValue(home);
    process.exitCode = undefined;
    jest.spyOn(process.stdout, 'write').mockImplementation(() => true);
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
});

afterEach(async () => {
    process.exitCode = undefined;
    jest.restoreAllMocks();
    await fsPromises.rm(home, { recursive: true, force: true });
});

describe('runUninstall', () => {
    it("removes only Demo Builder's entry from each agent's settings", async () => {
        const claudePath = path.join(home, '.claude.json');
        const copilotPath = path.join(home, '.copilot/mcp-config.json');
        await fsPromises.mkdir(path.dirname(copilotPath), { recursive: true });
        await fsPromises.writeFile(claudePath, JSON.stringify({
            theme: 'dark',
            mcpServers: { 'demo-builder': { command: 'node' }, other: { command: 'x' } },
        }));
        await fsPromises.writeFile(copilotPath, JSON.stringify({
            mcpServers: { 'demo-builder': { command: 'node' } },
        }));

        await runUninstall();

        expect(JSON.parse(await fsPromises.readFile(claudePath, 'utf8'))).toEqual({
            theme: 'dark',
            mcpServers: { other: { command: 'x' } },
        });
        // It held only Demo Builder's entry, so it goes, as before Demo Builder made it.
        await expect(fsPromises.access(copilotPath)).rejects.toThrow();
        expect(process.exitCode).toBeUndefined();
        expect(process.stdout.write).toHaveBeenCalledWith(
            expect.stringContaining('Demo Builder removed its AI tools entry from:'),
        );
    });

    it('leaves a file it cannot read alone and ends with exit code 1', async () => {
        const claudePath = path.join(home, '.claude.json');
        await fsPromises.writeFile(claudePath, '{ not json');

        await runUninstall();

        expect(await fsPromises.readFile(claudePath, 'utf8')).toBe('{ not json');
        expect(process.exitCode).toBe(1);
        expect(console.error).toHaveBeenCalledWith(
            expect.stringContaining('Demo Builder could not remove its AI tools entry'),
        );
    });

    it('does nothing and succeeds when no agent has the entry', async () => {
        await runUninstall();

        expect(process.exitCode).toBeUndefined();
        await expect(fsPromises.access(path.join(home, '.claude.json'))).rejects.toThrow();
    });
});
