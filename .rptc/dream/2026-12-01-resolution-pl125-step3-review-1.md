# Resolution of review pl125-step3-review-1

Date: 2026-12-01
Reviewer: rptc:code-review-agent
Model: opus
Scope: scripts/lib/handCounts.js, scripts/lib/handCounts.d.ts, tests/scripts/handCounts.test.ts, tests/sop/no-hand-counts.test.ts, tests/sop/hand-counts.ledger.json, docs/development/handbook.md, CLAUDE.md, tests/sop/claude-md-handbook-agreement.test.ts, scripts/convention-proofs.mjs, docs/development/conventions.md

4 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| F1 | medium | Fit: the new 'Never type how many' paragraph is inserted between 'Never publish an identifier…' and 'And this paragraph then broke its own rule', so 'this paragraph' now points at the count rule instead of the identifier paragraph it describes. | PROPOSE FIX | Moved the paragraph after 'And this paragraph then broke its own rule', which now sits straight after the identifier paragraph it describes. |
| F2 | low | Request: MARKDOWN_OUT also skips scripts/overnight/, which is not in the plan's step 2 skip list, hiding 3 hits without the deviation being recorded. | PROPOSE FIX | The skip stays (the overnight notes are run records, like .rptc) and is now in the plan's step 2 skip list, marked as added in step 3. |
| F3 | low | Request: CODE leaves out root configs, .claude/skills/*/ scripts and .py files (45 files), so a count typed into them later passes, against 'no count anywhere'; there are zero hits in them today. | PROPOSE FIX | CODE now takes any ts/tsx/js/jsx/mjs/cjs/css/rule/sh/py file git lists; the records-and-templates skip applies to code too. The wider scan found one new hit, a mockup under .rptc/complete/, which the shared skip now covers; the hit count is unchanged at 165 in 100 files and the ledger matches. |
| F4 | low | Correctness: one DELIBERATE row excuses every hit in its file with the same '<cardinal> <noun>' label, so a newly typed duplicate of a deliberate count would pass. | PROPOSE FIX | excuse() lets each DELIBERATE row excuse one hit, and reports rows left over; a CONTROL test plants two copies of one count with one row (one stays live) and a row naming a missing count (reported unmatched). |
