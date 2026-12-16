#!/usr/bin/env node
/**
 * The inner-loop checks as one toolbox tool, `quick_check` (reflect proposals R-45, R-46, R-47).
 * HELP below lists its three jobs, which `quick_check help` prints.
 *
 * Why it exists: between 2026-11-16 and 2026-12-02 agents typed the same scaffolding by hand about
 * 1,700 times for jest (redirect, exit code, grep the log) and 360 times for tsc plus eslint on the
 * changed files. Planting a bug to prove a test was a hand-run copy, edit, jest, copy back, where a
 * stop in the middle left the bug in the source.
 *
 * It is for while you work. `checks` is still what a commit needs.
 *
 * Before jest it waits for another jest run to end, up to a limit (R-123). In a checkout with no
 * packages it runs `npm ci` once first (R-124). A test path that is not there is named with the
 * test files nearest it, and the rest still run (R-125).
 *
 * Exit 0 pass (for `mutate`: caught), 1 fail (for `mutate`: not caught), 2 could not run.
 */

import { spawn, spawnSync } from 'node:child_process';
import { closeSync, existsSync, mkdirSync, openSync, readFileSync, rmSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { delimiter, dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const { CouldNotRun, REPORTS, changedFiles, fileSizes, mutate, pathsNotRun, readReport, restoreLeftover } =
    require('./lib/quickCheck.js');
const { JEST_WAIT_LIMIT_MS, JEST_WAIT_POLL_MS, waitForJest } = require('./lib/quickCheckWait.js');
const { ensureInstalled } = require('./lib/quickCheckInstall.js');
const { nearestTests } = require('./lib/quickCheckPaths.js');

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..');
/**
 * The tree to work on. The override is for this tool's own tests: run on the repo, they would read
 * the record of a bug planted to test THEM, and fail whatever the bug was.
 */
const ROOT = process.env.DBV_QUICK_CHECK_ROOT ?? REPO;
const MAX_LINES = 30;
const HELP = `quick_check: the checks to run while you work. Before a commit, run checks.

  check [FILE...] [--fix]
      Typecheck src and tests, eslint the files, and show each file's size against its limit.
      FILE: which files to lint and measure (default: every changed and new file). --fix: eslint --fix.

  test PATH... [-t NAME]
      Run these test files or folders and show the totals and each failure. -t: only tests of that
      name, looked for in all of tests/ when no PATH is given. A PATH that is not there is named,
      with the test files nearest it, and the rest still run.

  mutate FILE --old TEXT --new TEXT PATH... [-t NAME]
      Prove the tests catch a bug: replace the one TEXT in FILE, run the tests, put FILE back.
      Exit 0 when they catch it, 1 when they miss it.

Full logs: ${REPORTS}/`;

/** The flags `allowed` names (true: it takes a value) and the rest, in order. */
function parse(argv, allowed) {
    const flags = {};
    const rest = [];
    for (let i = 0; i < argv.length; i++) {
        const arg = argv[i];
        if (!(arg in allowed)) {
            if (arg.startsWith('-')) throw new CouldNotRun(`Unknown option ${arg}.\n\n${HELP}`);
            rest.push(arg);
        } else if (!allowed[arg]) {
            flags[arg] = true;
        } else {
            if (i + 1 >= argv.length) throw new CouldNotRun(`${arg} needs a value.`);
            flags[arg] = argv[++i];
        }
    }
    return { flags, rest };
}

let child;

/**
 * Run a command in `cwd` with its output in `log` (a path from `cwd`), stopped at `timeoutMs` when
 * one is given. Answers its exit code (null when it was stopped) and whether the limit stopped it.
 */
function runLogged(command, args, { cwd, log, timeoutMs }) {
    mkdirSync(join(cwd, REPORTS), { recursive: true });
    const out = openSync(join(cwd, log), 'w');
    // The npm beside this node first, as the node running this is the one the repo was set up with.
    const env = { ...process.env, PATH: `${dirname(process.execPath)}${delimiter}${process.env.PATH ?? ''}` };
    let timedOut = false;
    let timer;
    return new Promise((done, fail) => {
        child = spawn(command, args, { cwd, env, stdio: ['ignore', out, out] });
        if (timeoutMs !== undefined) {
            timer = setTimeout(() => {
                timedOut = true;
                child.kill('SIGTERM');
            }, timeoutMs);
        }
        child.on('error', (error) => fail(new CouldNotRun(`Could not start ${command}: ${error.message}`)));
        child.on('exit', (code) => done({ code, timedOut }));
    }).finally(() => {
        clearTimeout(timer);
        closeSync(out);
    });
}

/** Run node with its output in a log file. Answers the exit code; null when it was stopped. */
async function runNode(args, log) {
    return (await runLogged(process.execPath, args, { cwd: ROOT, log: join(REPORTS, log) })).code;
}

let installTried = false;

/** Install the packages when jest is missing (R-124): one try in a run, however many jobs ask. */
async function installOnce() {
    if (installTried) return;
    installTried = true;
    const pluginsDir = process.env.DBV_CLAUDE_PLUGINS_DIR; // for this tool's own tests
    await ensureInstalled(ROOT, { run: runLogged, say: (message) => console.log(message), pluginsDir });
}

const logText = (log) => readFileSync(join(ROOT, REPORTS, log), 'utf8').trim();

/** A log's first lines, and where the rest is. */
function firstLines(log) {
    const lines = logText(log).split('\n').filter(Boolean);
    const cut = lines.length - MAX_LINES;
    lines.slice(0, MAX_LINES).forEach((line) => console.log(`  ${line}`));
    if (cut > 0) console.log(`  ... ${cut} more line(s) in ${join(REPORTS, log)}`);
}

/** A path given on the command line, from the repo root; undefined when it is not there. */
function found(name) {
    const path = relative(ROOT, resolve(ROOT, name));
    return path.startsWith('..') || !existsSync(join(ROOT, path)) ? undefined : path;
}

/** A path given on the command line, from the repo root. It must be there. */
function named(name) {
    const path = found(name);
    if (path === undefined) throw new CouldNotRun(`No such file: ${name}`);
    return path;
}

function namedFile(name) {
    const file = named(name);
    if (statSync(join(ROOT, file)).isDirectory()) throw new CouldNotRun(`${name} is a folder. Name its files.`);
    return file;
}

async function check(argv) {
    const { flags, rest } = parse(argv, { '--fix': false });
    const files = rest.length ? rest.map(namedFile) : changedFiles(ROOT);
    const linted = files.filter((f) => /^(src|tests)\/.*\.tsx?$/.test(f));
    await installOnce();
    const tsc = 'node_modules/typescript/bin/tsc';
    const steps = [
        ['typecheck src', [tsc, '--noEmit'], 'tsc-src.log'],
        ['typecheck tests', [tsc, '-p', 'tsconfig.test.json'], 'tsc-tests.log'],
    ];
    if (linted.length) {
        const fix = flags['--fix'] ? ['--fix'] : [];
        const eslint = ['node_modules/eslint/bin/eslint.js', '--no-warn-ignored', ...fix, '--', ...linted];
        // First: --fix rewrites the files the typechecks read.
        steps.unshift([`eslint, ${linted.length} file(s)`, eslint, 'eslint.log']);
    } else {
        console.log(`SKIP  eslint: none of the ${files.length} file(s) is a .ts or .tsx under src/ or tests/`);
    }
    let failed = false;
    for (const [name, args, log] of steps) {
        const code = await runNode(args, log);
        failed ||= code !== 0;
        console.log(code === 0 ? `PASS  ${name}` : `FAIL  ${name} (exit ${code})`);
        // eslint exits 0 on warnings and prints them, and a changed file should have none.
        if (code !== 0 || logText(log)) firstLines(log);
    }
    for (const { file, lines, limit } of fileSizes(ROOT, files)) {
        console.log(`${lines > limit ? 'OVER' : 'size'}  ${lines} of ${limit} lines  ${file}`);
    }
    return failed ? 1 : 0;
}

/**
 * Whether another jest run is going: undefined when not, else what holds it (pid, start, job). The
 * hook rule that asks this for a typed command never sees a tool's own run, so it is asked here.
 * Only its naming of the holder is taken: its message is a refusal, and this tool waits.
 */
function jestHolder() {
    const unnamed = 'a jest run it could not name (ps -Ao pid=,lstart=,command= lists every process)';
    const script = `. "$0"; jest_fact() { true; }; rule_match Bash && printf '%s' "\${JEST_CONCURRENT_HOLDERS:-${unnamed}}"`;
    const rule = join(REPO, '.claude/hooks/rules/15-jest-concurrent.rule');
    const asked = spawnSync('bash', ['-c', script, rule], { cwd: ROOT, encoding: 'utf8' });
    return asked.status === 0 ? asked.stdout.trim() : undefined;
}

/** The wait's limit. The override is for this tool's own tests: a number of milliseconds. */
function jestWaitLimit() {
    const given = process.env.DBV_QUICK_CHECK_JEST_WAIT_MS;
    if (given === undefined) return JEST_WAIT_LIMIT_MS;
    const limitMs = Number(given);
    if (given.trim() === '' || !Number.isFinite(limitMs) || limitMs < 0) {
        throw new CouldNotRun(`DBV_QUICK_CHECK_JEST_WAIT_MS must be a number of milliseconds, not "${given}".`);
    }
    return limitMs;
}

/** Wait for another jest run to end (R-123). */
function waitForOtherJest() {
    const limitMs = jestWaitLimit();
    return waitForJest(jestHolder, {
        limitMs,
        pollMs: JEST_WAIT_POLL_MS,
        now: Date.now,
        sleep: (ms) => new Promise((done) => setTimeout(done, ms)),
        say: (message) => console.log(message),
    });
}

/** jest reads a path as a regular expression; this makes it match only itself. */
const literal = (path) => path.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Refuse at once while another jest run is going: for a run that must not be kept waiting. */
function refuseOtherJest() {
    const held = jestHolder();
    if (held !== undefined) throw new CouldNotRun(`Another jest run is in flight, so these tests did not run.\n${held}`);
}

/** @param wait false: refuse at once rather than wait for another jest run (see plantBug) */
async function runTests(paths, name, wait = true) {
    await installOnce();
    if (wait) await waitForOtherJest();
    else refuseOtherJest();
    const report = join(ROOT, REPORTS, 'jest.json');
    rmSync(report, { force: true }); // an old report must not answer for a run that never wrote one
    const code = await runNode(
        [
            'node_modules/.bin/jest',
            '--no-coverage',
            '--json',
            `--outputFile=${report}`,
            ...(name === undefined ? [] : ['-t', name]),
            '--',
            ...paths.map(literal),
        ],
        'jest.log'
    );
    const read = existsSync(report) ? JSON.parse(readFileSync(report, 'utf8')) : undefined;
    const missed = read ? pathsNotRun(ROOT, read, paths) : [];
    if (missed.length) throw new CouldNotRun(`No test file ran under: ${missed.join(', ')}`);
    return readReport(ROOT, read, code);
}

/** A line naming a path that is not there, with the test files nearest it (R-125). */
function notFound(name) {
    const near = nearestTests(ROOT, name);
    return `NOT FOUND  ${name}. ${near.length ? `Nearest test files: ${near.join(', ')}` : 'No test file near it.'}`;
}

/**
 * The test paths given (at least one): those that are there, and a line for each that is not, so a
 * typo is named rather than passing unseen.
 */
function testPaths(names) {
    if (names.length === 0) throw new CouldNotRun(`Name the test files or folders to run.\n\n${HELP}`);
    const there = names.map(found);
    return {
        paths: there.filter((path) => path !== undefined),
        missing: names.filter((_, i) => there[i] === undefined).map(notFound),
    };
}

/** The paths to test: all of tests/ for `-t` alone, else those given that are there (R-125). */
function pathsToTest(rest, name) {
    if (rest.length === 0 && name !== undefined) return { paths: ['tests'], missing: [] };
    const given = testPaths(rest);
    if (given.paths.length === 0) throw new CouldNotRun(`None of the paths is there.\n${given.missing.join('\n')}`);
    given.missing.forEach((line) => console.log(line));
    return given;
}

async function test(argv) {
    const { flags, rest } = parse(argv, { '-t': true });
    const { paths, missing } = pathsToTest(rest, flags['-t']);
    const read = await runTests(paths, flags['-t']);
    if (read.ran === 0 && read.broken === 0) {
        firstLines('jest.log');
        throw new CouldNotRun('No test ran.');
    }
    console.log(read.passed ? 'PASS' : `FAIL (jest exit ${read.exitCode})`);
    read.lines.forEach((line) => console.log(line));
    // jest can fail with every test green (a leak, the console gate). Then the log has the reason.
    if (!read.passed && read.failed === 0 && read.broken === 0) firstLines('jest.log');
    console.log(`Full log: ${join(REPORTS, 'jest.log')}`);
    if (missing.length) console.log(`Not run: ${missing.length} path(s) not found, named above.`);
    return read.passed ? 0 : 1;
}

const VERDICTS = {
    caught: ['CAUGHT: the tests fail with the bug in.', 0],
    missed: ['MISSED: every test still passes with the bug in.', 1],
    broke: ['COULD NOT TELL: with the bug in, the tests did not run. Plant one that still compiles.', 2],
};

async function plantBug(argv) {
    const { flags, rest } = parse(argv, { '--old': true, '--new': true, '-t': true });
    const [file, ...names] = rest;
    if (!file || flags['--old'] === undefined || flags['--new'] === undefined) {
        throw new CouldNotRun(`mutate needs FILE, --old and --new.\n\n${HELP}`);
    }
    // A verdict over fewer tests than asked for would mislead, so a missing path still stops it.
    const { paths, missing } = testPaths(names);
    if (missing.length) throw new CouldNotRun(`mutate runs every test path given.\n${missing.join('\n')}`);
    const bug = { file, oldText: flags['--old'], newText: flags['--new'] };
    // Only the first run, on the clean file, waits for another jest run. The second runs with the
    // bug planted in the source, and waiting then would leave it there for the whole wait.
    let runs = 0;
    const run = () => runTests(paths, flags['-t'], ++runs === 1);
    const { verdict, restored, lines } = await mutate(ROOT, bug, run);
    const [said, code] = VERDICTS[verdict];
    console.log(said);
    lines.forEach((line) => console.log(line));
    console.log(restored);
    return code;
}

/** A stop signal: end the run in progress and take a planted bug out before leaving. */
function onStop() {
    child?.kill('SIGTERM');
    const said = restoreLeftover(ROOT);
    if (said) console.error(said);
    process.exit(2);
}

const JOBS = { check, test, mutate: plantBug };

async function main() {
    const [job, ...argv] = process.argv.slice(2);
    if (job === 'help' || job === '--help') {
        console.log(HELP);
        return 0;
    }
    if (!Object.hasOwn(JOBS, job ?? '')) throw new CouldNotRun(`Name a job: check, test or mutate.\n\n${HELP}`);
    ['SIGINT', 'SIGTERM', 'SIGHUP'].forEach((signal) => process.on(signal, onStop));
    const leftover = restoreLeftover(ROOT);
    if (leftover) console.log(leftover);
    return JOBS[job](argv);
}

main().then(
    (code) => {
        process.exitCode = code;
    },
    (error) => {
        console.error(error instanceof CouldNotRun ? `COULD NOT RUN: ${error.message}` : error);
        process.exitCode = 2;
    }
);
