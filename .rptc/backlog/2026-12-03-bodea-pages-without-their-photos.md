---
id: EDS-94
kind: fix
area: eds
needs: []
value: med
status: shipped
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

## Shipped so far

- 2026-12-03  Repaired on the live site (owner: "Yes, repair them now"). The home page's six photos, the blog post's cover and the two enrichment banners come from the site Bodea was ported from, now stored in DA.live beside their pages. The seven example pages have photos from the Bodea catalog. The two heroes' and the catalog list's dead buttons go to /customer/account, /support and /racks. Each page was saved first, published, read back and looked at live. New Bodea projects copy the repaired pages; a project that exists today keeps its own copies until its content is copied again.
- 2026-12-03  The joke video on the Embed example is now Google's data center tour, checked playing, and the flamingo on the blog post and the video example is a photo from the Bodea catalog (owner: "Replace the joke video", "Replace the flamingo"). Saved first, published, read back and looked at live.
- 2026-12-09  Released in v1.0.0-beta.154
