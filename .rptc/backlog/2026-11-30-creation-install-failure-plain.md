---
id: DI-27
kind: fix
area: data-installer
needs: []
value: med
status: shipped
---

# A failed creation install keeps its raw reason, and the dashboard shows it

## The problem (owner, 2026-11-30)

When the datapack install during project creation fails, the project stores the raw reason as text:
`project.datapackInstallFailure.reason` is a `string` (`services/installFailure.ts`, lines 48 to 52).
It is translated only where it is shown, through `plainFailure` (`ui/components/FailedHealthLine.tsx`,
line 90). That translator turns Commerce's words into plain ones but passes any other text through as
it is, so a library's or the system's own words (a file path, say) reach the SC word for word. Found
while reviewing the DI-24 follow-ups.

## The fix

This was one of PL-102's later stages, which ran in this order: mark every sentence Demo Builder writes
as plain at its source, then convert every screen, then switch unknown text to a plain sentence.

- Store the reason the SC reads as plain words where the failure is recorded, beside the raw text for
  the log and agents.
- Projects saved before the change already hold raw text in `reason`, and must still display safely:
  read the stored text through the same translation as today until it is replaced.

## Constraints

- Not fixed with DI-24. Nothing runs against a live store for this fix.

## Shipped so far

- 2026-12-03  Built in ab2fd2273 (the record keeps the SC's sentence in shown beside the raw reason; screens draw shown) and 3fc5eff9c (old records show only a sentence of ours they match, else a fallback). Checked in the code 2026-12-03 while closing PL-124 step 5.
- 2026-12-09  Released in v1.0.0-beta.154
