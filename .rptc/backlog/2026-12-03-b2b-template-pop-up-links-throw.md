---
id: EDS-93
kind: fix
area: eds
needs: []
value: low
status: shipped
---

# Pop-up links do nothing on every B2B storefront

Filed 2026-12-03 while checking EDS-84. Isle5's broken pop-up links come from Adobe's template, so
every storefront Demo Builder builds from it has them too.

`scripts/commerce.js` in `adobe-commerce/boilerplate-b2b-template` (lines 915 and 916 at `f8eb94d`,
891 and 892 on `main` on 2026-12-03) opens a link to a `/modals/` page with
`const { openModal } = await import('.../blocks/modal/modal.js')`. At `f8eb94d`,
`blocks/modal/modal.js` exports only a default `createModal(contentNodes)`. The click is stopped,
then throws "openModal is not a function", so the shopper sees nothing happen.

Fix: a small patch in `skukla/eds-demo-patches` (`b2b`). The same change was tried in a local copy of
Isle5 on 2026-12-03 and opens, closes and reopens the page in a dialog: import the default export,
load the linked page with `loadFragment` from `blocks/fragment/fragment.js`, pass its nodes to
`createModal`, then call `showModal()`.

## Shipped so far

- 2026-12-03  Patch modal-links-open built on the branch fix/pop-up-links of skukla/eds-demo-patches, in both B2B ledgers, with a canary check that opens, closes and reopens the pop-up and fails without the patch. Proved on a local copy of the canary storefront. Held: the owner sees the before and after first. Left: merge (its gate then releases it), and add the id to the six codePatches lists in demo-packages.json, which the canary reads from this repo's master.
- 2026-12-03  Owner: "Yes, with beta.154". The id is in the six codePatches lists, and an update no longer calls a listed patch that is not released yet a fix it could not put back. Correction to the note above: the lists do not decide who gets it. Creation, reset and update put in every released patch that fits (storefrontRepairs.ts, in beta.153 too), so its release reaches every SC at once. The merge and its live test are in the beta.154 release test plan.
- 2026-12-09  Shipped 2026-12-08: eds-demo-patches PR 4 merged and released by its gate (v1.1.11) at the beta.154 cut.
