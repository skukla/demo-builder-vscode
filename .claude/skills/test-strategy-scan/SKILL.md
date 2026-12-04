---
name: test-strategy-scan
description: The release-cut read of the test suite's STRATEGY — not whether tests pass (that is `gate`), but whether they are testing the right things the right way. Runs the craft census and interprets it against verdicts already paid for. Use at a release cut, before a large test refactor, or when asked "is our test suite actually any good?".
---

# Test-Strategy Scan

`gate` proves the tests PASS. This proves they are worth passing.

It runs the craft census over the whole suite. The census is registered in
`tests/sop/toolingRegistry.ts`; this skill is the release-cut procedure that runs it and —
the load-bearing part — says which of its numbers mean something.

## When to use
- At a release cut, alongside `codebase-sweep` and `/dev-pipeline:reflect`.
- Before starting a large test refactor, to pick the lane worth working.
- When someone asks whether the suite is testing the right things.

## When NOT to use
- "Do the tests pass" — that is `gate`.
- Duplicated test code — that is `code-duplication-scan` (and read its
  overlapping-range false positive first).
- Whether the suite builds the same fake N different ways — that is
  `test-divergence-scan`, a different question.

## Procedure

The toolbox tool `run_tool` with `["craft_census"]`, or:

```bash
node .rptc/plans/pattern-conformance-audit/harness/craft-census.mjs
```

It self-tests its detectors on every run and says so (`selftests: all detectors
fired`); if that line is missing, the census proved nothing. It names every suite in
`craft-census.json` beside the script (not committed), and records the run's date in
`.pipeline.yaml`, which the release check reads.

Two more scripts ran here until 2026-12-04: a census of the files waiting to be converted
to handed-in dependencies (removed, that queue is empty) and the 2026-08-28 audit's
done-gate (`check-ledger.mjs`, retired on 2026-09-10; the harness README says why).

Then read the output against the table below before acting on any number.

## Which numbers mean something

This is why the skill exists. The counts in the Why column were measured on 2026-08-30
and 2026-12-04; run the scan for today's.

| Signal | Verdict | Why |
|---|---|---|
| `theater` | **REAL** — act on it | A suite that asserts nothing, or asserts its own mock. 2, then 0 |
| `nondeterminism` | **REAL** — act on it | Order- or clock-dependent tests. 26, then 44 |
| `realWaits` | **REAL** — act on it | Wall-clock sleeps in tests. 16, then 24 |
| `doubleStyle: module-wall` / `wall+partial` | **REAL** — the conversion debt | 73 + 20, then 27 + 37. These are suites mocking whole modules where handed-in fakes would do. This is the lane worth working |
| jscpd self-clones in `tests/` | **PARTLY REAL — check the arithmetic** | 15 reported = 12 real + 3 false positives. A pair whose two ranges OVERLAP in one file is never duplication; see `code-duplication-scan` |

Two columns that used to sit here are **gone**, retired 2026-08-30 with the owner's
approval rather than left in the table as warnings:

- **`logicInTests`** — deleted from `craft-census.mjs`. It matched `for`/`while` at
  the start of a line, which is a shape, not a defect. The reasoning and the bar any
  replacement must clear are recorded in the census file's header.
- **`throw-style`** — never a census column; it was a phase-6 work item
  ("throw-style normalized") in the convergence plan, and it has been struck from
  there. It measured whether a suite used `rejects.toThrow` versus a try/catch, which
  is setup style and says nothing about what a suite would catch.

So the flags the census now emits are exactly the ones worth acting on. If a future
column earns a "not a defect metric" verdict, delete it too — a known-bad number that
stays in the output gets acted on by whoever did not read this file.

**The pattern, four times now in this codebase: a count of what code LOOKS like is
not a count of what is WRONG with it.** Before working any census column, ask what
defect it would catch and whether a clean file could score badly. If a good change
can move the number the wrong way, the number is describing style.

That test is not hypothetical — it is how `logicInTests` was caught. Extracting a
duplicated block into a helper is unambiguously an improvement, and it ADDS a
function to a test file, which the detector counts against you. The program's
instruments then give opposite verdicts on the same commit.

## Acting on findings

Standard repo rule: a census hit is a LEAD. Open the file before sentencing it.
Verified and in reach → fix in the same turn; verified and out of reach → name it
with `file:line` and let the owner choose.

For the one lane that is unambiguously worth working — `module-wall` — the
per-file recipe is the batch recipe in
`.rptc/plans/architecture-test-convergence/overview.md`: witness check FIRST, then
convert, then simplify the suite, then delete the ledger rows, then gate. Reversing
that order ratifies silent breakage as the baseline.

## Related

- `gate` — do the tests pass (run this first; a red suite makes the census moot)
- `code-duplication-scan` — copy-paste in the tests, and its false-positive class
- `test-divergence-scan` — how many different ways the suite builds the same fake
- `tests/sop/toolingRegistry.ts` — the instruments' registered rows
- ADR-016 — the three-tier test strategy the census measures against
