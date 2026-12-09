---
id: EDS-121
kind: fix
area: eds
needs: []
value: med
status: shipped
---

# The catalog menu block breaks a store with more than about 30 menu categories

Filed 2026-12-07 from GitHub issue #4 (part 4). Claims below are the reporter's; check
them against the block's source.

The catalog-menu block's visibility check sends one aliased `productSearch` per category in
one GraphQL operation. ACCS refuses an operation with too many root fields
(`MAX_ROOT_FIELDS_LIMIT`): the reporter measured 30 succeeding and 33 failing on one tenant.
The menu is then empty. It showed up through EDS-120 (the wrong store had 34 categories),
but any catalog with more menu categories than the limit breaks the same way.

Fix: send the visibility check in batches under the limit, or replace it with one search
using a category facet. Find where the block's source lives (the Demo Builder Blocks
library) and whether a release of that library is needed for SCs to get it.

## Checked 2026-12-07

- **Confirmed** in `skukla/demo-builder-block-library` at `v1.0.0-beta.1`:
  `blocks/catalog-menu/catalog-menu-core.js` `visibilityQuery` puts one `productSearch` per
  category into one operation, and `keepVisible` sends it once for every category the menu draws.
- **Fix written, not pushed** (that repository is not this one): the check goes in requests of at
  most 25 searches, sent together, with a test of a 60-category menu (25, 25, 10). The library's
  own tests pass. The patch went to the owner in the beta.154 fix report, for `git am` in that
  repository.
- **A library release is needed.** Creation and the update check both read a library at its newest
  release (`src/features/updates/services/blockLibraryInstall.ts:176`,
  `src/features/updates/services/addonUpdateChecker.ts:107`). After a `component-release` of the
  library, new storefronts get the fix and existing ones are offered a Demo Builder Blocks update.
  Nothing changes in this repository.

## Shipped so far

- 2026-12-07  Released in demo-builder-block-library v1.0.0-beta.2 (https://github.com/skukla/demo-builder-block-library/releases/tag/v1.0.0-beta.2): the menu checks categories in requests of at most 25 searches (library commit 613d84f).
- 2026-12-09  Released in v1.0.0-beta.154
