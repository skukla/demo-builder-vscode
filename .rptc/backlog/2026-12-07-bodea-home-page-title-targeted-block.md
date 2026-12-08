---
id: EDS-125
kind: fix
area: eds
needs: []
value: med
status: backlog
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
