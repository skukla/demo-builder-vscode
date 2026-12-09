/**
 * `probe.mjs wait` — wait out a window reload instead of a hand-typed loop — run as a real child
 * process against a stand-in server on a real Unix socket.
 *
 * What it must get right: a socket that is not there YET is a reason to keep waiting, a server about
 * to restart is not a ready one even when its build is the same, and a wait that runs out fails and
 * says what it last saw. A wait holds a server for 4 seconds before it calls it ready.
 */

import { spawn } from 'child_process';
import * as fs from 'fs';
import * as net from 'net';
import * as os from 'os';
import * as path from 'path';

const PROBE = path.resolve(__dirname, '../../.claude/skills/mcp-live-probe/probe.mjs');

const SLOW = 30_000;

let dir: string;
let servers: net.Server[];

beforeEach(() => {
    // Short on purpose: a Unix socket path over 103 characters does not bind.
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dbw-'));
    servers = [];
});

afterEach(async () => {
    await Promise.all(servers.map((s) => new Promise((resolve) => s.close(resolve))));
    fs.rmSync(dir, { recursive: true, force: true });
});

/**
 * A server that answers the MCP handshake with whatever build `version` names at that moment.
 * `dropAfterMs` closes a connection that long after its answer, as a host that restarts does.
 */
async function serve(version: () => string, dropAfterMs: () => number | undefined = () => undefined): Promise<void> {
    const server = net.createServer((socket) => {
        socket.on('error', () => undefined);
        socket.once('data', () => {
            const result = { serverInfo: { name: 'demo-builder', version: version() } };
            socket.write(`${JSON.stringify({ jsonrpc: '2.0', id: 1, result })}\n`);
            const drop = dropAfterMs();
            if (drop !== undefined) setTimeout(() => socket.destroy(), drop);
        });
    });
    servers.push(server);
    await new Promise<void>((resolve) => server.listen(path.join(dir, 'a.sock'), resolve));
}

function wait(...args: string[]): Promise<{ code: number | null; out: string; err: string }> {
    return new Promise((resolve) => {
        const child = spawn(process.execPath, [PROBE, 'wait', ...args], {
            env: { ...process.env, DEMO_BUILDER_MCP_SOCKET_DIR: dir },
        });
        let out = '';
        let err = '';
        child.stdout.on('data', (d) => (out += d));
        child.stderr.on('data', (d) => (err += d));
        child.on('close', (code) => resolve({ code, out, err }));
    });
}

describe('probe.mjs wait', () => {
    it('keeps waiting while there is no socket, and answers once the server is there', async () => {
        const waiting = wait('--timeout', '8');
        await new Promise((resolve) => setTimeout(resolve, 600));
        await serve(() => 'develop@aaa1111');

        const { code, out } = await waiting;

        expect(code).toBe(0);
        expect(out).toContain('serving: develop@aaa1111');
    }, SLOW);

    it('does not call a server ready that goes away right after its answer', async () => {
        let asked = 0;
        await serve(
            () => `develop@aaa1111+ built ${++asked}`,
            () => (asked === 1 ? 750 : undefined)
        );

        const { code, out } = await wait('aaa1111', '--timeout', '15');

        expect(code).toBe(0);
        expect(out).toContain('develop@aaa1111+ built 2');
    }, SLOW);

    it('does not take the old build for the new one', async () => {
        let asked = 0;
        await serve(() => (++asked === 1 ? 'develop@aaa1111' : 'develop@bbb2222'));

        const { code, out } = await wait('bbb2222', '--timeout', '8');

        expect(code).toBe(0);
        expect(out).toContain('develop@bbb2222');
        expect(asked).toBe(2);
    }, SLOW);

    it('fails when the time runs out, naming the build that did answer', async () => {
        await serve(() => 'develop@aaa1111');

        const { code, err } = await wait('bbb2222', '--timeout', '1');

        expect(code).toBe(1);
        expect(err).toContain('a build with "bbb2222": the server answering is develop@aaa1111');
    });

    it('fails when no server ever came, saying there is no socket', async () => {
        const { code, err } = await wait('--timeout', '1');

        expect(code).toBe(1);
        expect(err).toContain('No sockets in');
    });

    it('stops at once when there are two sockets, which waiting does not fix', async () => {
        fs.writeFileSync(path.join(dir, 'a.sock'), '');
        fs.writeFileSync(path.join(dir, 'b.sock'), '');

        const { code, err } = await wait('--timeout', '1');

        expect(code).toBe(1);
        expect(err).toContain('Ambiguous: 2 sockets');
        // A wait that ran out says how long it waited. This one never waited.
        expect(err).not.toContain('waited');
    });
});
