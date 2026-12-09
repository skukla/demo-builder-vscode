---
name: test-divergence-scan
description: Measure how many DIFFERENT ways the test suite builds the same fake — the "every test does it its own way" problem. Run at release cuts alongside the other scans. Proposes, never applies.
---

# test-divergence-scan

**The question**: not "is there duplication" — the clone scan answers that — but
**does every suite invent its own version of a thing the suite has already
solved?**

A logger fake written thirty different ways is thirty chances for one of them to
drift from what the real logger does, and thirty edits when the real one gains a
method. The cost is not the typing; it is that no single edit can fix them all,
and that a suite quietly asserting against a wrong-shaped fake looks exactly like
a passing test.

## Run it

    node .claude/skills/test-divergence-scan/scan.mjs tests

Exit 2 means a probe matched nothing at all — read that as BROKEN, never as
clean. Each probe prints its control counts first for exactly this reason.

## Reading the output

Three numbers per collaborator:

- **suites importing a shared builder** — the good path
- **suites hand-rolling one inline** — the divergence
- **DISTINCT hand-rolled shapes** — the actual finding

The ratio that matters is **shapes to inline uses**. Many suites all writing
the *same* three-line fake is untidy but harmless. As many suites writing
nearly as many *different* fakes means nobody knows what the fake is supposed to
look like, and the next one will be different again.

Watch **shapes used exactly once** — a shape with one user is a shape nobody
agreed to.

## Baseline (measured 2026-11-21, 2,922 files)

| Collaborator | shared | inline | distinct shapes | most common covers | used once |
|---|---|---|---|---|---|
| HandlerContext | 269 | 1 | 1 | 100% | 1 |
| CommandExecutor | 181 | 31 | 6 | 68% | 4 |
| Logger | 565 | 6 | 8 | 30% | 7 |
| StateManager | 232 | 11 | 10 | 23% | 8 |
| Project fixture | 417 | 30 | 31 | 16% | 24 |

The 2026-08-28 baseline (1,288 files) was HandlerContext 165/4, CommandExecutor
80/81, Logger 210/341, StateManager 47/48 and Project fixture 78/38.

**Overrides to a builder are not hand-rolled.** Until 2026-11-21 the scan counted
a literal handed straight into a builder (`createMockStateManager({ saveProject })`)
as a hand-built fake. That read 21 hand-rolled HandlerContexts where there were
none: 12 were overrides to `createMockHandlerContext`, and 18 literals in 9 files
were the webview message channel (`{ sendMessage }` or `{ on, sendMessage }`, a
command's communicationManager), which the HandlerContext probe now sets aside and
counts on its own line. The one HandlerContext row left is
`projectFinalizationService-meshEndpoint.test.ts`, the finalization service's
inputs, which already builds its context with the builder: a variant, not a
context. Read the override and set-aside lines before reading the inline count.

**HandlerContext is the proof the cure works.** In the 2026-11-21 baseline 269 suites
imported `createMockHandlerContext` and none hand-rolled one. Not because those authors
were more disciplined, but because a shared builder exists, is findable, and covers the
need. Where that is true, divergence collapses on its own.

**StateManager and Project fixtures were the opposite.** On 2026-08-28 they had
twenty-six shapes across forty-eight uses and thirty-two shapes across thirty-eight.
Seventeen and twenty-five of those were used exactly once. That was close to "every
suite invents its own", and it was where a shared builder was missing. The table
above has their later figures.

## What this does NOT show, and why that matters

The 2026-08-28 run found **zero wrong Project fixtures in the corpus**. Nine
files matched a `components: [...]` array — the known-wrong invented shape — and
reading all nine showed every one legitimate: block libraries have their own
`components` array (a different domain concept), one file deliberately exercises
a legacy manifest, and one contains the string inside a comment *documenting* the
mistake after it was fixed.

So this is a **risk** finding, not a defect finding. Say it that way. The
mechanism has bitten once (`projectStatusTool.test.ts` guessed the Project shape
and three tests failed against the real accessors; recorded 2026-08-28), it is documented in
`mcp-tool-authoring` and `webview-test-authoring`, and it is currently contained.

Reporting nine defects here would have been wrong, and the only thing that
prevented it was opening all nine files. A grep hit is a lead.

## Fixing what it finds

Not by writing a rule telling people to share. HandlerContext shows what
actually works: **provide the builder, put it where the suites already look, and
make it cover the real shape.** Suites converge on it without being told.

Order by shapes-used-once, since those are the least considered:
Project fixture (24), StateManager (8), Logger (7).

## Relationship to the other scans

- `code-duplication-scan` finds copy-pasted LOGIC. This finds *divergent* copies
  of the same intent, which jscpd cannot see because they are not similar enough.
- `component-extraction-scan` is the UI equivalent for markup.
- The split-family ledger (`tests/sop/test-family-setup.test.ts`) covers a
  narrower case: suites of ONE module not sharing setup. This one is corpus-wide
  and does not care whether the suites are related.
