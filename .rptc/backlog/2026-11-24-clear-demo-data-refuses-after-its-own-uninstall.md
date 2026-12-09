---
id: DI-21
kind: fix
area: data-installer
needs: []
value: high
status: shipped
---

# Clear Demo Data uninstalls the datapack, then refuses to clear: "Commerce changed since the list was made"

## The field report (2026-11-24, beta.153)

An SC with the Bodea datapack installed chose **Clear Demo Data** (not Clear Instance). After
2 minutes 48 seconds the modal said:

> Couldn't Clear. Uninstalled the datapack Bodea first. Commerce changed since the list was made,
> so nothing was cleared. Check what would be removed again (92 things now).

The SC's debug logs showed the uninstall succeeding, which read as a contradiction. It is not
one: Clear runs the uninstall first, and the refusal comes after. A later Clear did remove all 92
items, so a retry works.

## What the code does (read 2026-11-24)

Paths under `src/features/data-installer/`.

1. The check builds its list as if the pack were already removed (`handlers/demoDataCheck.ts`,
   `asIfRemoved: pack`), so the pack's objects are on the list shown to the SC.
2. Clear runs the uninstall first (`handlers/demoDataClear.ts`, `uninstallFirst`).
3. It re-reads, re-plans, and refuses if the new plan holds anything not on the shown list
   (`services/demoDataWipe/wipeRun.ts`, `withinPlan`, which throws `WipeChangedError`). Settings
   the uninstall put back are let through (`setBack`).
4. On refusal it offers a fresh list. The uninstall is not undone.

By design, the uninstall's deletes leave a subset of the shown list, so this should NOT fail every
time. **Root cause of the field failure is not found.** Leads, none proven:

- A data type whose read failed during the check (for a reason other than being slow) is left off
  the shown list without blocking Clear. If it reads fine at run time, its ids are new and
  `withinPlan` refuses. A comment in `demoDataClear.ts` (about line 179) says as much.
- A setting the uninstall puts back under a key outside `setBack`.
- Something else wrote to Commerce during the 2 m 48 s.

The falsifying evidence is the SC's debug log for the Clear run: it should name what was new in
the second plan. Ask for it, or reproduce on a test instance with an adopted-heavy install like
the one in [[DI-20]].

## Also wrong even if the cause is benign

- "Uninstalled the datapack Bodea first" leads a sentence about failure. The SC reads success and
  failure in one breath. Lead with what state Commerce is in now.
- The message should say which kind of thing changed, so the SC can tell whether to retry.

## What done looks like

- The cause is found and fixed, with a regression test that runs uninstall-then-clear on a
  record with adopted objects.
- If a refusal is still possible, the modal says what changed and what is left, in that order.

Filed 2026-11-24 from a colleague's bug report.

## Shipped so far

- 2026-11-30  fix(datapacks) 92f476656 on fix/di-22-bodea-install (pushed, not merged). Cause found in code: a setting a datapack writes store-wide is recorded path@default, and Clear's allowance for settings the uninstall puts back covered only website ones; putting a store-wide value back can leave a website's own value differing from the default, which Clear refused as new. Fits the report (the later check found 4 B2B website settings), not confirmed from that run's log. Clear Demo Data and Clear Commerce Instance now allow it on every website cleared; end-to-end test fails with the fix off. Refusal leads 'Nothing was cleared', names what was new, then what was uninstalled. Left: live check; whether Bodea writes store-wide settings needs a signed-in read of the pack.
- 2026-11-30  fix(datapacks): say plainly when Clear stops after uninstalling, and offer Clear Again (`92fdbb1f5`)
- 2026-11-29  docs(backlog): DI-19, DI-20, DI-21 built; DI-22 records the pack fix and what is left (`8ef157225`)
- 2026-12-09  Released in v1.0.0-beta.154
