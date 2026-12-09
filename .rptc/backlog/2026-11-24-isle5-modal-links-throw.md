---
id: EDS-84
kind: fix
area: eds
needs: []
value: low
status: shipped
---

# Isle5's pop-up links throw an error

Filed 2026-11-24, found while writing the shipped block examples (EDS-71).

`scripts/commerce.js` in `stephen-garner-adobe/isle5` (commit `b1065ca`, lines 828 to 829) opens a
link to a `/modals/` page with `const { openModal } = await import('.../blocks/modal/modal.js')`
and then calls `openModal(...)`. `blocks/modal/modal.js` exports only a default
`createModal(contentNodes)` (line 4), so `openModal` is undefined and the click throws instead of
opening the dialog.

The repo is not ours, so this is a report to its owner: import the default and pass it the
fragment's content, or export an `openModal` from the modal block.

## Shipped so far

- 2026-12-03  Still there at b1065ca, and it comes from Adobe's template (EDS-93). Fix tried in a local copy; a message for Isle5's owner is written for the owner to send.
- 2026-12-08  2026-12-08: closed as covered by EDS-93 (owner's yes): the modal-links-open patch fixes pop-up links on every B2B storefront, Isle5's included; it is released and checked live at the beta.154 cut.
- 2026-12-09  Released in v1.0.0-beta.154
