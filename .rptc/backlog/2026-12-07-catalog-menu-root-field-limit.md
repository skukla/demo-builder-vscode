---
id: EDS-121
kind: fix
area: eds
needs: []
value: med
status: backlog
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
