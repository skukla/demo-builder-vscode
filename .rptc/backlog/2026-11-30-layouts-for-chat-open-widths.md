---
id: PL-123
kind: feature
area: platform
needs: []
value: high
status: backlog
---

# Every screen is designed for the width the chat panel leaves

## The observation (owner, 2026-11-30)

Watching SCs use beta.153, the chat panel is open most of the time. Our layouts never planned for
it. Example: open the chat from the project dashboard and the fifth large tile (Datapacks, new in
beta.153) drops to a row of its own. The owner expects this to be a much larger effort than it
looks, so it is filed rather than started.

## What the code says (read 2026-11-30, calculated from CSS, not yet seen rendered)

With the chat open the webview gets roughly 700 to 1000px.

- **Dashboard**: five Open tiles fixed at 196px with 16px gaps and 32px side padding
  (`dashboard.css:203`, `utilities.css:297-305`), in a wrapping row. One row needs at least 1108px
  (1116 when the page scrolls). 896–1000: 4 + 1. 684–895: 3 + 2. Below 684 the Share group wraps
  too. A running non-storefront project has six tiles (Restart) and needs 1320px, so it wraps even
  with the chat closed on a 1280 window.
- **Prompt Library**: always three columns (`PromptGrid.tsx:110`); about 130px for text at 650.
- **Datapack windows**: the wide window keeps a fixed 320px rail (`data-installer.css:360`); the
  run window's two-column layout reads the width once when it opens (`useRunColumns.ts:13`).
- **Integrations**: the 392px detail drawer (`drawer.css:50`) covers over half the view below ~780.
- **Wizard (Build Your Project)**: the project summary is hidden below 1180px
  (`build-areas.css:41-45`), so with the chat open the SC likely never sees it.
- Projects list, Datapacks screen: three columns from 848, two below (clean). Configure, Site
  Access, sidebar: no wrap points (clean).

Underneath: no width convention (fixed widths, fixed column counts and auto-fill grids all in use),
no shared breakpoints (each written into its own file; the one list, a comment in
`wizard-timeline.css`, is stale), and the visual baseline captures 420, 900 and 1280 only, none of
them the chat-open case.

## What to do

1. Render every screen at 700, 900 and 1000px (the visual-baseline harness takes `widths`) and show
   the owner screenshots, confirming the arithmetic above.
2. Two or three dashboard mockups (tiles that shrink to fit five across, a compact tile below a
   width) for the owner to choose from before building.
3. One convention: chat-open widths are the design target; shared breakpoints; one card-grid
   pattern; windows and drawers that follow a resize. Enforced by a test, and the baseline captures
   700 and 1000.
4. Then each screen, smallest first.

## Shipped so far

- 2026-11-30  docs(rptc): PL-123 chat-open layouts, the beta.154 walk since beta.153, the plain-words completion plan (`cfaa7c784`)
