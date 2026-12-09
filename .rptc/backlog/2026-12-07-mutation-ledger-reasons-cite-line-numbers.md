---
id: PL-134
kind: fix
area: platform
needs: []
value: low
status: shipped
---

# Mutation ledger reasons that name another line by number go stale

Filed 2026-12-07, from the review of the EDS-75 sitemap fix (finding F2, there before the change).

An entry in `scripts/mutation-equivalents.ledger.json` for
`src/features/eds/services/daLive/daLiveContentReferences.ts` explained itself by "the final guard on
line 119". That guard was on line 99 before the EDS-75 change and on line 104 after it. The enforcer (`tests/sop/mutation-equivalents-ledger.test.ts`) pins each
entry's own anchor, but nothing checks a line number written inside its `reason` or `decision` text.

That one entry was rewritten in the EDS-75 commit to name the guard by its text. Left to do: find any
other entry whose `reason` or `decision` names a line by number, rewrite it to quote the code instead,
and consider having the enforcer refuse `line \d+` in those fields.

## Shipped so far

- 2026-12-08  All 45 entries that cited a line number now quote the code; the enforcer and `ledger check` refuse a new citation. `ledger set` rewrites a field in place (fix/diagnostics-ledger-and-link).
- 2026-12-08  fix(mutation): ledger reasons quote code, and entries on repeated lines say which copy (`6b582d1de`)
- 2026-12-09  Released in v1.0.0-beta.154
