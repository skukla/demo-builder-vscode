---
id: EDS-120
kind: fix
area: eds
needs: []
value: high
status: shipped
---

# Headless create writes the template's store codes into config.json

Filed 2026-12-07 from GitHub issue #4 (part 3). Claims below are the reporter's, read
from the minified bundle; they are leads until checked against the source.

An agent's `create_project` without a `storeScope` writes `config.json` with the
template's store headers (website `base`, store and store view `default`) although the
project's own settings hold the package's codes. The storefront then reads the wrong store:
the category menu lists another store's categories and category pages show no products.

Reported cause: the package's config defaults are applied to the project's copy, but the
storefront setup reads the raw request's component configs, which in the headless path hold
only the GraphQL endpoint.

Likely link to EDS-114: the product page service may refuse the category pages because it
asks the wrong store for categories that exist only in the package's store. Check this
first; if it holds, fixing this fixes EDS-114's root cause.

Fix for beta.154: storefront setup reads the configs with defaults applied, for both doors.
Consider a check after the code sync that the published `config.json` headers match the
project's settings.

## Shipped so far

- 2026-12-07  The cause was beta.153's executor.ts:308, which built the setup context from the raw request; EDS-76 (b3ed38ad4, on develop, not yet released) already builds it from the filled settings. Added: creation checks the written config.json names the project's store before pushing it (executorEdsPhase.ts checkConfigJsonStore), and a real-catalog test from the agent's request to the rendered config.json.
- 2026-12-09  Released in v1.0.0-beta.154
