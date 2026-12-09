---
id: EDS-124
kind: fix
area: eds
needs: []
value: med
status: shipped
---

# apply_updates says applied: 0 after it removed a block library

Filed 2026-12-07, seen in the beta.154 live run. For beta.154.

`apply_updates` takes out the blocks of a library `configure_project` unticked (EDS-118). Its answer
then said `applied: 0`, so the agent read the run as having done nothing.

## Cause

`applied` is `result.totalApplied`, the updater's own count. The removal runs before the updater
(`runPendingBlockLibraryWork`), outside that count (`src/features/ai/server/applyUpdatesTool.ts`). The
"nothing applied" check already adds the removals; `applied` did not.

## Fix

`applied` adds the libraries whose removal did not fail, the same number the "nothing applied" check
now uses, and `failed` adds the ones that did. Libraries are counted, not lines: a removal answers one
line per library, plus one more when the DA.live block list was not refreshed, which the old check
counted as a second removal.

## Shipped so far

- 2026-12-07  fix(ai): apply_updates counts the block libraries it removed (`e1247f1cf`)
- 2026-12-09  Released in v1.0.0-beta.154
