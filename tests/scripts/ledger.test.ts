/**
 * scripts/ledger.py (reflect proposal 5, 2026-11-16): the tool that edits the two line-keyed
 * ledgers. Driven for real against a throwaway copy (LEDGER_ROOT), so a change that broke a
 * subcommand, or rewrote a file in another format, fails here.
 */

import { execFileSync } from 'child_process';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';

const SCRIPT = path.join(__dirname, '..', '..', 'scripts', 'ledger.py');

interface Run {
    code: number;
    out: string;
}

function ledger(root: string, ...args: string[]): Run {
    try {
        const out = execFileSync('python3', [SCRIPT, ...args], {
            env: { ...process.env, LEDGER_ROOT: root },
            encoding: 'utf-8',
        });
        return { code: 0, out };
    } catch (error) {
        const failed = error as { status: number; stdout: string };
        return { code: failed.status, out: failed.stdout };
    }
}

function write(root: string, rel: string, text: string): void {
    fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
    fs.writeFileSync(path.join(root, rel), text);
}

const read = (root: string, rel: string): string => fs.readFileSync(path.join(root, rel), 'utf-8');
const PROGRESS = 'tests/sop/progress-surface.ledger.json';
const MUTATION = 'scripts/mutation-equivalents.ledger.json';

let root: string;

beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'ledger-'));
    write(root, 'src/a.ts', 'const x = 1;\nif (x) {\n    run();\n}\n');
    write(
        root,
        PROGRESS,
        `${JSON.stringify({ _what: 'w', directProgress: {}, blockingDialogs: { 'src/a.ts:1': 'one', 'src/a.ts:3': 'two' } }, null, 4)}\n`
    );
    write(
        root,
        MUTATION,
        `${JSON.stringify({ _what: 'w', entries: [{ module: 'src/a.ts', anchors: ['run();'], mutants: 1 }] }, null, 4)}\n`
    );
});

afterEach(() => fs.rmSync(root, { recursive: true, force: true }));

describe('scripts/ledger.py', () => {
    it('lists and checks clean ledgers', () => {
        expect(ledger(root, 'list', 'progress')).toEqual({
            code: 0,
            out: expect.stringContaining('2 row(s)'),
        });
        expect(ledger(root, 'check', 'mutation').code).toBe(0);
        expect(ledger(root, 'check', 'progress').code).toBe(0);
    });

    it('moves a row to its new line, keeping its place and the file format', () => {
        const before = read(root, PROGRESS);

        expect(
            ledger(root, 'move', 'progress', 'blockingDialogs:src/a.ts:1', 'src/a.ts:2').code
        ).toBe(0);

        expect(Object.keys(JSON.parse(read(root, PROGRESS)).blockingDialogs)).toEqual([
            'src/a.ts:2',
            'src/a.ts:3',
        ]);
        expect(read(root, PROGRESS)).toBe(before.replace('"src/a.ts:1"', '"src/a.ts:2"'));
    });

    it('refuses a duplicate, and writes nothing on a dry run', () => {
        const before = read(root, PROGRESS);

        expect(
            ledger(
                root,
                'add',
                'progress',
                JSON.stringify({ section: 'blockingDialogs', key: 'src/a.ts:1', reason: 'r' })
            )
        ).toEqual({
            code: 2,
            out: expect.stringContaining('already there'),
        });
        expect(
            ledger(root, 'remove', 'progress', 'blockingDialogs:src/a.ts:1', '--dry-run').code
        ).toBe(0);
        expect(read(root, PROGRESS)).toBe(before);
    });

    it('rewrites one text field in place, and refuses a field it does not own', () => {
        const before = read(root, MUTATION);

        expect(ledger(root, 'set', 'mutation', '0', 'reason', 'the `run();` call').code).toBe(0);
        expect(JSON.parse(read(root, MUTATION)).entries[0].reason).toBe('the `run();` call');

        expect(ledger(root, 'set', 'mutation', '0', 'module', 'src/b.ts')).toEqual({
            code: 2,
            out: expect.stringContaining('fields reason, decision, near'),
        });
        expect(read(root, MUTATION)).not.toBe(before);
    });

    it('refuses an entry that is not there, writing nothing', () => {
        const before = read(root, MUTATION);

        for (const index of ['5', '-1']) {
            expect(ledger(root, 'set', 'mutation', index, 'reason', 'r')).toEqual({
                code: 2,
                out: expect.stringContaining('no entry'),
            });
        }
        write(root, 'changes.json', JSON.stringify([{ reason: 'no index' }]));
        expect(ledger(root, 'set', 'mutation', path.join(root, 'changes.json')).code).toBe(2);
        expect(read(root, MUTATION)).toBe(before);
    });

    it('rewrites many entries from one file', () => {
        write(root, 'changes.json', JSON.stringify([{ index: 0, reason: 'r2', decision: 'd2' }]));

        expect(ledger(root, 'set', 'mutation', path.join(root, 'changes.json')).code).toBe(0);
        expect(JSON.parse(read(root, MUTATION)).entries[0]).toEqual(
            expect.objectContaining({ reason: 'r2', decision: 'd2' })
        );
    });

    it('refuses a reason that cites a line number (PL-134)', () => {
        ledger(root, 'set', 'mutation', '0', 'reason', 'the guard on line 2 already returned');

        expect(ledger(root, 'check', 'mutation')).toEqual({
            code: 1,
            out: expect.stringContaining('cites a line number (line 2)'),
        });
    });

    it('pins an entry on a repeated line to its closest unique neighbour (PL-135)', () => {
        write(root, 'src/a.ts', 'const a = 1;\nreturn false;\nconst b = 2;\nreturn false;\n');
        ledger(root, 'remove', 'mutation', '0');
        ledger(
            root,
            'add',
            'mutation',
            JSON.stringify({ module: 'src/a.ts', anchors: ['return false;'], line: 4, mutants: 1 })
        );

        expect(ledger(root, 'check', 'mutation')).toEqual({
            code: 1,
            out: expect.stringContaining('repeats in the module and the entry has no `near`'),
        });
        expect(ledger(root, 'pin', 'mutation').code).toBe(0);
        expect(JSON.parse(read(root, MUTATION)).entries[0]).toEqual(
            expect.objectContaining({ line: 4, near: 'const b = 2;' })
        );
        expect(ledger(root, 'check', 'mutation').code).toBe(0);

        // The line moved onto the OTHER `return false;`: the anchor still matches, the neighbour does not.
        write(
            root,
            'src/a.ts',
            'return false;\nconst a = 1;\nreturn false;\n\n\n\n\n\nconst b = 2;\n'
        );
        ledger(root, 'move', 'mutation', '0', '1');
        expect(ledger(root, 'check', 'mutation')).toEqual({
            code: 1,
            out: expect.stringContaining('more than 5 lines from line 1'),
        });
    });

    it('CONTROL: check names a stale row', () => {
        ledger(root, 'move', 'progress', 'blockingDialogs:src/a.ts:3', 'src/a.ts:99');
        ledger(root, 'remove', 'mutation', '0');
        ledger(
            root,
            'add',
            'mutation',
            JSON.stringify({ module: 'src/a.ts', anchors: ['run();'], line: 1, mutants: 1 })
        );

        expect(ledger(root, 'check', 'progress')).toEqual({
            code: 1,
            out: expect.stringContaining('past the end of the file'),
        });
        expect(ledger(root, 'check', 'mutation')).toEqual({
            code: 1,
            out: expect.stringContaining('line 1 is not the anchor'),
        });
    });
});
