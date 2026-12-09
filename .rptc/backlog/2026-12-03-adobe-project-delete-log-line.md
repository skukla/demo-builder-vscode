---
id: PL-131
kind: fix
area: platform
needs: []
value: low
status: shipped
---

# The log still says an Adobe project "was not deleted" when nobody knows

Filed 2026-12-03, from the review of PL-128. The SC never sees it.

PL-128 took "The project was NOT deleted." out of the warning, because a delete that got no answer can
still finish at Adobe. The log line for the same failure still claims it (`finalizeTeardown` in
`src/features/authentication/handlers/deleteAdobeProjectHandler.ts`).

What to do: write "Could not delete Adobe project <id>: <reasons>" there.

## Shipped so far

- 2026-12-03  Built. The log line says "Could not delete Adobe project", as the warning does.
- 2026-12-09  Released in v1.0.0-beta.154
