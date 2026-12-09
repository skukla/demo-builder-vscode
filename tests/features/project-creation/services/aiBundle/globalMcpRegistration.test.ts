/**
 * ensureGlobalMcp — Demo Builder's entry in each agent's own MCP settings, kept current at every
 * start-up (AI-84: always on, owner 2026-12-08).
 *
 * The files are user-owned, so the tests centre on preservation: everything else in them must
 * survive, a malformed file must never be overwritten, and a current entry must not be rewritten.
 */

import * as fsPromises from 'fs/promises';
import * as os from 'os';
import * as path from 'path';
import { ensureGlobalMcp } from '@/features/project-creation/services/aiBundle/globalMcpRegistration';

// Redirect homedir to a per-test temp dir — a plain spyOn does NOT intercept
// the SUT's os.homedir() call in this setup, and this suite writes `.claude.json`,
// so a leak would hit the REAL user config.
jest.mock('os', () => {
    const actual = jest.requireActual('os');
    // Fail-safe default: a test that forgets to point homedir at its temp dir
    // must break loudly, not write to the real user config.
    return { ...actual, homedir: jest.fn(() => '/nonexistent-dbmcp-test-home') };
});

const NODE = '/usr/local/bin/node';
const DIST = '/ext/dist';
const PROXY = path.join(DIST, 'mcp-proxy.js');
const OLD = '/ext/skukla.adobe-demo-builder-1.0.0-beta.111/dist';

let home: string;
let claudePath: string;
let copilotPath: string;

beforeEach(async () => {
    home = await fsPromises.mkdtemp(path.join(os.tmpdir(), 'dbmcp-home-'));
    claudePath = path.join(home, '.claude.json');
    copilotPath = path.join(home, '.copilot/mcp-config.json');
    (os.homedir as jest.Mock).mockReturnValue(home);
});

afterEach(async () => {
    await fsPromises.rm(home, { recursive: true, force: true });
});

const read = async (file: string): Promise<Record<string, unknown>> =>
    JSON.parse(await fsPromises.readFile(file, 'utf-8'));

async function write(file: string, body: unknown): Promise<void> {
    await fsPromises.mkdir(path.dirname(file), { recursive: true });
    await fsPromises.writeFile(file, typeof body === 'string' ? body : JSON.stringify(body));
}

async function entryOf(file: string): Promise<Record<string, unknown>> {
    return ((await read(file)).mcpServers as Record<string, Record<string, unknown>>)['demo-builder'];
}

describe('ensureGlobalMcp — adding the entry', () => {
    it('adds it to every agent that keeps a user config, and answers what it wrote', async () => {
        const written = await ensureGlobalMcp(DIST, NODE);

        expect(written).toStrictEqual([claudePath, copilotPath]);
        const entry = { command: NODE, args: [PROXY] };
        expect((await read(claudePath)).mcpServers).toStrictEqual({ 'demo-builder': entry });
        expect((await read(copilotPath)).mcpServers).toStrictEqual({ 'demo-builder': entry });
    });

    it('adds it where an SC never had it, beside their other servers', async () => {
        // Always on: there is no opt-in any more, and no earlier "no" to respect (owner, 2026-12-08).
        await write(claudePath, { mcpServers: { serena: { command: 'uvx', args: ['serena'] } } });

        await ensureGlobalMcp(DIST, NODE);

        const servers = (await read(claudePath)).mcpServers as Record<string, unknown>;
        expect(servers.serena).toEqual({ command: 'uvx', args: ['serena'] });
        expect(servers['demo-builder']).toEqual({ command: NODE, args: [PROXY] });
    });

    it('writes the entry in discovery mode, with no pinned socket', async () => {
        await ensureGlobalMcp(DIST, NODE);

        expect(await entryOf(claudePath)).not.toHaveProperty('env');
    });

    it('preserves every other field and every other MCP server', async () => {
        await write(claudePath, {
            numStartups: 42,
            claudeAiMcpEverConnected: ['da-live'],
            mcpServers: { 'other-server': { command: 'other', args: [] } },
        });
        await write(copilotPath, { mcpServers: { other: { command: 'x' } }, somethingElse: 1 });

        await ensureGlobalMcp(DIST, NODE);

        const claude = await read(claudePath);
        expect(claude.numStartups).toBe(42);
        expect(claude.claudeAiMcpEverConnected).toEqual(['da-live']);
        expect(claude.mcpServers).toMatchObject({ 'other-server': { command: 'other', args: [] } });
        const copilot = await read(copilotPath);
        expect(copilot.somethingElse).toBe(1);
        expect(Object.keys(copilot.mcpServers as object).sort()).toStrictEqual([
            'demo-builder',
            'other',
        ]);
    });

    it('creates the Copilot config directory when it does not exist yet', async () => {
        await ensureGlobalMcp(DIST, NODE);

        await expect(fsPromises.access(copilotPath)).resolves.toBeUndefined();
    });

    // `~/.claude.json` is hand-edited by people and written by other tools, so
    // `mcpServers` can be there and still be unusable.
    it.each([
        ['no mcpServers', { numStartups: 3 }],
        ['a null mcpServers', { mcpServers: null }],
        ['a non-object mcpServers', { mcpServers: 'nope' }],
    ])('replaces %s with a real map', async (_label, body) => {
        await write(claudePath, body);

        await ensureGlobalMcp(DIST, NODE);

        expect((await read(claudePath)).mcpServers).toEqual({
            'demo-builder': { command: NODE, args: [PROXY] },
        });
    });
});

describe('ensureGlobalMcp — a malformed file', () => {
    it('refuses it rather than overwriting it, and still does the other agent', async () => {
        await write(copilotPath, '{ not json');

        await expect(ensureGlobalMcp(DIST, NODE)).rejects.toThrow(/malformed/);

        await expect(fsPromises.readFile(copilotPath, 'utf-8')).resolves.toBe('{ not json');
        expect(await entryOf(claudePath)).toEqual({ command: NODE, args: [PROXY] });
    });
});

/**
 * The entry embeds the extension's VERSIONED dist path, so every update invalidates it. A stale
 * entry once made Claude Code refuse to add any server ("conflicting scopes", 2026-08-13).
 */
describe('ensureGlobalMcp — a stale entry', () => {
    it.each([
        ['a previous version', { command: NODE, args: [path.join(OLD, 'mcp-proxy.js')] }],
        ['the RETIRED standalone server', { command: NODE, args: [path.join(DIST, 'mcp-server.js')] }],
        ['no args at all', { command: NODE }],
        ['an empty args array', { command: NODE, args: [] }],
        [
            'this build FIRST but extra args',
            { command: process.execPath, args: [PROXY, '--socket=/tmp/pinned.sock'] },
        ],
        [
            'a node binary that is gone',
            { command: '/gone/versions/node/v22.0.0/bin/node', args: [PROXY] },
        ],
    ])('rewrites an entry with %s', async (_label, stale) => {
        await write(claudePath, { mcpServers: { 'demo-builder': stale } });

        const written = await ensureGlobalMcp(DIST, NODE);

        expect(written).toContain(claudePath);
        expect(await entryOf(claudePath)).toStrictEqual({ command: NODE, args: [PROXY] });
    });

    it('rewrites with the node binary it was HANDED, not one it resolves itself', async () => {
        const handed = '/handed/in/by/the/caller/node';
        await write(claudePath, {
            mcpServers: { 'demo-builder': { command: NODE, args: [path.join(OLD, 'mcp-proxy.js')] } },
        });

        await ensureGlobalMcp(DIST, handed);

        expect(await entryOf(claudePath)).toStrictEqual({ command: handed, args: [PROXY] });
    });
});

describe('ensureGlobalMcp — a current entry', () => {
    it('leaves it untouched, without rewriting the file', async () => {
        // Churning a user-owned file on every start is its own defect. `process.execPath` because an
        // absolute `command` must exist to count as current.
        const current = { 'demo-builder': { command: process.execPath, args: [PROXY] } };
        await write(claudePath, { numStartups: 7, mcpServers: current });
        await write(copilotPath, { mcpServers: current });
        const before = await fsPromises.readFile(claudePath, 'utf-8');

        expect(await ensureGlobalMcp(DIST, NODE)).toStrictEqual([]);
        expect(await fsPromises.readFile(claudePath, 'utf-8')).toBe(before);
    });

    it('leaves a bare command name alone rather than guessing', async () => {
        // `node` on PATH is not something access() can check, and a phantom repair is worse than a
        // missed one.
        const bare = { 'demo-builder': { command: 'node', args: [PROXY] } };
        await write(claudePath, { mcpServers: bare });
        await write(copilotPath, { mcpServers: bare });

        expect(await ensureGlobalMcp(DIST, NODE)).toStrictEqual([]);
    });
});
