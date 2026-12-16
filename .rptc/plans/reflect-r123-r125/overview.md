# quick_check: wait for jest, install once, run the paths that exist (R-123, R-124, R-125)

Three reflect proposals the owner approved in the 2026-12-16 pipeline report. They change
`scripts/quickCheck.mjs` (the `quick_check` toolbox tool). Their records are in the dev-pipeline
plugin's ledger; there is no backlog item here.

## R-123: wait for another jest run instead of refusing

Today `refuseSecondJest()` asks `.claude/hooks/rules/15-jest-concurrent.rule` and throws
`COULD NOT RUN` when a run is in flight. Change: ask the same rule again every few seconds until
the run ends, then go on. Past `JEST_WAIT_LIMIT_MS` (5 minutes: the toolbox stops a repo tool at
900 seconds, and an install of up to 5 minutes plus the jest runs must fit), stop with the rule's
naming of the run that held jest (pid, start time, job). `mutate` waits only before its first run:
its second runs with the bug planted, so it refuses at once as before (review finding F1).

- The loop lives in `scripts/lib/quickCheckWait.js` (`waitForJest(ask, options)`), with the
  clock and the sleep handed in, so a unit test drives it without waiting.
- `DBV_QUICK_CHECK_JEST_WAIT_MS` shortens the limit, for the command-level test only.
- One line is printed when the wait starts, naming the holder, so a long call is not silent.

## R-124: install once when node_modules/.bin/jest is missing

Before jest or eslint (jobs `test`, `mutate`, `check`), if the target checkout has no
`node_modules/.bin/jest`, run `npm ci` there once and carry on. `ensureInstalled(root, options)`
in `scripts/lib/quickCheckInstall.js`. All of these hold:

- only `npm ci --ignore-scripts --prefix <root>`, never `npm install`; the explicit
  `--ignore-scripts` keeps the repo's `.npmrc` rule true even in a checkout that lacks it;
- only when `<root>/package.json` and `<root>/package-lock.json` exist; otherwise report and stop
  (`--prefix` and the check together keep npm from walking up into a parent folder);
- only in the checkout quick_check targets (`ROOT`);
- refused when that checkout is, or is inside, a folder Claude Code loads a plugin from
  (a `directory` marketplace in `~/.claude/plugins/known_marketplaces.json`, or an `installPath`
  in `installed_plugins.json`); `DBV_CLAUDE_PLUGINS_DIR` points elsewhere for the tests;
- one try per run (a module flag);
- `NPM_CI_TIMEOUT_MS` (5 minutes), then the run is stopped and the call says so;
- output to `reports/quick-check/npm-ci.log`, and every message names that path.

## R-125: run the test paths that exist, name the missing ones

`quick_check test PATH...` today refuses the whole run on one missing path (`named()`, the
`No such file` throw). Change: run the paths that exist; for each missing one print
`NOT FOUND <path>` with up to three nearest existing test files (test files under the nearest
folder that exists, ranked by how close their name is), before and after the results. When no
path exists, still `COULD NOT RUN`, with the same suggestions. `mutate` keeps refusing a missing
path (a verdict over fewer tests would mislead) but gains the suggestions.
`nearestTests(root, path)` goes in `scripts/lib/quickCheckPaths.js`.

## Tests (test-first, one proposal at a time)

- `tests/scripts/quickCheckWait.test.ts`: `waitForJest` (free at once, frees during the wait,
  held past the limit with the holder named).
- `tests/scripts/quickCheckInstall.test.ts`: `ensureInstalled` (present: nothing; no lock: stop;
  plugin folder: refuse; the exact npm argv and cwd; one try; timeout; failure names the log).
- `tests/scripts/quickCheckPaths.test.ts`: `nearestTests` ranking and fallbacks.
- `tests/scripts/quickCheck.test.ts`: the command-level cases change from "refuses" to the new
  behaviour (wait limit, missing lock, missing path among real ones).

## Found on the way

- npm ci given `--prefix` through a link (macOS `/var` → `/private/var`) reads the folder as a
  dependency missing from the lock and refuses. The install passes the real path.
- jest names test files by their real path, so a root reached through a link matched none of
  them and quick_check said no test ran. `pathsNotRun` and `readReport` now read the root by its
  real path (a defect that was there before).

## Commits

One per proposal, trailers `Reflect: R-12x` and `Backlog: none`. The commit check matches each
staged file to the one review and the one checks run, so each file lands once, in its final form:
each proposal's own module and suite in its commit, and the shared files (`quickCheck.mjs`,
`quickCheck.js`, `quickCheck.test.ts`) with R-125, the last, which wires all three.
