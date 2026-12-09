---
id: EDS-114
kind: fix
area: eds
needs: []
value: med
status: shipped
---

# Catalog menu: every category page 404s on one site

From GitHub issue #3 (beta.153). Creating a storefront from a shipped B2B package, the
"Adding the catalog menu" step paused: every category page Demo Builder tried to publish
failed its preview with `404 ... Unable to fetch '/<path>.md' from 'html2md'`. "Check Again"
failed the same way each time; "Skip This Step" let creation finish.

## What the issue claims, and why it is not the cause

The issue's title says the pages fail because no DA.live document is created first. That is
not how category pages work (`categoryPagePlan.ts`, `categoryPagePublish.ts`): they come from
the product page overlay (`render-pdp`), and DA.live is only where Helix falls back when the
overlay answers 404. An `html2md` 404 therefore means **the overlay declined the path, and
DA.live had nothing there either** — expected, since no document is meant to exist.

Checked 2026-12-07 against the owner's own project on the same package (read-only GETs): the
same category paths are live there through the overlay, with an empty
`/authored-category-pages.json` and no DA.live documents. The deployed overlay's build
(`/__version`) holds the category code read for this (`accs-discovery-service`,
`actions/render-pdp/index.js`, `actions/lib/category-page.js`). So the step's code does what it
was designed to do; it does not reproduce from the code.

## What the failure does say

In the reported run, every overlay path failed, not some of them. The package ships its own
pages for the other categories, which the step leaves alone
(`findOwnCategoryPages`, `existingCategoryPages.ts`), so the failed set was the whole set the
overlay was asked for. That points at something site-wide, and the overlay has three
site-wide reasons to answer 404 for a category (`category-page.js`, `resolveCategory`):

1. `off`: the site's published `/authored-category-pages.json` could not be read from the live
   tier.
2. `unknown`: the site's `config.json` or the Catalog Service `categories(ids: [])` query
   failed.
3. `absent`: the query answered, without these categories.

One real difference between the two reads, unverified as the cause: Demo Builder asks with
the project's `all` and `cs` headers (`catalogMenuSiteDeps.ts` `catalogQuery` →
`resolveCommerceRequest`, which adds `Store`), while the overlay asks with only the served
`config.json`'s `cs` headers (`pdp-product.js` `fetchStorefrontConfig`). Where the two reads
disagree, Demo Builder plans pages the overlay will never serve. The docs also note a B2B
website shows a category only once a shared catalog grants it (`docs/systems/category-pages.md`,
Caveats); on an instance where guests are not granted the categories, the overlay's read (empty
customer group) could come back without them.

## To decide which (needs the affected site; all read-only)

- GET `https://main--<site>--<org>.aem.live/authored-category-pages.json`: a sheet body rules
  out (1).
- GET the overlay at `/<category>.html?org=<org>&site=<site>`: 200 means the overlay now
  serves it (a timing problem); 404 means it still declines.
- Run the overlay's exact query with the served `config.json`'s `cs` headers, then again with
  `Store` added: a category list that differs settles (3) and the header theory.

## What a fix would be, once the cause is known

Whatever the cause, the step should not report a DA.live 404 for an overlay that declined:
that message is what led the report to the wrong cause. A cheap guard would be to ask the
overlay for one planned path before publishing any, and say "the product page overlay doesn't
serve category pages for this store" with the reason, instead of N preview failures.

Filed 2026-12-07.

**Update, same day.** Issue #3 was closed as a duplicate of GitHub issue #4, which carries
the full report. Its part 3 says the agent's `create_project` wrote the template's store
codes into `config.json` (EDS-120). The product page service asking the wrong store for the
package's categories is the likeliest cause here: check it first while fixing EDS-120. The
misleading message is fixed (`ba7ef8fe5`).

## Shipped so far

- 2026-12-07  Root cause is EDS-120. Issue #3's run was an agent create of Bodea (same 5 pages as issue #4). The product page service looks categories up with the served config.json's cs headers (accs-discovery-service category-page.js loadCategories, pdp-product.js fetchStorefrontConfig); Demo Builder plans the pages with the project's (catalogMenuSiteDeps.ts catalogQuery -> buildCommerceEndpoints). beta.153's config.json named base/default/default, so every planned Bodea path was absent. Pinned by creationConfigDefaults.test.ts and configJsonFatalFailure.test.ts.
- 2026-12-09  Released in v1.0.0-beta.154
