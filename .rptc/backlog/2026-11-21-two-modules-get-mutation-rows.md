---
id: PL-117
kind: chore
area: platform
parent: PL-48
needs: []
value: low
status: built
rechecked: 2026-12-10 pass
---

# agentsMdSections and useProjectSelectHandlers get mutation-baseline rows

Filed 2026-11-21 from the backlog reconciliation. PL-48 wrote "FOLLOW-UP FOUND, do not lose": these
two modules were never measured.

The PL-50 fallback (25499dc50) made them measurable, and PL-50 probed agentsMdSections once at
54.55%, but `reports/mutation/baseline.json` has no row for either module.

Done when both have baseline rows measured through the suites that exercise them.

## Shipped so far

- 2026-11-23  Loop 2026-11-23: not started. The baseline rows come from Stryker runs, the overnight cadence the loop does not start (CLAUDE.md: never inside the sweep, a person starts them). Ready to run: npm run test:mutation:sweep for the two modules.
- 2026-12-10  Loop 2026-12-10: measured both modules through new mirrored suites (fe60a1277). agentsMdSections.ts 77.33% (35 wording survivors, 3 ledgered equivalents; focus selected 292 suites before its suite existed, now 1). useProjectSelectHandlers.ts 100%. Short focus runs, not the overnight sweep. Also found why runs stalled: .jest-cache was in no Stryker ignore list.
