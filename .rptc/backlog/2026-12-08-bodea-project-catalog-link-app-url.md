---
id: EDS-126
kind: fix
area: eds
needs: []
value: med
status: shipped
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

**Investigated 2026-12-08 (read-only): Demo Builder's copy cannot produce this
address.** Checked against the code on `develop` and the public CDN:

- Creation copies each page from the source's PUBLISHED `.plain.html`, not its
  DA.live source (`attemptCopy` and `processHtmlContent` in
  `src/features/eds/services/daLive/daLiveFileCopy.ts`). The published
  `https://main--bodea-source--skukla.aem.live/index.plain.html` has
  `<a href="/racks">Browse full catalog →</a>` in `catalog-highlights` (fetched
  2026-12-08).
- On the way, the copy changes only three things (`transformHtmlForDaLive` in
  `daLiveContentHelpers.ts`): `media_` image URLs become absolute source-CDN
  URLs, empty `<div></div>` gets a `&nbsp;` paragraph, and the page is wrapped in
  the DA.live body shell. Page metadata is appended as a block. No other `href`
  is touched. Content patches could replace text, but the Bodea package lists
  none (`demo-packages.json`).
- `write_page` stores the HTML an agent hands it as is
  (`createSource(..., content, { overwrite: true })` in
  `src/features/ai/server/contentAuthoringTools.ts`), so it writes whatever
  address it is given and invents none.
- Nothing in the extension host has a browser page to resolve a link against,
  and no code contains `app://` or `hostId`.

**What the address itself says.** `app://-/index.html?hostId=local#` is what a
link written as `#` becomes when a browser reads its RESOLVED address (the DOM
`a.href` property, not the attribute) inside a page served from
`app://-/index.html?hostId=local`: the `#` resolves against that page's own URL.
So at some point the link was `#` (or a rich-text copy whose link was `#`), and
it was then copied or saved by something running inside a desktop app window.
Likely candidates, none checked: rich text copied out of a desktop app (a chat
app's rendered link) and pasted into the DA.live editor, or an agent that read
the page through an in-app browser and wrote back resolved links.

**How it was settled (2026-12-08).** Read the page's DA.live version history for
`skukla/my-commerce-demo/index.html` (who saved which version, when) and find
the first version with the `app://` href. That needed a DA.live session and a
tool to read version history, which was added the same day (`a691c758f`); the
trace showed Demo Builder's copy cannot make that link.

**Fix for the owner's project, if wanted.** Set that href back to `/racks` with
`write_page` (the EDS-125 title fix on this page left the link as it was).

**Settled 2026-12-08: the address came from Bodea's shared source, not from Demo
Builder.** Done, with the owner's yes: the home page link is `/racks` again, written
and published; the live `index.plain.html` reads `href="/racks"` and no `app://`.

How it was traced (session records on this Mac, and the new tool below):

- A work session on 2026-12-03 read Bodea's source site and found dead desktop-app
  links in several of its pages: the home page's "Browse full catalog"
  (`app://-/index.html?hostId=local#`), the hero fragments' "Access Your Portal" and
  "Watch Demo" (the same address), and the enterprise hero's
  `vscode-file://vscode-app/get-started` and `.../learn-more`. It repaired all of them
  in the source the same day, as part of EDS-94; the source's version list shows that
  save on 2026-12-03 at 18:51 UTC.
- The owner's project was copied from the source before that repair. On 2026-12-04, just
  after a reset, an agent read the project's published home page and the address was
  already there.
- Where the links first entered the source is not known: the source's oldest saves are
  from August, and no session record that old survives. Both forms are what a link
  becomes when HTML is copied out of a desktop app (an `app://` page, or VS Code's own
  `vscode-file://` webviews), so the pages were most likely authored or pasted through
  one. Every save in both sites carries the owner's own DA.live sign-in, so the history
  cannot say whether a save came from Demo Builder, an agent or the editor.

**Still open on the owner's project.** The site still serves the two old hero fragments,
`/fragments/hero-5` and `/fragments/enterprise-platform-hero`, with the dead buttons;
the home page's `targeted-block` loads them. They are published but no longer in the
project's DA.live content, so no copy replaces them. The fix is to copy the two repaired
fragments from the source into the project and publish them.

**Lead, unchecked: the copy may never bring those fragments.** The `targeted-block` names
its fragment in plain text under a "Fragments" row. The copy's reference finder
(`extractInternalReferences` in `daLiveContentReferences.ts`) follows links and `fragment`
blocks only, so it would not follow these. Check by creating a Bodea project and reading
whether `/fragments/hero-5` exists in its DA.live content.

**New tool: `read_page_history`** (branch `feature/page-history`). Reads a page's saved
versions from DA.live, for the project's storefront or a demo package's source.

## Shipped so far

- 2026-12-08  Owner's yes: the two stale fragments (hero-5, enterprise-platform-hero) on the owner's Bodea project were replaced with the repaired source pages and published; the live pages carry no app:// or vscode-file links. Open: whether new Bodea projects get /fragments at all.
- 2026-12-08  New Bodea projects do get /fragments: the copy lists the whole source site through DA.live's list API. Only the index fallback would drop them; filed as EDS-128.
- 2026-12-08  docs(backlog): EDS-126 and AB-96 done, file EDS-128 (`e16669a6f`)
- 2026-12-08  feat(ai): read a page's saved versions in DA.live (`a691c758f`)
- 2026-12-08  docs(backlog): EDS-126 traced; Demo Builder's copy cannot make that link (`e463f4d39`)
- 2026-12-09  Released in v1.0.0-beta.154
