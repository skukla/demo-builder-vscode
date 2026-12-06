/**
 * read_debug_logs at its edges: a time window with only one end, bounds that land exactly on a
 * line's stamp, filter terms that carry nothing, the header an agent reads first, the byte cap
 * when reading from the start, and the inputs the declaration accepts.
 */

import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { fakeServer, registerDiagnosticsTools, writeDebugLog } from './diagnosticsTools.testUtils';

const DAY = [
    '2026-11-06 09:10:00.000 [info] early',
    '2026-11-06 09:20:00.000 [info] middle',
    '2026-11-06 09:30:00.000 [info] late',
];

describe('read_debug_logs — the edges', () => {
    let logDir: string;

    beforeEach(() => {
        logDir = fs.mkdtempSync(path.join(os.tmpdir(), 'db-diag-bounds-'));
    });

    afterEach(() => {
        fs.rmSync(logDir, { recursive: true, force: true });
    });

    async function read(lines: string[], args?: unknown): Promise<string> {
        writeDebugLog(logDir, lines);
        const server = fakeServer();
        registerDiagnosticsTools(server, logDir);
        return (await server.text('read_debug_logs', args)).content[0].text;
    }

    describe('a window with one end', () => {
        it('reads everything from since onward when no until is given', async () => {
            const text = await read(DAY, { since: '2026-11-06 09:20' });

            expect(text).toContain('last 2 of 2 lines');
            expect(text).toContain('middle\n2026-11-06 09:30:00.000 [info] late');
        });

        it('reads everything before until when no since is given', async () => {
            const text = await read(DAY, { until: '2026-11-06 09:30' });

            expect(text).toContain('last 2 of 2 lines');
            expect(text).toContain('early\n2026-11-06 09:20:00.000 [info] middle');
        });
    });

    describe('a bound on a line\'s exact stamp', () => {
        it('keeps the line stamped exactly at since', async () => {
            const text = await read(DAY, { since: '2026-11-06 09:20:00.000' });

            expect(text).toContain('[info] middle');
        });

        it('leaves out the line stamped exactly at until', async () => {
            const text = await read(DAY, { until: '2026-11-06 09:20:00.000' });

            expect(text).toContain('last 1 of 1 lines');
            expect(text).not.toContain('middle');
        });
    });

    it('leaves out unstamped lines that come before the first stamp in a window', async () => {
        const text = await read(['    at an orphaned stack line', ...DAY], {
            since: '2026-11-06 09:00',
        });

        expect(text).toContain('last 3 of 3 lines');
        expect(text).not.toContain('orphaned');
    });

    // A date inside a follow-on line (a JSON dump's own field) is not the line's stamp.
    it('keeps a follow-on line with its stamped line even when it mentions a date', async () => {
        const text = await read(
            [
                '2026-11-06 09:20:00.000 [info] payload',
                '    {"createdAt":"2026-11-06 09:00:00"}',
            ],
            { since: '2026-11-06 09:15' },
        );

        expect(text).toContain('last 2 of 2 lines');
        expect(text).toContain('{"createdAt":"2026-11-06 09:00:00"}');
    });

    describe('filter terms that say nothing', () => {
        it('reads every line for an empty filter, with a header that names no terms', async () => {
            const text = await read(['alpha', 'beta'], { filter: '' });

            expect(text.split('\n')[0]).toBe('--- last 2 of 2 lines (Demo Builder Debug Logs.log) ---');
        });

        it('drops empty terms from a list, so they neither match every line nor show in the header', async () => {
            const text = await read(['[Mesh] idle', '[Data Installer] started'], {
                filter: ['', 'mesh'],
            });

            expect(text.split('\n')[0]).toBe(
                '--- last 1 of 1 lines matching "mesh" (Demo Builder Debug Logs.log) ---',
            );
        });
    });

    it('heads an unfiltered read with the count and the file, nothing else', async () => {
        const text = await read(['one', 'two', 'three']);

        expect(text.split('\n')[0]).toBe('--- last 3 of 3 lines (Demo Builder Debug Logs.log) ---');
    });

    // 374-character lines: 120 of them fill the 45,000-byte budget exactly (see the main suite).
    it('applies the byte cap from the start when reading from the start', async () => {
        const lines = Array.from({ length: 130 }, (_, i) => `${i}`.padEnd(374, 'x'));

        const text = await read(lines, { lines: 130, fromStart: true });

        expect(text).toContain('first 119 of 130 lines');
        expect(text).toContain('0'.padEnd(374, 'x'));
        expect(text).not.toContain('129'.padEnd(374, 'x'));
    });
});

describe('read_debug_logs — what the declaration accepts', () => {
    function inputs() {
        const server = fakeServer();
        registerDiagnosticsTools(server, '/tmp/whatever');
        return server.def('read_debug_logs').inputSchema!;
    }

    it.each(['since', 'until'])('takes a %s no longer than a full stamp', (key) => {
        const bound = inputs()[key];

        expect(bound.safeParse('2026-11-06 09:30:00.000').success).toBe(true);
        expect(bound.safeParse('2026-11-06 09:30:00.0000').success).toBe(false);
    });

    // An input with no description is one the agent has to guess at.
    it('tells the agent what every input is for', () => {
        for (const [key, schema] of Object.entries(inputs())) {
            expect({ key, described: (schema.description ?? '').length > 0 }).toEqual({
                key,
                described: true,
            });
        }
    });
});
