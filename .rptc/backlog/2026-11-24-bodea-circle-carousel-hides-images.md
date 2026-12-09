---
id: EDS-80
kind: fix
area: eds
needs: []
value: low
status: shipped
---

# Bodea's Circle Carousel hides its images

Filed 2026-11-24, found while writing the shipped block examples (EDS-71).

The block's README in `skukla/bodea-source` describes "circular images with linked text below".
Its JS puts each image in a `.circle-carousel-circle` element (`circle-carousel.js` line 224), and
its CSS hides that element at every width (`circle-carousel.css` line 66, `display: none`). Nothing
else in the repo overrides it (code search for `circle-carousel-circle`: only the block's own three
files). So authors see labels only, whatever images they add.

Fix in `bodea-source`: drop the `display: none`, or say in the README that the block is labels only.

## Shipped so far

- 2026-12-03  Built, not pushed (bodea-source branch fix/block-text-and-carousel-images). The photos were hidden on purpose: the repository the block was ported from hid them in a restyle on 2026-03-04, five months before the port. The circle styles from before that are back; a carousel with no photos looks as before. Waits for the owner's yes.
- 2026-12-03  Out (owner: "Yes, with the photos"): pushed to bodea-source (abc3e21) and released in v1.0.0-beta.2. The carousel's example page on Bodea's site has real photos. A storefront that exists today gets it once EDS-91 is in, or with a reset.
- 2026-12-09  Released in v1.0.0-beta.154
