---
id: PL-126
kind: feature
area: platform
needs: [PL-125]
value: med
status: shipped
---

# Teach the Hand-Count Scanner the Words It Misses

Filed 2026-12-01, from PL-125 batch (i). The owner said yes to filing it.

## Why

The hand-count scanner (`scripts/lib/handCounts.js`) only flags a number in front of a noun it
knows. Those nouns come from `COUNTABLE_ROWS` in `scripts/lib/handCountsTable.js`. Words such as
"tests", "suites", "pushes", "flags" and "actions" are not on that list. So "(7 suites)",
"Coverage: 30 tests" and "all three pushes" all got past it.

Batch (i) found these by review, not by the scan. It took three review rounds, and each round
turned up a few more. Counts the scanner cannot see were never put in the worklist ledger, so
the suite cannot keep them out either.

## What to do

- Add the missing nouns to `COUNTABLE_ROWS`. At least "tests" and "suites", and look for others
  in the same family ("cases", "pushes", "flags", "actions", "declarations").
- Run the scan over the whole repo and see how many new hits each word adds before deciding.
  A broad word can flag text that is not a count of anything in the repo. The table already
  weighs this for "tools", "sites" and "entries".
- Clear the hits it finds (drop by default, as in PL-125), or exempt them in `DELIBERATE` with
  a reason. Do not use the worklist ledger for them: PL-125 step 5 deletes it.

## Known leftovers this would catch

- Comments inside test bodies that state skill counts next to the assertion that checks them,
  for example "15 always-on minus the 3 playwright skills" in
  `tests/features/project-creation/services/aiBundle/skillsWriter.toolGating.test.ts`.
- "these three flags", "The three actions" and "The three pushes" in
  `tests/features/eds/ui/hooks/useGitHubAuth.test.tsx`.
- "Target Coverage: 75%+" lines are goals, not counts. The new nouns must not flag them.

## Shipped so far

- 2026-12-01  The scanner now reads "suites" in code comments too and has a "tests" row; 159 sites in 127 files cleared in the same change (dropped, or kept as history with the event's date). The broader words (cases, flags, actions, pushes, declarations, categories) were measured and left out on the owner's choice.
- 2026-12-09  Released in v1.0.0-beta.154
