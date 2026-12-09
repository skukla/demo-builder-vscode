---
id: PL-132
kind: fix
area: platform
needs: []
value: low
status: shipped
---

# Install on a tool that is already there leaves its row reading "Installing"

Filed 2026-12-03, from the review of PL-130. Read from the code, not seen live.

The Prerequisites step sets a row to "Installing (this could take up to 3 minutes)" when the SC presses
Install. When the extension then finds nothing left to install, it only says the install is over
(`prerequisite-install-complete`) and sends the row no status. That happens in three places in
`src/features/prerequisites/handlers/installHandler.ts`: the early returns in `resolveNodeTargetVersions`
(two) and `resolvePerNodeTargetVersions`. The check that follows starts at the next row, so this row keeps
waiting and Continue stays off. Recheck clears it.

An SC meets it after installing the tool by hand, or on a second press after a failed check.

What to do: have the check that follows start at this row, not the next one
(`usePrerequisiteState.ts`, `fromIndex`), so the row gets its real answer. Do not simply send `success`: the
third place can also mean that the Node version the tool needs is missing.

## Shipped so far

- 2026-12-03  Built. When Install finds nothing left to install, the check that follows starts at that row, so it gets its real answer. The earlier 'not installed' was also kept for five minutes, so it is dropped first. Tests only: not seen live.
- 2026-12-09  Released in v1.0.0-beta.154
