---
id: EDS-125
kind: fix
area: eds
needs: []
value: med
status: shipped
---

# The Bodea storefront home page is titled "Targeted Block"

Filed 2026-12-07, seen in the beta.154 live run.

## Cause

Not Demo Builder code. The Bodea content source (DA.live site `skukla/bodea-source`, page `/index`)
has no Metadata block, and the site has no metadata sheet (`/metadata.json` answers nothing). AEM then
takes the title from the page's first text: the name row of its first `targeted-block`. Checked on
the published source page 2026-12-07: `<title>Targeted Block</title>`. Every Bodea storefront copies
that page, so every one gets that title. Demo Builder already knows the pattern
(`src/features/eds/services/daLive/daLivePageMetadata.ts`, which treats such a title as derived).

## Fix (in the Bodea source content, not this repo)

Add a Metadata block at the end of `/index` in DA.live `skukla/bodea-source` with a Title row
(proposed: `Bodea`; the owner picks the words), then preview and publish the source page:

```html
<div class="metadata">
  <div><div>Title</div><div>Bodea</div></div>
</div>
```

No repository release is needed: a storefront copies the source content when it is created or reset,
so new and reset Bodea storefronts get the title. An existing storefront keeps its copy until it is
reset, or until the same block is added to its own `/index`.

A DA.live write is a live write, so this waits for the owner.

## The tool to make the fix (2026-12-08)

`read_page`, `write_page` and `publish_page` take `demoPackage: "bodea"` to act on
`skukla/bodea-source` instead of the open project (`packageSourceSite.ts`). The fix is three calls:
`read_page` the source `/`, `write_page` it back with the block added and `publish: true,
confirm: true`, then check the title on the published source page.

## A second defect on the same page: the catalog link

Seen on a project copied from the source, 2026-12-07: in the `catalog-highlights` block, the
"Browse full catalog →" link points at `app://-/index.html?hostId=local#`, left behind by an editing
app. The published source page (checked 2026-12-08) links the same text to `/racks`, the block's
library example (`/.da/library/blocks/catalog-highlights`) links it to `/racks`, and `/racks` is a
published category page (200). The site has no all-products page in its sitemap. So the link should
be `/racks`. Fix it in the same `write_page` call: if the DA.live source carries the `app://` link,
replace that href with `/racks`; if it already says `/racks`, the bad link came from somewhere else
and needs a look before writing.

## Shipped so far

- 2026-12-08  2026-12-08: bodea-source home page given Title Bodea and published (live title reads Bodea); the owner's project page fixed 2026-12-07. The source's catalog link was already /racks; the bad link on the project copy is EDS-126. Tool merged to develop 46ee1258c.
- 2026-12-08  docs(backlog): Bodea title fixed at the source; file the stray catalog link (`3f4fb49c1`)
- 2026-12-07  docs(backlog): file the Bodea home page title and the create_project size items (`14fbc9960`)
- 2026-12-09  Released in v1.0.0-beta.154
