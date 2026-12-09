---
id: PL-130
kind: fix
area: platform
needs: []
value: med
status: shipped
---

# A failed prerequisite install leaves Install and Recheck switched off

Filed 2026-12-03, found while doing PL-129 and again by its review. Read from the code, not seen live.

While a tool installs, the Prerequisites step switches off every Install button and Recheck
(`installingIndex` in `src/features/prerequisites/ui/steps/hooks/usePrerequisiteState.ts`). They come
back on only when that row's status is `success`, or when the extension says the install is over
(`prerequisite-install-complete`). A failed install sends neither: `installHandler.ts` sends the row an
`error`, and a check after the install that failed sends a `warning`. So the row tells the SC to "Click
Recheck to verify", and Recheck cannot be clicked until they leave the step and come back.

What to do: switch them back on for any status of that row other than `checking`. Also give the row a
status when `handleInstallPrerequisite` answers "Installation verification failed": it answers without
one today, so the row keeps reading "Installing".

## Shipped so far

- 2026-12-03  Built. Any status of the installing row but "checking" turns Install and Recheck back on. An install whose check afterwards answers with nothing now ends the row too: "Installation verification failed. Click Recheck to verify." Not seen live.
- 2026-12-09  Released in v1.0.0-beta.154
