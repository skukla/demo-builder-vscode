---
id: EDS-87
kind: fix
area: eds
needs: []
value: low
status: backlog
---

# An AEM outage tells the SC to change their GitHub account

Filed 2026-12-03, from the review of PL-124 step 6. Read from the code, not seen live.

`buildUndeterminedAppCheckError` (`src/features/eds/services/appInstallationResolver.ts`) says "AEM rejected
your GitHub sign-in. Select "Change" beside your GitHub account…" for every status AEM answers.
`githubAppService.ts` sends it a 429 and any 5xx as well as a 401 and a 403. So when AEM itself is down or
busy, the SC is sent to change an account that is fine. The status is in the log.

What to do: keep that sentence for 401 and 403, and say for the rest that AEM couldn't answer and to wait a
minute before running setup again. Hold it in `storefrontSetupPhaseHelpers.test.ts`, beside "treats a 5xx
the same as a 401".
