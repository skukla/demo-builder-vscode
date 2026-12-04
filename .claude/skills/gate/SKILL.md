---
name: gate
description: Run the fast inner-loop quality gate for the Demo Builder project — scoped Jest (redirected to a file, NEVER piped through tail), tsc --noEmit, and eslint on changed files — then report a compact PASS/FAIL summary. INVOKE this skill rather than re-running its commands by hand; hand-running skips §6, the whole-repo lint that CI actually enforces. Use after making code changes, before committing or pushing, and whenever a plan step or doc says to run the gate.
---

# gate — Demo Builder inner-loop quality gate

Run the three checks this project gates on, in order, and report a tight summary.
Default scope is **changed files**; widen to the full suite only when asked or when
many files across features changed.

## 1. Determine changed files

```bash
{ git diff --name-only --diff-filter=ACMR; git diff --cached --name-only --diff-filter=ACMR; } | sort -u
```

Split into:
- **TS/TSX** (`*.ts`, `*.tsx`) → drive eslint + the jest scope.
- **CSS** → no eslint/jest, but note that webview CSS changes need a window reload to see live.

If nothing changed, say so and stop.

## 2. Jest (scoped) — NEVER pipe through tail/head/grep

**Use the `quick_check` toolbox tool**: `["test", "<file or folder>", ...]`, with `-t NAME` for one
test. It keeps the log in `reports/quick-check/`, prints the totals and each failure, and never
calls a run with no tests a pass. To prove a test catches a bug, `["mutate", FILE, "--old", X,
"--new", Y, "<test file>"]` plants it, runs the tests and puts the file back. By hand, only when
the tool cannot do it:

Jest emits huge output; piping buffers it and looks hung. ALWAYS redirect to a file, then read it.

**Redirect order matters.** Jest writes its results to STDERR. `cmd 2>&1 > file` points
stderr at the terminal *first*, then sends stdout to the file — so the file lands EMPTY
and every `grep -c FAIL` on it returns a clean-looking `0`. Write `> file 2>&1`. This
skill shipped the wrong order for months; on 2026-08-16 it produced a `FAIL_COUNT=0`
against a zero-byte file that read exactly like a green full-suite run.

```bash
# Scope to the tests for the changed areas (a path/pattern that covers them), e.g.:
npx jest --no-coverage <pattern> > "$SCRATCH/gate-jest.txt" 2>&1
# React-only components can use: --selectProjects react
# Full suite (only when warranted): npx jest --no-coverage > "$SCRATCH/gate-jest.txt" 2>&1
```

Use the session scratchpad directory, not `/tmp`.

Then read the file and extract the `Tests:` / `Test Suites:` lines and any `FAIL`.
Confirm it is non-empty before believing a zero count — `wc -c` on the file, or just
check that the `Test Suites:` line is present. An absent summary means the run did not
land, not that it passed.
Note: the `check-test-file-sizes` suite prints `❌ ... exceed 750-line limit` for its OWN
intentional fixtures (`tests/oversized.test.ts`, `tests/subdir/test.test.ts`) — that suite
PASSES; it's not a failure.

When production code changed, locate and run its complementary tests (test-code sync).

## 3. tsc — both configs

**`quick_check` with `["check"]` does this step and step 4 in one go** (`--fix` for `eslint --fix`),
and shows each changed file's size against its limit. By hand:

```bash
npx tsc --noEmit 2>&1 | tail -15          # src/ (tsconfig.json excludes tests)
npm run typecheck:tests 2>&1 | tail -15   # tests/ (tsconfig.test.json) — CI runs this too
```

**If the change ADDED or RENAMED any .ts/.tsx file, also run the blind-spot check** —
a green tsc is only as good as its file set, and tsc's include globs keep one file
per basename (.ts beats .tsx): an `index.tsx` beside an `index.ts` barrel is
silently NEVER typechecked. That gap hid a dead wire read in the dashboard entry
for months (fixed c320169c). CI runs this on every push; locally it only matters
when the file set changed:

```bash
npm run validate:tsc-blindspots   # asserts both configs' file sets cover the disk
```

Whole-project typecheck (project references make per-file impossible). Both must be
exit 0. The second one exists because `tsconfig.json` excludes test files and
`@swc/jest` strips types — without it, nothing typechecks the test tree and fixtures
can invent shapes the suite then agrees with (the 2026-08-13 `prepareImport` bug).
NOT `test:typecheck` — that older script checks only `src/`.

## 4. eslint — changed files only (part of `quick_check` `["check"]`)

```bash
echo "<changed ts/tsx files>" | xargs npx eslint
```

Target **0 errors AND 0 warnings** on changed files (this project treats lint-clean as
the bar — complexity/import-order warnings count). Auto-fixable issues: `npx eslint --fix <files>`.

## 5. Report

Give a compact summary, e.g.:

```
gate: jest <suites>/<tests> ✓ · tsc ✓ · eslint ✓ (N files)
```

If anything fails, show the specific failure (failing test name + assertion, tsc error
line, or eslint rule + location) and stop for a fix — do not claim green.

## 6. Before pushing a PR — widen to match CI (the scoped gate is NOT enough)

The steps above lint **changed files only**. CI (the "Typecheck · Lint · Test" job) runs
`npm run lint` = `eslint "src/**/*.{ts,tsx}" "tests/**/*.{ts,tsx}"` over the **whole repo** and
fails on ANY error (warnings allowed; one `error` exits 1). A PR can pass the scoped gate yet
fail CI on a pre-existing error in a file you never touched — and CI tests the **merge against
base**, so errors inherited from the base branch or sibling worktree work surface too. Before
pushing, match CI exactly:

```bash
npm run gate     # all six, in order, stopping at the first failure
```

**Step 5 was missing until 2026-09-02, and CI was red for two days because of it.**
`Test File Size Check` is its own workflow, so a green `gate` said nothing about it — a
suite grew to 880 lines against a 750 limit and the local run reported clean the whole
time. If a check runs in CI it belongs in this list; that is the only rule that keeps the
two in step, and `tests/sop/tooling-registry.test.ts` now fails when the table and the
script disagree.

**A pre-push hook runs all of this before a push is allowed** (`.githooks/pre-push`,
switched on with `npm run hooks:git`). It is PRE-PUSH rather than pre-commit on purpose:
several enforcers enumerate files with `git ls-files`, which lists tracked files only, so
a brand-new file is invisible to them until it is committed. A pre-commit gate has that
blind spot; a pre-push gate runs against committed state, which is exactly what CI sees.
Both of 2026-09-02's breaks would have been caught. `git push --no-verify` skips it, for a
genuine emergency.

**What the hook runs depends on what the push changes** (2026-10-16). A push whose every
changed file is Markdown or under `docs/` or `.rptc/` runs `npm run gate:docs` (~35s): the
enforcers in `tests/sop`, the hook tests, `tests/templates` and the tool-prompt coverage,
which are the suites that read those files. A new suite that reads a doc from outside those
four places must be added to `gate:docs`, or a docs-only push will skip it locally and CI
will be the first to say.

A push that changes code runs `scripts/gate-push.sh` (2026-10-28):
steps 1–5 and 7 of the table below across the whole repo, `gate:docs`, and the tests jest
says are related to the changed files (`--findRelatedTests`). Not the full jest run, which
CI does on every push. The full gate (~9 min on the owner's machine) still runs when the
push touches config no test imports (`package.json`, the lockfile, `jest.config.*`,
`tsconfig*.json`, `.swcrc`, `tests/setup/`), or when the hook cannot read the range. The
cost: a test that breaks far from the changed files is found by CI, minutes after the push.

A brand-new branch is measured from the nearer of `develop` and `master`. Measuring from
`master` alone counted everything `develop` had added as the branch's own, and the
stylesheet check refused a branch that touched no CSS.

The hook also records `core.bare`, `core.hooksPath` and the git identity before the gate,
and refuses the push if any changed during it, putting them back. From a worktree the hook
runs with `GIT_DIR` set, and a git command in a test that does not strip it writes to THIS
repository. The fix for a test is to run its git commands with every `GIT_*` variable
removed from the environment.

**One command, deliberately.** This used to be the six commands below, listed for
you to run by hand — and a list of six is a memory test you eventually fail. The
2026-07-30 dream run found a whole feature shipped after someone hand-ran a scoped
lint and skipped the whole-repo one; on 2026-08-30 a session ran three of the six
all day and only noticed while auditing this skill. Both times the missing steps
would have passed. That is what makes it hard to catch: the failure is silent until
the day it is not.

What `npm run gate` runs, so you can read a failure without opening package.json:

| | | |
|---|---|---|
| 1 | `npm run lint` | whole repo — the one that is easy to miss |
| 2 | `npx tsc --noEmit` | `src/` (tsconfig.json excludes tests) |
| 3 | `npm run typecheck:tests` | the test tree; CI gates on this too |
| 4 | `npm run validate:tsc-blindspots` | files tsc silently skips (basename shadowing) |
| 5 | `npm run validate:test-file-sizes` | the 750-line CI limit — its own workflow, and it was missing here |
| 6 | `npx jest --no-coverage` | full suite |
| 7 | `npm run validate:source-duplication` | ~6s — copy-paste in `src/` may not grow |
| 8 | `dead-code-scan/scan.sh src` | ~5s — cruft the compiler cannot see |

It stops at the first failure, so fix and re-run rather than reading ahead. Run
jest on its own if you need the output in a file — never pipe it through `tail`.

**"A jest worker process … was terminated by another process: signal=SIGSEGV"** is a
Node 24 V8 bug ([nodejs/node#62393](https://github.com/nodejs/node/issues/62393)), not a
flaky test: one worker dies in a random suite and the run fails with no test at fault.
`jest.config.js` adds `--no-sparkplug` to every worker, which stops it (7 of 7 full runs
crashed without it on 2026-10-13, 2 of 2 clean with it). If you see it again, check that
the top of `jest.config.js` still adds the flag before suspecting the tests. Rerunning the
crashed suite alone proves nothing.

**Step 7 IS a gate; step 8 is not.** Duplication is a shrink-only pin: it fails when
copy-paste in `src/` grows above the recorded number, and it also fails when the number
FALLS, because an improvement nobody banks grows back. Both arms are deliberate. Fixing
one means sharing the block, or writing in the ledger why two things that look alike must
stay apart — variants that change independently are a real answer.

The dead-code scan is advisory: ts-prune reports entry points and DI/config-registered
symbols as unused. Read it, do not obey it. What IS reliable is its doc-drift section —
docs naming a symbol that no longer exists, confirmed against `git log`. Treat a hit
there as a real finding.

Pre-push is the last honest moment for it. Everything the compiler and tests can see is
already covered above; this covers what they structurally cannot — a symbol nothing
imports, and a doc describing code that is gone.

## 7. After committing — let the record catch up

```bash
node "$(git config dev-pipeline.root)/lib/backlog.mjs" unlogged --write
```

(The dev-pipeline plugin's backlog CLI; its `backlog` toolbox tool runs the same.)

One command, nothing to type. It finds commits carrying a `Backlog:` trailer
whose sha never reached the item, writes the line, and flips a `backlog` item to
`active`. It refuses an unknown id or a finished item rather than guessing.

Skipping it is how eight commits landed unlogged on 2026-08-26.

## 7. Reading a CI failure (the two commands)

```bash
gh run list --limit 40 --json conclusion,displayTitle,name,headBranch,databaseId,createdAt \
  | python3 -c "import json,sys; [print(r['conclusion'],'|',r['name'],'|',r['headBranch'],'|',r['displayTitle'][:55],'| id',r['databaseId']) for r in json.load(sys.stdin) if r['conclusion']=='failure']"
gh run view <databaseId> --log-failed | grep -E "##\[error\]"   # the actual error lines
```

Then reproduce the failing check LOCALLY against current HEAD before concluding
anything — a red run tests the tree AS OF ITS COMMIT, and a fix may already have
landed. The 2026-08-28 case: three red runs were docs pushes inside the
minutes-wide window between a bad `responseCeilings.ts` shape and its fix; the
error was real, the alarm was stale. `conclusion` empty means still running,
not failed.

## Notes
- This is the inner loop. For agent-driven review use `/rptc:verify`; to ship use `/rptc:commit`.
- Never commit without explicit user approval; no Co-Authored-By footer (project convention).
