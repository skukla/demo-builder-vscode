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
 * Exit 0 pass (for `mutate`: caught), 1 fail (for `mutate`: not caught), 2 could not run.
 */

import { spawn, spawnSync } from 'node:child_process';
import { closeSync, existsSync, mkdirSync, openSync, readFileSync, rmSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const { CouldNotRun, REPORTS, changedFiles, fileSizes, mutate, pathsNotRun, readReport, restoreLeftover } =
    require('./lib/quickCheck.js');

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
      name, looked for in all of tests/ when no PATH is given.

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

/** Run node with its output in a log file. Answers the exit code; null when it was stopped. */
function runNode(args, log) {
    mkdirSync(join(ROOT, REPORTS), { recursive: true });
    const out = openSync(join(ROOT, REPORTS, log), 'w');
    return new Promise((done, fail) => {
        child = spawn(process.execPath, args, { cwd: ROOT, stdio: ['ignore', out, out] });
        child.on('error', fail);
        child.on('exit', done);
    }).finally(() => closeSync(out));
}

const logText = (log) => readFileSync(join(ROOT, REPORTS, log), 'utf8').trim();

/** A log's first lines, and where the rest is. */
function firstLines(log) {
    const lines = logText(log).split('\n').filter(Boolean);
    const cut = lines.length - MAX_LINES;
    lines.slice(0, MAX_LINES).forEach((line) => console.log(`  ${line}`));
    if (cut > 0) console.log(`  ... ${cut} more line(s) in ${join(REPORTS, log)}`);
}

/** A path given on the command line, from the repo root. It must be there. */
function named(name) {
    const path = relative(ROOT, resolve(ROOT, name));
    if (path.startsWith('..') || !existsSync(join(ROOT, path))) throw new CouldNotRun(`No such file: ${name}`);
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
 * Refuse while another jest run is going. The hook rule that does this for a typed command never
 * sees a tool's own run, so it is asked here, and its message (who holds it, what to do) is ours.
 */
function refuseSecondJest() {
    const script = '. "$0"; jest_fact() { true; }; rule_match Bash && rule_message';
    const rule = join(REPO, '.claude/hooks/rules/15-jest-concurrent.rule');
    const asked = spawnSync('bash', ['-c', script, rule], { cwd: ROOT, encoding: 'utf8' });
    if (asked.status === 0) throw new CouldNotRun(asked.stdout.trim());
}

/** jest reads a path as a regular expression; this makes it match only itself. */
const literal = (path) => path.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

async function runTests(paths, name) {
    refuseSecondJest();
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

/** The test paths given: at least one, and each must be there, or a typo would pass unseen. */
function testPaths(names) {
    if (names.length === 0) throw new CouldNotRun(`Name the test files or folders to run.\n\n${HELP}`);
    return names.map(named);
}

async function test(argv) {
    const { flags, rest } = parse(argv, { '-t': true });
    const anywhere = rest.length === 0 && flags['-t'] !== undefined;
    const read = await runTests(anywhere ? ['tests'] : testPaths(rest), flags['-t']);
    if (read.ran === 0 && read.broken === 0) {
        firstLines('jest.log');
        throw new CouldNotRun('No test ran.');
    }
    console.log(read.passed ? 'PASS' : `FAIL (jest exit ${read.exitCode})`);
    read.lines.forEach((line) => console.log(line));
    // jest can fail with every test green (a leak, the console gate). Then the log has the reason.
    if (!read.passed && read.failed === 0 && read.broken === 0) firstLines('jest.log');
    console.log(`Full log: ${join(REPORTS, 'jest.log')}`);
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
    const paths = testPaths(names);
    const bug = { file, oldText: flags['--old'], newText: flags['--new'] };
    const { verdict, restored, lines } = await mutate(ROOT, bug, () => runTests(paths, flags['-t']));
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
