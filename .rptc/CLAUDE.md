# RPTC Workflow — Project Configuration

Project-specific RPTC configuration for the Adobe Demo Builder VS Code
extension. The RPTC process itself (commands, agents, skills, templates) ships
with the `rptc` plugin — this file only records what is specific to this
project.

## Tech Stack

- **Language**: TypeScript
- **Platform**: VS Code Extension API
- **UI**: React + Adobe Spectrum
- **Build**: esbuild (`esbuild.config.js`) — NOT webpack
- **Testing**: Jest with ts-jest, @testing-library/react
- **Database**: none

## Essential Commands

```bash
npm run watch:all        # Watch mode (extension + webviews) — run in background
npm run compile          # Full production build
npm run lint             # eslint over ALL of src/ + tests/ (matches CI)
npx tsc --noEmit         # Typecheck src/ (tsconfig.json excludes tests)
npm run typecheck:tests  # Typecheck tests/ (tsconfig.test.json) — CI gates on both
npx jest --no-coverage > "$SCRATCH/jest-output.txt" 2>&1   # Full suite (~20s, see below)
```

While you work, use the `quick_check` toolbox tool instead of typing these: `["check"]` typechecks
and lints what changed, `["test", PATH, ...]` runs tests and shows only the failures.

`$SCRATCH` is your session scratchpad directory (the harness names it at session
start). The redirect order and the destination are both load-bearing — see
Test-Command Gotchas below.

## Where RPTC Artifacts Live

**The table lives in the root [`CLAUDE.md`](../CLAUDE.md).** It is there rather than
here because you need to know where an artifact goes *before* you start writing one,
and that file is loaded into every session while this one is not — by the time you
are reading this, you are already in `.rptc/`.

It was duplicated in both for a while. Two copies of a five-row table with nothing
keeping them in step is a slower version of having none.

`.rptc/` is **fully tracked in git**; only `.rptc/prompt.md` is gitignored.

### Live-probe writeups: redact before committing

**This repo is PUBLIC and `.rptc/` is tracked**, so a writeup that probes an internal
service publishes whatever it quotes. Before committing a `spike-*.md` or any research
that hit a live endpoint, strip:

- **Names of people.** Never name a colleague — least of all beside a defect in their
  service. Write the role ("the service owner").
- **Internal / pre-release endpoints**, including Runtime namespace ids.
- **Record identifiers** from real responses — activation ids, datapack ids, tenant ids.
- **Infrastructure names** quoted out of error text — internal env vars, backing stores.

Keep the finding, drop the identifier: `<activation-id-A>` reads fine and the contract it
demonstrates is the durable part. Raw captures are gitignored (see `.gitignore`); the
redacted writeup is what gets tracked.

Recorded 2026-08-11 after a probe writeup reached the public remote carrying a colleague's
name, a stage Runtime endpoint and two live activation ids.

## Worktree Convention

- All worktrees live in the **visible sibling directory**
  `demo-builder-vscode.worktrees/<prefix>/` (prefixes: `claude/`, `feature/`,
  `fix/`) — NOT the hidden `.claude/worktrees/`.
- Most of `.claude/` is TRACKED — `skills/`, `hooks/`, and `settings.json` (the
  hook wiring) arrive with the checkout. A hook enforces a skill, so enforcement
  that lived in only one checkout was a gap.
- Still per-checkout and ignored: `settings.local.json` (personal permission
  allowlist). Copy it from the main checkout or expect permission prompts.

## Project SOPs — moved to [`docs/development/sop/`](../docs/development/sop/)

They left `.rptc/` on 2026-08-30. `.rptc/` holds RPTC WORK — research, plans,
backlog, completed records — all of which is transient. The SOPs are standing
guidance cited by permanent enforcer suites, skills and ADR-016, so
filing them here miscategorised them. It had a cost: the documentation reference
check excludes `.rptc/` precisely because it is work tracking, so 5,257 lines of
live guidance went unchecked and 31% of their file citations had rotted.

This section used to claim a resolution order — project SOPs "override the plugin
defaults", `.rptc/sop/` → global → plugin. **No such mechanism exists.** No RPTC
skill or command reads the project SOP directory at all; the order was prose
describing something nothing implements. Checked 2026-08-30.

What is true: the SOPs are procedure. The RULE each one asserts lives in
[the architecture handbook](../docs/development/handbook.md) with its enforcer
named; the SOP holds the worked examples and the refactoring steps.

| SOP | Covers |
|---|---|
| `code-patterns.md` | Mandatory code-clarity patterns: `TIMEOUTS.*` constants, no nested ternaries, helper extraction, etc. |
| `consistency-patterns.md` | Detecting the same operation implemented differently across the codebase |
| `god-file-decomposition.md` | Detection criteria and decomposition workflows for oversized multi-responsibility files |
| `testing-guide.md` | Optimized Jest execution for 5-10s TDD feedback loops (`test:watch`, `test:file`, `test:changed`) |

## Test-Command Gotchas

- **Never pipe jest through `tail`/`head`/`grep`** — output buffering makes
  the run look hung. Redirect to a file and read it:
  `npx jest --no-coverage > "$SCRATCH/jest-output.txt" 2>&1`
- **The redirect order is load-bearing: `> file 2>&1`, never `2>&1 > file`.**
  Jest writes its results to STDERR. `cmd 2>&1 > file` points stderr at the
  terminal *first*, then sends stdout to the file — so the file lands EMPTY and
  a `grep -c FAIL` on it returns a clean-looking `0`. These two lines carried the
  broken order for months, and 4 of 6 sessions measured on 2026-08-24 copied it
  from here. A PreToolUse rule (`.claude/hooks/rules/11-jest-redirect.rule`) now
  blocks it.
- **Write to the session scratchpad, not `/tmp`.** The scratchpad is per-session
  and cleaned up; `/tmp` is neither. This file used to say `/tmp`, which is why
  every measured session used it.
- The full suite takes **~20 seconds** (measured over 10 consecutive runs on 16
  cores, 2026-08-13; the suite count is not stated here because it moves weekly). It was 3-5 minutes before the worker and
  transform tuning landed; that figure survived in the docs long after it stopped
  being true, and it teaches you to walk away from a run that is already finished.
  `npm test` runs jest alone: the repo's `.npmrc` blocks pre- and post-scripts, so it no
  longer compiles and lints first (PL-94, 2026-12-11).
- **Never run two jest runs at once.** Measured 2026-08-13: one at a time failed 0 suites
  in 10 runs; two concurrently failed 4-6 suites in all 6 runs, on 10s timeouts, in
  different suites each time. A concurrent result is noise in both directions. A
  PreToolUse rule (`.claude/hooks/rules/15-jest-concurrent.rule`) blocks the second run;
  if it fires, wait rather than scoping the run down — a scoped run takes the same cores.
- **Before pushing, run the pipeline's `checks` tool** (mcp__plugin_dev-pipeline_pipeline__checks).
  It runs `npm run gate` (`.pipeline.yaml`: `checks: [npm run gate]`) — one command, every
  check, stopping at the first failure — and says pass or fail per check with the failing
  output. The dev-pipeline plugin's shell guard refuses a hand-typed `npm run gate` and
  points to it. The gate exists because this line used to name three of them
  (`lint` + `tsc --noEmit` + jest), and a list of commands in a doc is a list
  somebody transcribes incompletely. That is not hypothetical: a session on
  2026-08-30 ran exactly those three all day and never touched
  `typecheck:tests`, `validate:tsc-blindspots` or the dead-code scan, having
  copied the short list from here.
- **CI lints the whole repo** (`npm run lint` covers all of `src/` + `tests/`), so a
  scoped or changed-files lint can pass locally while CI fails on a pre-existing
  error in a file you never opened. `gate` uses the whole-repo form.
- Fast iteration during TDD: `npm run test:watch -- <path>` or
  `npm run test:file -- <path>` (see `docs/development/sop/testing-guide.md` and
  `tests/README.md`).

## RPTC Configuration

- verification-agent-mode: **automatic**
