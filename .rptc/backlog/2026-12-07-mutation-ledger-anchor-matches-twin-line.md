---
id: PL-135
kind: fix
area: platform
needs: []
value: low
status: shipped
---

# A mutation ledger entry can point at the wrong copy of a repeated line

Filed 2026-12-07, from the third review of the EDS-75 sitemap image fix (finding F3, there before
the change).

An entry in `scripts/mutation-equivalents.ledger.json` for
`src/features/eds/services/daLive/daLiveFileCopy.ts` explains "the return after the retry for-loop",
which is unreachable. Its `line` pointed at a different `return false;`: the one inside the catch,
which can run. The enforcer (`tests/sop/mutation-equivalents-ledger.test.ts`) checks only that the
anchor text is on that line, so any line reading `return false;` passes. The mismatch was already in
the ledger before EDS-75 (the entry said 297, the catch return, while the after-loop return was 300).

That one entry was moved to the right line (287) in the EDS-75 commit. Left to do: find other entries
whose anchor is a line that repeats in its module (`return false;`, `} else {`, `try {`), check each
points where its `reason` says, and consider having the enforcer require a longer anchor, or a
neighbouring line, when the anchor text occurs more than once in the module.

## Shipped so far

- 2026-12-08  All 185 entries on a repeated line read against their reasons: 3 moved to the right copy (VersionSatisfactionChecker try-path duration; appBuilderRemovalState's two caller-sync guards), 1 stale entry removed (mcpDriftDetector user-config catch, whose code is gone), 33 left ambiguous because their reason fits several copies. Every such entry now carries `near`, a unique line beside it, and the enforcer refuses one without (fix/diagnostics-ledger-and-link).
- 2026-12-08  fix(mutation): ledger reasons quote code, and entries on repeated lines say which copy (`6b582d1de`)
- 2026-12-09  Released in v1.0.0-beta.154
