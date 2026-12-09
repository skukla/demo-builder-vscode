---
id: EDS-127
kind: fix
area: eds
needs: []
value: low
status: shipped
---

# The patch target test's list of real targets is out of date

Filed 2026-12-08, from the review of EDS-82 (finding F4).

`tests/features/eds/services/patches/patchTargetPolicy.test.ts` says its `REAL_TARGETS` list is
"every target across every live ledger" (verified 2026-07-29). It no longer is: it still names
`blocks/commerce-account-sidebar/commerce-account-sidebar.js` (that patch was removed 2026-10-17)
and lacks targets added since, such as `scripts/initializers/pdp.js`,
`blocks/product-list-page/product-list-page.js` and, from EDS-82/83, `blocks/tabs/tabs.css` and
`blocks/table/table.css` (those two are covered by their own test).

Fix: re-read the live ledgers in `skukla/eds-demo-patches` at its latest release and make the list
match, or drop the "every target" claim. The patches repo's own validator test has the same list.

## Shipped so far

- 2026-12-08  test(patches): the sample of real patch targets matches today's ledgers (`8b9d22c93`)
- 2026-12-09  Released in v1.0.0-beta.154
