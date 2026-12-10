---
id: EDS-95
kind: fix
area: eds
needs: []
value: low
status: shipped
---

# A reset names lost site admins only in a progress line that moves on

Filed 2026-12-03, found while building EDS-86. Read from the code, not seen live.

A reset can lose site admins twice: when it moves a storefront to its new name (`edsResetService.ts`)
and when it writes the site configuration (`edsResetConfigStep.ts`). Before the fix, when the step went
on, the names appeared only in a `⚠️` progress line, which the following stage's line replaced. The reset's result carried no
`lostGrants`, so neither the SC nor the agent found them at the end, whether the reset succeeded or
failed later. Nothing in the app can give those admins back.

What to do: carry `lostGrants` on the reset's result, and show them at the end in the window and in the
agent's answer, as Repair Site Configuration does. A move that fails already names them in its error.

## Shipped so far

- 2026-12-03  Built: the reset's result carries the lost admins. A reset that works names them first among what it finished around, one that fails names them in the failure: in Reset Selected, in an Edit that changes the package, and in reset_project's answer (lostGrants too). The words are Repair Site Configuration's. Not seen live: it needs a site with a second admin.
- 2026-12-09  Released in v1.0.0-beta.154
