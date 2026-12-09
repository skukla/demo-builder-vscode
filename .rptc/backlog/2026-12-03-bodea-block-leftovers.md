---
id: EDS-92
kind: fix
area: eds
needs: []
value: low
status: shipped
---

# Small older faults in Bodea's blocks

Filed 2026-12-03 from the review of EDS-80 and EDS-81. All in `skukla/bodea-source`, all there
before that work (commit `2fd511e`).

- **Hero 6 counts up to wrong figures.** `hero-6.js`, `initCountUp`: "$4.2B" ends as "4.22B" and
  "8,400+" as "84000+", because it takes every digit out of the text and treats the rest, by length,
  as the ending. Every shopper sees it. Keep what stands before and after the number.
- **Circle Carousel hides items on phones and tablets.** `circle-carousel.js` draws the arrows only
  for more than six items, whatever the screen. Three to six items on a phone (five or six on a
  tablet) leave some that cannot be reached: the README promises swiping and the code has none.
- **Guided Selling's `secondary-cta-href` row does nothing.** `guided-selling-luxe.utils.mjs` fills in
  `/server-racks` first when the questions file has no link.
- **Guided Selling draws a server cabinet** beside every step without a photo, whatever is sold. It
  also covers the panel's tags.
- **README lines that are not true.** Guided Selling: `personaOrder[]` is not read. Triptych:
  `triptych-table.txt` does not exist. Hero 5: the `|` in rows 8 to 13 is not escaped, so GitHub cuts
  those cells off.

## 2026-12-08: all five fixed on a branch, not released

All on `skukla/bodea-source` branch `fix/block-leftovers` (pushed, not merged), one commit each:

- Hero 6 count-up: `7cf9578`. "$4.2B" and "8,400+" now end as written.
- Circle Carousel: `813d077`. Arrows and dots follow what fits on the current screen; swipe added.
- Guided Selling `secondary-cta-href`: `c29c1c0`. The row applies when the questions file has no link.
- Guided Selling cabinet: `7442d57`. The drawing is removed; the tags show.
- README lines: `eb1dbe0` (Guided Selling, Triptych, Hero 5).

The repo has no unit tests, so each was checked with a script or a headless Chromium run, old code
against new. Full `npm run lint` and the drop-in import check pass.

Left: merge to `main` and a release through `component-release`, both waiting for the owner's yes.
Two things this did not change: the cabinet's place is now an empty glow (a default picture is a
design call), and the questions file still carries the unread `personaOrder` key.

## 2026-12-08: released as 1.0.0-beta.4

With the owner's yes: the unused `personaOrder` key is removed (`e57baf7`; rankings the same for all
1,024 answer combinations), the version bumped (`8cffc3e`), and the branch merged through
skukla/bodea-source#1 (merge commit `1f0a965`) once every check passed. The AEM PageSpeed check
first failed only because the PR had no preview link; with one it scored 96 mobile, 100 desktop.
`component-release` dry run passed, then published `v1.0.0-beta.4` (pre-release).

SCs get it on their next Check for Updates (or the `apply_updates` tool): the Bodea Blocks library
update reads the newest release. Not yet confirmed on a live project.

Still open: the empty glow where the cabinet was (design call).

## Shipped so far

- 2026-12-09  Released in v1.0.0-beta.154
