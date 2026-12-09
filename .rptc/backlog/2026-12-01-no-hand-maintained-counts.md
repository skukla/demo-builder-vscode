---
id: PL-125
kind: feature
area: platform
needs: []
value: med
status: shipped
plan: no-hand-maintained-counts
---

# No Hand-Maintained Counts

Filed 2026-12-01. **Owner decision (2026-12-01): "No count anywhere should be hand maintained."**

## Why

Building R-276/R-277 (the `plain_words` tool and the toolbox-scripts hook) took one new hook rule
and one new convention, and that alone meant retyping six prose numbers in four files: the hook
rule count in CLAUDE.md and the handbook, and the convention counts (151/148) in CLAUDE.md, the
handbook scorecard and CONTRIBUTING.md. Tests pinned five of those, so they could not drift
silently, but a pin only makes a typed number checked; someone still has to type it. The sixth,
CLAUDE.md's convention count, had no pin at all.

## The measurement

`.rptc/research/hand-maintained-counts/research.md` (2026-12-01 inventory, read-only): about 217
hand-typed counts state something about the repo as it is NOW, and about 106 of them are wrong
today. All 20 that a test pins are right; every wrong one is unpinned. Spot-checked by hand the
same day and held:

- "eight" webview bundles: there are 9 (`WEBVIEW_ENTRIES` in `esbuild.config.js`), and "eight" is
  written in 27 places (handbook, ADRs 015/017/018, entry comments, a hook rule, a script).
- CLAUDE.md says "SC" appears in 37 files; `grep -rlw SC src` finds 727.
- CLAUDE.md's "one registry, five cadences" heads a table of 6 rows.

Not re-checked by hand: MCP tool counts of 114, 158 and 109 in three docs (the inventory counts
189), stale ledger sizes in prose, and four test titles that state one count and assert another.

History is not the problem: a dated measurement ("on 2026-08-24 there were 12") or a CHANGELOG
entry is fine frozen. Live present-tense claims are.

## The shape of the fix (to be planned)

1. An enforcer that fails on a hand-typed LIVE count of something the repo can count, including
   number words ("eight"), and lets dated history through. It starts red; its failure list is the
   worklist.
2. Clear the list: delete the number where it adds nothing, generate it where it earns its place
   (as `docs/development/conventions.md` already is), and delete the tests that pin typed numbers
   in the same change.
3. A handbook convention for the rule, so the enforcer has a stated rule (handbook-links.test.ts
   requires one).

## Side finding to verify

The inventory says the tooling registry marks the source-duplication check as run on every push,
but CI never runs it. Unverified.

## Shipped so far

- 2026-12-01  Batch (j) cleared the last counts (src/ comments, handbook, .rptc/CLAUDE.md); the worklist ledger reached zero and was deleted with its code path (step 5), so the ban is flat. Follow-up for nouns the scanner misses: PL-126.
- 2026-12-09  Released in v1.0.0-beta.154
