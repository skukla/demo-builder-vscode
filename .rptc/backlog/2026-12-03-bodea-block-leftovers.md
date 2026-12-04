---
id: EDS-92
kind: fix
area: eds
needs: []
value: low
status: backlog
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
