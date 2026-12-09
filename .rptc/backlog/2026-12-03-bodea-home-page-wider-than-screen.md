---
id: EDS-110
kind: fix
area: eds
needs: []
value: med
status: shipped
---

# Bodea's home page is wider than the screen

Filed 2026-12-03. The owner chose "Fix the home page width (Recommended)". The page scrolls sideways.
The owner's own Bodea storefront does it too, and so does the site Bodea was ported from.

**Cause.** In `skukla/bodea-source`, `blocks/features-grid/features-grid.css` (`.fg-inner`) and
`blocks/how-it-works-stats/how-it-works-stats.css` (`.hiws-inner`) set `width: 100%` and add padding to
it, without `box-sizing: border-box`. So each is 80px wider than the page, 40px on a phone. Beside it,
the features grid's heading is a `<header>` and takes the site header's fixed height, so its cards cover
it.

**Where.** Branch `fix/home-page-width` of `skukla/bodea-source`, not pushed to `main` and not released:
the owner sees the pictures first.

## Shipped so far

- 2026-12-03  Fixed on the branch fix/home-page-width of bodea-source, one local commit, not pushed and not released: the owner sees the pictures first. Measured on the owner's Bodea storefront with the files swapped in: the page is as wide as the window at fourteen widths from 320 to 1700, where it was 1471 at 1280, 1551 at 1440 and 430 at 390. The header's icons ran off too, so the theme file tightens the header. Features Grid's heading is no longer covered by its cards. Triptych's and the blog post's example pages fit as well.
- 2026-12-03  Released as Bodea 1.0.0-beta.3 (owner: "Yes, release it"), read back at its tag. An existing Bodea storefront gets the blocks from Apply Updates; the theme with the header follows in EDS-113.
- 2026-12-09  Released in v1.0.0-beta.154
