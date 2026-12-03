---
id: EDS-95
kind: fix
area: eds
needs: []
value: low
status: backlog
---

# A reset names lost site admins only in a progress line that moves on

Filed 2026-12-03, found while building EDS-86. Read from the code, not seen live.

A reset can lose site admins twice: when it moves a storefront to its new name (`edsResetService.ts`)
and when it writes the site configuration (`edsResetConfigStep.ts`). When the step then goes on, the
names appear only in a `⚠️` progress line, which the next step replaces. The reset's result carries no
`lostGrants`, so neither the SC nor the agent finds them at the end, whether the reset succeeds or
fails later. Nothing in the app can give those admins back.

What to do: carry `lostGrants` on the reset's result, and show them at the end in the window and in the
agent's answer, as Repair Site Configuration does. A move that fails already names them in its error.
