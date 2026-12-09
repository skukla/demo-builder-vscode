---
id: EDS-113
kind: feature
area: eds
needs: []
value: med
status: shipped
---

# Should Apply Updates bring a brand's own files to an existing storefront?

Filed 2026-12-03, from EDS-110. It needs the owner's decision.

A Bodea storefront gets four files from `skukla/bodea-source` besides its blocks: the theme
(`styles/bodea-theme.css`), two scripts and the rack finder's data (`brandAssets` in
`demo-packages.json`). Creation and a reset copy them (`brandAssetPublisher.ts`). No update does: nothing
under `src/features/updates` reads `brandAssets`.

So when Bodea's next release fixes the header (EDS-110), an existing Bodea storefront gets the fixed
blocks from Apply Updates (EDS-91) and keeps the old theme, and with it the header that is too wide.

**Recommended:** let Bodea Blocks' update bring these files too, by the same rule as a block: replace a
file that is exactly the library's at some commit, and leave and name one the SC changed. The theme is the
file an SC is most likely to edit, so the naming matters. Until then the way is a reset.

## Shipped so far

- 2026-12-03  Built (owner: "Yes, in beta.154"). A brand's own files come with the update of its block library, through the same code as a block (EDS-91): replaced only when the file is exactly the library's at some commit, else left and named. A file the storefront never had is added, with its link in head.html; one the SC took out stays out. Read-only check on the owner's bodea project: it would replace styles/bodea-theme.css and add scripts/submit-json.js, which it never had; the other two files and head.html are current. Live test 16.3.
- 2026-12-09  Released in v1.0.0-beta.154
