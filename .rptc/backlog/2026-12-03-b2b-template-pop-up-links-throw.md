---
id: EDS-93
kind: fix
area: eds
needs: []
value: low
status: backlog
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
