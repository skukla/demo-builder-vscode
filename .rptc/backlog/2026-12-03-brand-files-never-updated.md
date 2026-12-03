---
id: EDS-113
kind: question
area: eds
needs: []
value: med
status: backlog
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
