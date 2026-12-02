# PL-125: No Hand-Maintained Counts — Plan

Backlog: [[PL-125]] (`.rptc/backlog/2026-12-01-no-hand-maintained-counts.md`). Inventory:
`.rptc/research/hand-maintained-counts/research.md`. Plan drafted 2026-12-01 by a planning agent
(Fable) that read the inventory, the pinning suites, the convention-index generator, the CI
workflows and the registry; the owner asked for the plan to be made this way and the work begun
from it.

## The rule

No sentence states how many of something the repo has NOW. Name the source, link the generated
index, or date the number (history stays). A hit fails even when the number is right: the rule is
"not typed", not "not wrong".

## What the planning agent verified (read-only)

- Pinning suites: `tests/sop/tooling-registry.test.ts`, `tests/sop/claude-md-handbook-agreement.test.ts`,
  `tests/sop/handbook-links.test.ts`, `tests/sop/doc-module-refs.test.ts`,
  `tests/templates/sharing-a-demo-doc.test.ts` (in templates/, not sop/). The gate-skill table pin in
  tooling-registry compares two structures, has no typed number, and stays.
- A suite like this existed and was deleted on 2026-09-08 (`tests/sop/counted-claims.test.ts`, as a
  duplicate of claude-md-handbook-agreement; recorded in `.claude/hooks/rules/31-registry-dir.rule`).
  The new one bans the number instead of matching it, and replaces those pins: its header says so.
- Today a new enforcer costs five retyped numbers (suite counts in CLAUDE.md and the handbook,
  convention counts in CLAUDE.md, the handbook and CONTRIBUTING.md). Step 1 removes that cost first.
- Side finding confirmed: `validate:source-duplication` is registered `per-push` ("CI runs it") with
  no `unwiredReason`, and no workflow runs it; only `npm run gate` and the pre-push hook do.

## Steps (each leaves the build green; each commit gets checks and a filed review)

1. **Remove the counts that tests pin, and the pins, together** (all true today, so safe):
   root CLAUDE.md (cadence table and its "five cadences" heading, stacks and packages counts,
   "151 of them", "(9 of them)", "Nine webview bundles", "which of the nine", "four seams"),
   handbook (layer counts, scorecard sentence → link `conventions.md`), CONTRIBUTING.md, the
   ai-context-authoring 15/12/3 counts, projects-dashboard "30 keys", sharing-a-demo "the other 4"
   (list every drop-in). Delete the matching tests; keep the name checks (seams, bundles, areas),
   the template-per-skill test, both `--check` tests and the 640px test. The sidebar tile-count
   tests wait for owner question 5.
2. **The scan lib, test-first** (`scripts/lib/handCounts.js` + `.d.ts`, planted cases in
   `tests/scripts/handCounts.test.ts`): cardinals (digits ≥2, number words two..ninety-nine; never
   one glued to an id or unit, never a date, 0 or 1) before a countable noun from a typed table whose
   rows each carry a `count()` from the source of truth (CONTROL: every count() > 0), in a sentence
   that is not history (ISO date in the sentence, a "Measured/On/As of <date>" paragraph, or a past
   marker; vetoed by today/now/currently/so far). Skips generated files and spans, fenced code,
   docs/research, CHANGELOG, the rest of .rptc, `scripts/overnight/` run notes (records, like
   .rptc; added in step 3), project templates.
3. **The repo suite, its worklist ledger and the convention, one commit**
   (`tests/sop/no-hand-counts.test.ts`, shrink-only `tests/sop/hand-counts.ledger.json` checked both
   ways, a `DELIBERATE` map with reasons for counts of things outside the repo; handbook §10 callout,
   CLAUDE.md "Verifying" bullet, `PAIRED` row, regenerated conventions.md, convention-proofs entry).
4. **Clear in batches, one commit each, deleting ledger rows as they go:** (a) every eight/nine
   bundles site; (b) rest of root CLAUDE.md, CONTRIBUTING, toolchain; (c) handbook except §6;
   (d) docs/systems, docs/architecture, docs README/CLAUDE, styling guide; (e) ADRs; (f) skills;
   (g) hooks, proof headers, scripts; (h) src/ and tests/ guide files; (i) test titles, `Coverage:`
   and `(N suites)` headers; (j) src/ comments and handbook §6 last, after the plain-words thread
   merges. DROP is the default; fix a stale list in the same commit; GENERATE nothing new.
5. **Delete the worklist ledger and its code path.** `DELIBERATE` remains.

## Owner questions (with the planner's recommendation)

1. Definitional counts ("two programs", "three tiers", "Five properties") stay? — yes.
2. Ratchet ceilings and `toHaveLength(N)` on registries? — ceilings stay (limits meant to move);
   size literals → key-list equality in a follow-up item; only test titles enforced now.
3. ADRs in scope? — yes for present-tense sentences (date them or name the ledger key).
4. Any count generated into prose? — none.
5. Sidebar tile table ("<- TODAY")? — date the derivation, keep one typed tripwire in the test.
6. A second rule for unregistered counts (any ≥10 digit in a live doc carries a date)? — separate item.
7. The CI gap? — add `validate:source-duplication` to ci.yml plus a test that every `per-push` entry
   without an `unwiredReason` is in a workflow; its own item.
8. AI-1b's title "121 tools now"? — fix that title by hand; .rptc stays out of scope.

## Risks

Open branches that bump a count conflict once with step 1 (take the no-number side); a branch adding
a typed count goes red after merge, so land step 1 early. Batch (j) sits beside the plain-words work:
last, one line per edit. Keep to about twelve commits.
