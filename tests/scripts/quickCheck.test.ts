/**
 * The `quick_check` tool (reflect proposals R-45, R-46, R-47).
 *
 * Most of this is the planted-bug run, because it edits source files: every way out of it has to
 * put the file back, and it must never overwrite someone's edit. Each case runs in a throwaway
 * folder. Starting jest, tsc and eslint is left to the tool itself.
 */

import { spawn, spawnSync, type ChildProcess } from 'child_process';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import {
    CouldNotRun,
    STATE,
    changedFiles,
    fileSizes,
    mutate,
    pathsNotRun,
    readReport,
    restoreLeftover,
    type JestReport,
    type TestReading,
} from '../../scripts/lib/quickCheck';
import { runGit } from '../helpers/realGit';

const SCRIPT = path.join(__dirname, '../../scripts/quickCheck.mjs');
const FILE = 'src/sum.ts';
const SOURCE = 'export const sum = (a: number, b: number) => a + b;\n';
const BUG = { file: FILE, oldText: 'a + b', newText: 'a - b' };
const PLANTED = SOURCE.replace('a + b', 'a - b');

const GREEN: TestReading = { ran: 2, failed: 0, broken: 0, exitCode: 0, passed: true, lines: ['green'] };
const RED: TestReading = { ran: 2, failed: 1, broken: 0, exitCode: 1, passed: false, lines: ['red'] };
const NOT_LOADED: TestReading = { ran: 0, failed: 0, broken: 1, exitCode: 1, passed: false, lines: ['no load'] };

let root: string;
const at = (file: string) => path.join(root, file);
const read = (file: string) => fs.readFileSync(at(file), 'utf8');
const write = (file: string, text: string) => {
    fs.mkdirSync(path.dirname(at(file)), { recursive: true });
    fs.writeFileSync(at(file), text);
};

beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'quick-check-'));
    write(FILE, SOURCE);
});

afterEach(() => {
    fs.rmSync(root, { recursive: true, force: true });
});

/** A test run that answers these readings in turn and notes what the file said each time. */
function runs(...readings: TestReading[]) {
    const seen: string[] = [];
    const run = async () => {
        seen.push(read(FILE));
        return readings[seen.length - 1];
    };
    return { run, seen };
}

describe('mutate', () => {
    it('runs on the clean file, then on the bug, and puts the file back', async () => {
        const { run, seen } = runs(GREEN, RED);

        const result = await mutate(root, BUG, run);

        expect({ seen, verdict: result.verdict, now: read(FILE), record: fs.existsSync(at(STATE)) }).toStrictEqual({
            seen: [SOURCE, PLANTED],
            verdict: 'caught',
            now: SOURCE,
            record: false,
        });
    });

    it.each([
        ['missed', GREEN],
        ['broke', NOT_LOADED],
    ])('says %s, and puts the file back', async (verdict, after) => {
        const result = await mutate(root, BUG, runs(GREEN, after).run);

        expect([result.verdict, read(FILE)]).toStrictEqual([verdict, SOURCE]);
    });

    it('puts the file back when the run itself throws', async () => {
        let calls = 0;
        const run = async () => {
            calls += 1;
            if (calls === 2) throw new Error('jest could not start');
            return GREEN;
        };

        await expect(mutate(root, BUG, run)).rejects.toThrow('jest could not start');
        expect([read(FILE), fs.existsSync(at(STATE))]).toStrictEqual([SOURCE, false]);
    });

    it('says where the original is when the run throws after an edit', async () => {
        let calls = 0;
        const run = async () => {
            calls += 1;
            if (calls === 1) return GREEN;
            write(FILE, 'edited meanwhile\n');
            throw new CouldNotRun('another jest run is going');
        };

        await expect(mutate(root, BUG, run)).rejects.toThrow(/another jest run[^]*CHANGED .* left alone/);
        expect(read(FILE)).toBe('edited meanwhile\n');
    });

    it('is on record from its first run, so no other job starts beside it', async () => {
        const onRecord: boolean[] = [];
        const run = async () => {
            onRecord.push(fs.existsSync(at(STATE)));
            return GREEN;
        };

        await mutate(root, BUG, run);

        expect([onRecord, fs.existsSync(at(STATE))]).toStrictEqual([[true, true], false]);
    });

    it('plants nothing when the tests already fail, or none ran', async () => {
        const none: TestReading = { ran: 0, failed: 0, broken: 0, exitCode: 0, passed: false, lines: [] };
        const failing = runs(RED);
        const empty = runs(none);

        await expect(mutate(root, BUG, failing.run)).rejects.toThrow(/fail before the bug is planted/);
        await expect(mutate(root, BUG, empty.run)).rejects.toThrow(/No test ran/);
        expect([failing.seen, empty.seen]).toStrictEqual([[SOURCE], [SOURCE]]);
    });

    it('refuses text that is missing, repeated or unchanged, and a file outside the repo', async () => {
        const { run, seen } = runs();
        const refused = (bug: Partial<typeof BUG>) => mutate(root, { ...BUG, ...bug }, run);

        await expect(refused({ oldText: 'nowhere' })).rejects.toThrow(/exactly once. It is there 0 times/);
        await expect(refused({ oldText: 'number' })).rejects.toThrow(/exactly once. It is there 2 times/);
        await expect(refused({ newText: 'a + b' })).rejects.toThrow(CouldNotRun);
        await expect(refused({ file: '../x.ts' })).rejects.toThrow(/outside the repo/);
        await expect(refused({ file: 'src/gone.ts' })).rejects.toThrow(/No such file/);
        expect([seen, read(FILE)]).toStrictEqual([[], SOURCE]);
    });

    it('plants nothing over an edit saved during the first run', async () => {
        const run = async () => {
            write(FILE, 'edited meanwhile\n');
            return GREEN;
        };

        await expect(mutate(root, BUG, run)).rejects.toThrow(/changed during the first run/);
        expect([read(FILE), fs.existsSync(at(STATE))]).toStrictEqual(['edited meanwhile\n', false]);
    });

    it("plants text holding $& as it is written, and leaves someone's edit alone", async () => {
        const seen: string[] = [];
        const run = async () => {
            seen.push(read(FILE));
            if (seen.length === 2) write(FILE, 'edited meanwhile\n');
            return seen.length === 1 ? GREEN : RED;
        };

        const result = await mutate(root, { ...BUG, newText: '$&' }, run);

        expect(seen[1]).toContain('=> $&;');
        expect([read(FILE), result.restored]).toStrictEqual(['edited meanwhile\n', expect.stringMatching(/CHANGED .* left alone/)]);
        const kept = /in (\S+)\.$/.exec(result.restored)?.[1] ?? '';
        expect(read(kept)).toBe(SOURCE);
    });
});

describe('restoreLeftover', () => {
    const leave = (pid: number) => {
        write(STATE, JSON.stringify({ file: FILE, original: SOURCE, planted: PLANTED, pid }));
        write(FILE, PLANTED);
    };
    let other: ChildProcess | undefined;
    afterEach(() => {
        other?.kill('SIGKILL');
        other = undefined;
    });

    it('puts back what a killed run left, and says so', () => {
        // Pid 1 is always alive and never a quick_check run, as a pid used again would be.
        leave(1);

        expect(restoreLeftover(root)).toMatch(/mutate that was stopped. src\/sum.ts is as it was/);
        expect([read(FILE), fs.existsSync(at(STATE))]).toStrictEqual([SOURCE, false]);
    });

    it('refuses while the run that planted it is still going', async () => {
        const child = spawn(process.execPath, ['-e', 'console.log(1); setInterval(() => {}, 1000)', 'quickCheck.mjs']);
        other = child;
        await new Promise((ready) => child.stdout.once('data', ready));
        leave(child.pid ?? 0);

        expect(() => restoreLeftover(root)).toThrow(/a bug in src\/sum.ts right now/);
        expect(read(FILE)).toBe(PLANTED);
    });

    it('CONTROL: does nothing when there is no record', () => {
        expect([restoreLeftover(root), read(FILE)]).toStrictEqual([undefined, SOURCE]);
    });
});

describe('readReport', () => {
    const report = (over: Partial<JestReport>): JestReport => ({
        numPassedTests: 0,
        numFailedTests: 0,
        numPendingTests: 0,
        numPassedTestSuites: 0,
        numFailedTestSuites: 0,
        numRuntimeErrorTestSuites: 0,
        testResults: [],
        ...over,
    });
    const failing = (n: number) =>
        Array.from({ length: n }, (_, i) => ({
            ancestorTitles: ['sum'],
            title: `case ${i}`,
            status: 'failed',
            failureMessages: [
                `${'\u001b[31mexpected 3\u001b[39m\n'.repeat(40)}    at run (/r/node_modules/jest-circus/run.js:1:1)`,
            ],
        }));
    const suite = (assertionResults: JestReport['testResults'][number]['assertionResults'], message = '') => ({
        // jest names a file by its real path; the throwaway root is reached through a link on macOS.
        name: path.join(fs.realpathSync(root), 'tests/sum.test.ts'),
        status: 'failed',
        message,
        assertionResults,
    });

    it('names each failing test with the start of its message, colours off', () => {
        const got = readReport(root, report({ numPassedTests: 3, numFailedTests: 1, testResults: [suite(failing(1))] }), 1);

        expect(got).toMatchObject({ ran: 4, failed: 1, passed: false });
        expect(got.lines[1]).toMatch(/^FAIL tests\/sum.test.ts\n {2}sum > case 0\n {4}expected 3\n/);
        // 40 lines, 25 shown; the library's stack line is not one of them.
        expect(got.lines[1]).toContain('... 15 more line(s)');
    });

    it('cuts a long list of failures and says how many are left', () => {
        const got = readReport(root, report({ numFailedTests: 12, testResults: [suite(failing(12))] }), 1);

        expect([got.lines.length, got.lines.at(-1)]).toStrictEqual([12, '... and 2 more failure(s), in the log.']);
    });

    it('shows a suite that did not load', () => {
        const got = readReport(root, report({ numRuntimeErrorTestSuites: 1, testResults: [suite([], 'Cannot find module x')] }), 1);

        expect([got.broken, got.passed, got.lines[1]]).toStrictEqual([
            1,
            false,
            'FAIL tests/sum.test.ts: the suite did not load\n    Cannot find module x',
        ]);
    });

    it('names a path no test file ran under, beside one that did', () => {
        const one = report({ testResults: [suite([])] });

        expect(pathsNotRun(root, one, ['tests/sum.test.ts', './tests', 'tests/sum', 'src/sum.ts'])).toStrictEqual([
            'tests/sum',
            'src/sum.ts',
        ]);
        expect(pathsNotRun(root, one, ['.'])).toStrictEqual([]);
    });

    it('never calls it a pass when no test ran, jest failed, or there is no report', () => {
        const passed = [
            readReport(root, report({ numPendingTests: 9 }), 0),
            readReport(root, report({ numPassedTests: 9 }), 1),
            readReport(root, undefined, 0),
            readReport(root, report({ numPassedTests: 9 }), 0), // CONTROL
        ].map((r) => r.passed);

        expect(passed).toStrictEqual([false, false, false, true]);
    });
});

describe('what check looks at', () => {
    it('changed and new files, never deleted or ignored ones, whatever their names', () => {
        runGit(root, root, 'init', '-q');
        write('.gitignore', 'ignored.ts\n');
        write('src/gone.ts', 'x\n');
        write('src/same.ts', 'x\n');
        runGit(root, root, 'add', '-A');
        runGit(root, root, 'commit', '-qm', 'start');
        write(FILE, PLANTED);
        write('src/a new file.ts', 'x\n');
        write('ignored.ts', 'x\n');
        fs.rmSync(at('src/gone.ts'));

        expect(changedFiles(root)).toStrictEqual(['src/a new file.ts', FILE]);
    });

    it('shows a size only where a limit is stated, the fullest file first', () => {
        write('src/services/small.ts', '\n'.repeat(9));
        write('src/ui/Big.tsx', '\n'.repeat(400));
        write('src/services/types.ts', '\n'.repeat(900));

        expect(fileSizes(root, ['src/services/small.ts', 'src/ui/Big.tsx', 'src/services/types.ts', FILE])).toStrictEqual([
            { file: 'src/ui/Big.tsx', limit: 350, lines: 401 },
            { file: 'src/services/small.ts', limit: 400, lines: 10 },
        ]);
    });
});

describe('the command', () => {
    const run = (args: string[], env: Record<string, string> = {}) =>
        spawnSync('node', [SCRIPT, ...args], {
            encoding: 'utf8',
            env: { ...process.env, DBV_QUICK_CHECK_ROOT: root, ...env },
        });

    it('help exits 0; anything it cannot run exits 2 and says why', () => {
        const got = [
            run(['help']),
            run([]),
            run(['toString']),
            run(['test']),
            run(['test', FILE, '-t']),
            run(['test', 'tests/typo.test.ts']),
            run(['mutate', FILE, '--old', 'a + b', '--new', 'a - b', FILE, 'tests/typo.test.ts']),
            run(['check', '--nope']),
            run(['check', 'src/no-such-file.ts']),
            run(['check', 'src']),
            run(['mutate', FILE, '--old', 'x', 'src']),
        ].map((r) => [r.status, /^(COULD NOT RUN: .{12})?/.exec(r.stderr)?.[0] ?? '']);

        expect(got).toStrictEqual([
            [0, ''],
            [2, 'COULD NOT RUN: Name a job: '],
            [2, 'COULD NOT RUN: Name a job: '],
            [2, 'COULD NOT RUN: Name the tes'],
            [2, 'COULD NOT RUN: -t needs a v'],
            [2, 'COULD NOT RUN: None of the '],
            [2, 'COULD NOT RUN: mutate runs '],
            [2, 'COULD NOT RUN: Unknown opti'],
            [2, 'COULD NOT RUN: No such file'],
            [2, 'COULD NOT RUN: src is a fol'],
            [2, 'COULD NOT RUN: mutate needs'],
        ]);
    });

    it('waits for another jest run, then stops past the limit and names it', () => {
        const ps = at('ps.txt');
        fs.writeFileSync(ps, '900001 node /repo/node_modules/.bin/jest --ci\n');
        write('node_modules/.bin/jest', ''); // installed, so the wait is what stops it

        const got = run(['test', FILE], { DBV_JEST_PS: ps, DBV_QUICK_CHECK_JEST_WAIT_MS: '1' });

        expect([got.status, got.stdout, got.stderr]).toStrictEqual([
            2,
            expect.stringMatching(/^Waiting up to 1 s for another jest run/),
            expect.stringMatching(/^COULD NOT RUN: Waited 1 s for another jest run to end, and it is still in flight[^]*pid 900001/),
        ]);
        // It waits, so the hook's refusal words are not passed on.
        expect(got.stdout + got.stderr).not.toMatch(/Blocked/);
    });

    it('refuses a wait limit that is not a number of milliseconds', () => {
        write('node_modules/.bin/jest', '');

        const got = run(['test', FILE], { DBV_QUICK_CHECK_JEST_WAIT_MS: 'soon' });

        expect([got.status, got.stderr]).toStrictEqual([2, expect.stringMatching(/must be a number of milliseconds, not "soon"/)]);
    });

    it('never waits with a bug planted: the run on the bug refuses at once when jest is held', () => {
        // A tiny repo of its own, using this repo's installed jest. Its test, run on the clean file,
        // makes jest look held from then on, so only the second run (the one on the bug) meets it.
        fs.symlinkSync(path.join(__dirname, '../../node_modules'), at('node_modules'));
        write('jest.config.js', "module.exports = { testEnvironment: 'node', transform: {} };\n");
        write('src/sum.js', 'module.exports = (a, b) => a + b;\n');
        const ps = at('ps.txt');
        write('ps.txt', '1 /sbin/launchd\n');
        write(
            'tests/sum.test.js',
            `require('fs').writeFileSync(${JSON.stringify(ps)}, '900001 node /r/node_modules/.bin/jest\\n');\n` +
                "test('adds', () => expect(require('../src/sum')(1, 1)).toBe(2));\n"
        );

        // A short limit, so a wrong wait shows as one rather than hanging the suite.
        const env = { DBV_JEST_PS: ps, DBV_QUICK_CHECK_JEST_WAIT_MS: '2000' };
        const got = run(['mutate', 'src/sum.js', '--old', 'a + b', '--new', 'a - b', 'tests/sum.test.js'], env);

        expect([got.status, got.stdout, got.stderr]).toStrictEqual([
            2,
            expect.not.stringMatching(/Waiting/),
            expect.stringMatching(/^COULD NOT RUN: Another jest run is in flight, so these tests did not run\.[^]*pid 900001[^]*src\/sum.js is as it was/),
        ]);
        expect(read('src/sum.js')).toBe('module.exports = (a, b) => a + b;\n');
    });

    describe('with no packages installed', () => {
        const PACKAGE = { name: 'empty', version: '1.0.0', scripts: { preinstall: `node -e "require('fs').writeFileSync('ran', '')"` } };
        const LOCK = { name: 'empty', version: '1.0.0', lockfileVersion: 3, requires: true, packages: { '': { name: 'empty', version: '1.0.0' } } };
        let plugins: string;
        beforeEach(() => {
            plugins = at('plugins');
            fs.mkdirSync(plugins);
        });
        const runBare = (args: string[]) => run(args, { DBV_CLAUDE_PLUGINS_DIR: plugins });

        it('reports and stops when the checkout has no package-lock.json', () => {
            write('package.json', JSON.stringify(PACKAGE));

            const got = runBare(['test', FILE]);

            expect([got.status, got.stderr]).toStrictEqual([2, expect.stringMatching(/no package-lock\.json in /)]);
        });

        it("refuses a plugin's live checkout", () => {
            write('package.json', JSON.stringify(PACKAGE));
            write('package-lock.json', JSON.stringify(LOCK));
            write('plugins/known_marketplaces.json', JSON.stringify({ m: { source: { source: 'directory', path: root } } }));

            const got = runBare(['check', FILE]);

            expect([got.status, got.stderr]).toStrictEqual([2, expect.stringMatching(/is the live checkout of a plugin/)]);
        });

        it('runs the real npm ci once, install scripts off, and names its log', () => {
            write('package.json', JSON.stringify(PACKAGE));
            write('package-lock.json', JSON.stringify(LOCK));

            const got = runBare(['test', FILE]);

            const log = path.join(root, 'reports/quick-check/npm-ci.log');
            // The empty project installs no jest, so the run stops after its one try.
            expect([got.status, got.stdout, got.stderr]).toStrictEqual([
                2,
                expect.stringContaining(`running npm ci in ${root} (up to 5 min). Log: ${log}`),
                expect.stringMatching(new RegExp(`^COULD NOT RUN: npm ci ended, but there is still no node_modules/.bin/jest. Its log: ${log}`)),
            ]);
            expect([fs.existsSync(log), fs.existsSync(at('ran'))]).toStrictEqual([true, false]);
        });
    });
});
