---
id: EDS-126
kind: fix
area: eds
needs: []
value: med
status: backlog
---

# A Bodea project's "Browse full catalog" link points at an app address

Filed 2026-12-08, found during the EDS-125 live check.

**What was seen.** On the owner's Bodea project storefront (DA.live site
`skukla/my-commerce-demo`), the home page's `catalog-highlights` block links
"Browse full catalog →" to `app://-/index.html?hostId=local#`. Visitors get a
link that goes nowhere. Read with `read_page` on 2026-12-07.

**What it is not.** The package's content source, `skukla/bodea-source`, has
`/racks` for that link (read with `read_page` + `demoPackage: "bodea"` on
2026-12-08). So the source is fine; the bad address entered the project's copy
somewhere after or during the copy.

**Leads, unchecked.** No code under `src/` contains `app://` or `hostId`
(grep, 2026-12-08). The address looks like a page served inside a desktop app
(a webview or Electron window), so a likely path is a link clicked or pasted
from inside an app while the page was edited, or a copy step that resolved a
relative link against the wrong base. Find out which before changing anything:
copy the source to a scratch site the way creation does and diff the link.

**Fix for the owner's project, if wanted.** Set that href back to `/racks` with
`write_page` (the EDS-125 title fix on this page left the link as it was).
