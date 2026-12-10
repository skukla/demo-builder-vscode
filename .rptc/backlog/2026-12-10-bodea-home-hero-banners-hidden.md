---
id: EDS-132
kind: fix
area: eds
needs: []
value: high
status: built
---

# Bodea home page shows no hero banner

Filed 2026-12-10, from the lead on EDS-128. Checked in a browser on a Bodea project
storefront (`main--my-commerce-demo--skukla.aem.live`), read only.

The home page has two `targeted-block`s, each naming a hero fragment: one for customer group 1
(signed-in), one for group 0 (guest). Both render empty, zero height. Two causes, both proven.

## Cause 1: the row label (Bodea's content)

The page labels the row "Fragments". Bodea's `blocks/targeted-block/targeted-block.js` reads
`blockConfig.fragment`, and `readBlockConfig` keys a row by its label, so the key is
`fragments` and `fragment` is undefined. The block then shows its last row as the content:
the text "Fragments /fragments/hero-5", not the hero. Both fragment pages exist (200).

Proof: in the test browser, with the guest group given by hand (below), the page as served
showed "Fragments /fragments/hero-5" (86px). The same page with the label changed to
"Fragment" in the browser only showed the full hero (1180px, "The future of enterprise
infrastructure").

## Cause 2: a first visit has no customer group (Adobe's personalization dropin)

Read from the shipped dropin (`scripts/__dropins__/storefront-personalization/api.js` and
`containers/TargetedBlock.js`). The dropin fetches the shopper's group only on cart events
(`cart/updated`, or `cart/initialized` after a sign-in or an order). Until then the
`personalization_dropin_data` cookie holds `groups: []`, and a block that names a group
renders nothing. A fresh visitor, which is how an SC opens a demo, has no cart, so neither
banner shows even with the label fixed. Measured: a clean browser had `groups: []`; with the
cookie set to the guest group (`MA==`) the guest banner rendered.

## Fix (owner's choice)

1. Change "Fragments" to "Fragment" on the two rows of the Bodea source home page (DA.live,
   a content write), or have Bodea's block accept both labels (a code change in its repo).
2. For cause 2, either make the guest banner unconditional (drop its Customer Groups row, so
   it always shows, and keep the signed-in one targeted), or seed the guest group on first
   load. The first is a content edit and matches what a demo needs.

## Also seen (not this item)

The project's `head.html` loads `scripts/bodea-customer-group.js` without the page nonce, so
the browser's security policy blocks it (guest group pricing off). EDS-122 fixed this in
beta.154; this project was created 2026-10-15 and has not been re-vendored since. A reset on
beta.154 or later should fix it; worth confirming in the beta.155 walk.

## Shipped so far

- 2026-12-10  Fixed in the Bodea source home page (DA.live, written and published with the owner's yes): both rows relabelled Fragment, and the guest banner's Customer Groups row removed so it always shows. Rendered in a fresh browser with no cart: the guest hero shows (1180px). A signed-in shopper with a cart sees both banners, accepted by the owner. Existing projects keep their old copy until a reset.
- 2026-12-10  Bodea beta.5 released (guest seeded into the guest group on a first visit). DA.live source home page: the guest block's Customer Groups 0 row restored, Fragment labels kept; written and published, live plain.html shows both group rows. Consent turned off in user settings at the owner's request to make the write while away.
- 2026-12-10  docs(tests): test 23, the Bodea home page shows one banner per shopper (`76e197e0a`)
- 2026-12-10  docs(backlog): EDS-132 fixed in the Bodea source page, AI-99 checked live (`90b8d53bd`)
- 2026-12-10  docs(backlog): file EDS-132, the Bodea home page shows no hero banner (`eb34a2959`)
