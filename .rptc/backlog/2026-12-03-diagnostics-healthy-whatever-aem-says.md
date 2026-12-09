---
id: EDS-90
kind: fix
area: eds
needs: []
value: low
status: shipped
---

# Diagnostics says a Code Sync check should succeed when AEM says it won't

Filed 2026-12-03, from the review of EDS-89. Read from the code, not seen live.

AEM can answer HTTP 200 with a status for the code inside it. The GitHub check in Diagnostics
(`interpret` in `src/features/eds/services/github/githubCredentialProbe.ts`) says "Credential is healthy … A
code-sync check should succeed." for every such status. The real check
(`src/features/eds/services/github/githubAppService.ts`) takes only 200 as working, and reads 404 as "the app is
not installed".

What to do: keep that sentence for 200. For 404, say what the HTTP 404 branch above it says. For any other
status, say that AEM answered and cannot serve the code yet, with the number.

## Shipped so far

- 2026-12-08  Diagnostics reads AEM's inner code status the way the real check does: 200 healthy, 404 not installed, anything else 'cannot serve the code yet' with the number (fix/diagnostics-ledger-and-link).
- 2026-12-08  fix(eds): Diagnostics reads AEM's code status the way Code Sync does (`d6b828126`)
- 2026-12-09  Released in v1.0.0-beta.154
