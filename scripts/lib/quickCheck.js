/**
 * The parts of `scripts/quickCheck.mjs` a test can drive without starting jest, tsc or eslint:
 * which files changed, what a jest report says, and the planted-bug run (`mutate`).
 *
 * THE PLANTED BUG NEVER OUTLIVES ITS RUN. `mutate` edits a source file in the working tree, so
 * every way out puts it back: the end of the run, an error, and a stop signal. A hard kill skips
 * all three, so the original is written to `STATE` before the edit, and the next `quick_check`
 * call of any kind restores it (`restoreLeftover`). A file someone edited meanwhile is never
 * overwritten: the original is kept beside `STATE` and the message says where.
 *
 * Plain CommonJS so a jest suite and a `.mjs` script can both load it. Declarations: `quickCheck.d.ts`.
 */

const { execFileSync, spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const { excluded, limitFor } = require('./fileLimits');

/** Git-ignored: logs, the jest report and the planted bug's record. */
const REPORTS = path.join('reports', 'quick-check');
const STATE = path.join(REPORTS, 'planted.json');
const MAX_FAILURES = 10;
const MAX_FAILURE_LINES = 25;
// eslint-disable-next-line no-control-regex
const ANSI = /\u001b\[[0-9;]*m/g;

/** A bad argument, or a run that cannot mean anything: exit 2, never a pass or a fail. */
class CouldNotRun extends Error {}

/** Changed and new files against HEAD, deleted ones left out. Paths from the repo root. */
function changedFiles(root) {
    // A git hook sets GIT_DIR; inherited, it would list another repository's files.
    const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('GIT_')));
    const git = (...args) =>
        execFileSync('git', args, { cwd: root, env, encoding: 'utf8' }).split('\0').filter(Boolean);
    const all = [
        ...git('diff', '--name-only', '--diff-filter=d', '-z', 'HEAD'),
        ...git('ls-files', '--others', '--exclude-standard', '-z'),
    ];
    return [...new Set(all)].sort();
}

/**
 * A file jest reported, from the repo root. jest names files by their real path, so a root reached
 * through a link (macOS /var is one) is read by its real path too, or nothing would match.
 */
const fromRoot = (root, file) => path.relative(fs.realpathSync(root), file);

/** The paths under which no test file ran, so a pass would say nothing about them. */
function pathsNotRun(root, report, paths) {
    const ran = report.testResults.map((suite) => fromRoot(root, suite.name));
    const wanted = paths.map((p) => path.relative(root, path.resolve(root, p)));
    // '' is the repo itself.
    return wanted.filter((p) => !ran.some((file) => p === '' || file === p || file.startsWith(`${p}${path.sep}`)));
}

/** Each file that has a stated size limit, with its size. Longest for its limit first. */
function fileSizes(root, files) {
    return files
        .filter((f) => f.startsWith('src/') && /\.tsx?$/.test(f) && !excluded(f))
        .flatMap((file) => {
            const limit = limitFor(file)?.limit;
            if (!limit) return [];
            return [{ file, limit, lines: fs.readFileSync(path.join(root, file), 'utf8').split('\n').length }];
        })
        .sort((a, b) => b.lines / b.limit - a.lines / a.limit);
}

/** The first lines of a failure, without colours or the libraries' own stack lines. */
function trimmed(text) {
    const all = text.replace(ANSI, '').trim().split('\n');
    const lines = all.filter((line) => !/^\s+at .*(node_modules|node:internal)/.test(line));
    const cut = lines.length - MAX_FAILURE_LINES;
    return [...lines.slice(0, MAX_FAILURE_LINES), ...(cut > 0 ? [`... ${cut} more line(s)`] : [])]
        .map((line) => `    ${line}`)
        .join('\n');
}

/**
 * What a run of jest came to, from its `--json` report and exit code.
 *
 * `passed` needs a test that ran: `-t` with a name that matches nothing exits 0 with every test
 * skipped, which is not a pass. `broken` counts suites that never got as far as a test.
 */
function readReport(root, report, exitCode) {
    if (!report) return { ran: 0, failed: 0, broken: 0, exitCode, passed: false, lines: ['jest wrote no report.'] };
    const failures = report.testResults.flatMap((suite) => {
        const file = fromRoot(root, suite.name);
        const tests = suite.assertionResults.filter((t) => t.status === 'failed');
        if (tests.length === 0 && suite.status === 'failed') {
            return [`FAIL ${file}: the suite did not load\n${trimmed(suite.message)}`];
        }
        return tests.map(
            (t) => `FAIL ${file}\n  ${[...t.ancestorTitles, t.title].join(' > ')}\n${trimmed(t.failureMessages.join('\n'))}`
        );
    });
    const ran = report.numPassedTests + report.numFailedTests;
    const skipped = report.numPendingTests ? `, ${report.numPendingTests} skipped` : '';
    const more = failures.length - MAX_FAILURES;
    return {
        ran,
        failed: report.numFailedTests,
        broken: report.numRuntimeErrorTestSuites,
        exitCode,
        passed: exitCode === 0 && ran > 0,
        lines: [
            `Suites: ${report.numPassedTestSuites} passed, ${report.numFailedTestSuites} failed. ` +
                `Tests: ${report.numPassedTests} passed, ${report.numFailedTests} failed${skipped}.`,
            ...failures.slice(0, MAX_FAILURES),
            ...(more > 0 ? [`... and ${more} more failure(s), in the log.`] : []),
        ],
    };
}

/** Whether that process is still a quick_check run: a dead run's pid may belong to anything now. */
function isRunning(pid) {
    const asked = spawnSync('ps', ['-o', 'command=', '-p', String(pid)], { encoding: 'utf8' });
    return /quickCheck\.mjs/.test(asked.stdout ?? '');
}

/** A file's text, or undefined when it is not there. */
function textOf(root, file) {
    const target = path.join(root, file);
    return fs.existsSync(target) ? fs.readFileSync(target, 'utf8') : undefined;
}

/** Write the planted bug's record in one step: half a record would stop every later call. */
function record(root, state) {
    fs.mkdirSync(path.join(root, REPORTS), { recursive: true });
    const file = path.join(root, STATE);
    fs.writeFileSync(`${file}.tmp`, JSON.stringify(state));
    fs.renameSync(`${file}.tmp`, file);
}

/** Put the original back, unless the file is no longer the planted text. Answers what happened. */
function putBack(root, state) {
    const target = path.join(root, state.file);
    const now = textOf(root, state.file);
    const message = () => {
        if (now === state.original) return `${state.file} is as it was.`;
        if (now === state.planted) {
            fs.writeFileSync(target, state.original);
            return `${state.file} is as it was.`;
        }
        const kept = path.join(REPORTS, `original-${path.basename(state.file)}`);
        fs.writeFileSync(path.join(root, kept), state.original);
        return `${state.file} CHANGED while the bug was planted, so it was left alone. Its original is in ${kept}.`;
    };
    const said = message();
    fs.rmSync(path.join(root, STATE), { force: true });
    return said;
}

/**
 * Undo a planted bug whose run was killed. Answers what it did, or undefined when there was none.
 *
 * @throws CouldNotRun while the run that planted it is still going: any result now is of the bug
 */
function restoreLeftover(root) {
    const file = path.join(root, STATE);
    if (!fs.existsSync(file)) return undefined;
    const state = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (state.pid !== process.pid && isRunning(state.pid)) {
        throw new CouldNotRun(
            `quick_check mutate (pid ${state.pid}) is planting a bug in ${state.file} right now. Wait for it to end.`
        );
    }
    return `Cleaned up after a mutate that was stopped. ${putBack(root, state)}`;
}

/** The file's text with the one `oldText` in it replaced. */
function plantedText(root, file, oldText, newText) {
    const target = path.resolve(root, file);
    const inside = path.relative(root, target);
    if (inside.startsWith('..') || path.isAbsolute(inside)) throw new CouldNotRun(`${file} is outside the repo.`);
    if (!fs.existsSync(target) || !fs.statSync(target).isFile()) throw new CouldNotRun(`No such file: ${file}`);
    if (!oldText || oldText === newText) throw new CouldNotRun('--old must be some text, and differ from --new.');
    const original = fs.readFileSync(target, 'utf8');
    const found = original.split(oldText).length - 1;
    if (found !== 1) throw new CouldNotRun(`--old must be in ${file} exactly once. It is there ${found} times.`);
    // Not String.replace: `$&` in the new text would be read as a pattern.
    return { file: inside, original, planted: original.split(oldText).join(newText) };
}

/**
 * Plant one bug, run the tests, put the file back, and say whether they caught it.
 *
 * The tests run once on the untouched file first: one that already fails would "catch" anything.
 *
 * @param runTests runs the tests and answers `readReport`'s reading
 * @returns the verdict: `caught`, `missed`, or `broke` (the suite could not load, which proves nothing)
 */
async function mutate(root, { file, oldText, newText }, runTests) {
    const plan = plantedText(root, file, oldText, newText);
    // Before the first run, not just before the planting, so no other job starts while this one goes on.
    record(root, { ...plan, pid: process.pid });
    let planted = false;
    let after;
    let restored;
    try {
        const before = await runTests();
        if (!before.passed) {
            const why = before.ran === 0 && before.broken === 0 ? 'No test ran' : 'The tests fail before the bug is planted';
            throw new CouldNotRun([`${why}, so this would prove nothing.`, ...before.lines].join('\n'));
        }
        // Planting over an edit saved during that run would lose it, and putting back would hide it.
        if (textOf(root, plan.file) !== plan.original) {
            throw new CouldNotRun(`${plan.file} changed during the first run. Nothing was planted.`);
        }
        planted = true;
        fs.writeFileSync(path.join(root, plan.file), plan.planted);
        after = await runTests();
        restored = putBack(root, plan);
    } catch (error) {
        if (planted) error.message += `\n${putBack(root, plan)}`;
        throw error;
    } finally {
        fs.rmSync(path.join(root, STATE), { force: true });
    }
    const verdict = after.failed > 0 ? 'caught' : after.passed ? 'missed' : 'broke';
    return { verdict, restored, lines: after.lines };
}

module.exports = {
    CouldNotRun,
    REPORTS,
    STATE,
    changedFiles,
    fileSizes,
    mutate,
    pathsNotRun,
    readReport,
    restoreLeftover,
};
