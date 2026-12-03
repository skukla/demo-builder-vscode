---
id: EDS-94
kind: fix
area: eds
needs: []
value: med
status: backlog
---

# Bodea's home page and examples have no photos, and two heroes have dead buttons

Filed 2026-12-03 while updating Bodea's example pages (EDS-80, EDS-81). These pages are on Bodea's
DA.live site (`skukla/bodea-source`). Every new Bodea project copies them.

- **The home page's six photos are gone.** The page names `media_` files that answer 404 on
  `main--bodea-source--skukla.aem.live` ("S3: Not Found"). A storefront built from it gets
  `about:error` in their place (seen on the owner's own Bodea storefront). The blog post and the two
  `/enrichment/` banners name such files too.
- **Seven more example pages have made-up photo addresses** (`/media_bodea-...`), so they show broken
  photos: cards-list, catalog-highlights, embed, hero-3, hero-cta, promotional-hero and video.
- **The two heroes on the home page have dead buttons.** `/fragments/hero-5` links to `app://-/...`
  and `/fragments/enterprise-platform-hero` to `vscode-file://...`. The example pages with the same
  links were corrected on 2026-12-03 (to `/customer/account` and `/support`).

**Fix.** Put real photos in DA.live beside each page and publish, as was done for the carousel (its
photos are in `/.da/library/blocks/.circle-carousel/`, from the Bodea catalog). The home page's own
six still load from the storefront Bodea was ported from. Correct the two fragments' links. These are
live pages: save each one first, and ask the owner.
