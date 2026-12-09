---
id: PL-123
kind: feature
area: platform
needs: []
value: high
status: shipped
---

# Every screen is designed for the width the chat panel leaves

## The observation (owner, 2026-11-30)

Watching SCs use beta.153, the chat panel is open most of the time. Our layouts never planned for
it. Example: open the chat from the project dashboard and the fifth large tile (Datapacks, new in
beta.153) drops to a row of its own. The owner expects this to be a much larger effort than it
looks, so it is filed rather than started.

## What the code says (calculated from CSS 2026-11-30, checked against pictures 2026-12-03)

The pictures and the three dashboard designs are in `.rptc/plans/chat-open-layouts/`. They come from
the real bundles in the test browser with made-up data, not from a VS Code window.

With the chat open the webview gets roughly 700 to 1000px.

- **Dashboard**: five Open tiles fixed at 196px with 16px gaps and 32px side padding
  (`dashboard.css:203`, `utilities.css:297-305`), in a wrapping row. One row needs at least 1108px
  (1116 when the page scrolls). 896–1000: 4 + 1. 684–895: 3 + 2. Below 684 the Share group wraps
  too. A running non-storefront project has six tiles (Restart) and needs 1320px, so it wraps even
  with the chat closed on a 1280 window. All of these widths are right (measured). Nothing is
  hidden: every tile and list is on screen at 700x800. It is ugly, not broken.
- **Wizard tabs (missed the first time)**: the Commerce tabs scroll sideways, with a thick grey
  scrollbar drawn under them (`vstep-list.css:36`). Below 910 Datapacks is cut or off screen, below 800 Catalog
  too, and below 708 Business Structure starts to be cut. The same strip on **Configure** cuts
  Storefront below 754.
- **Wizard (Build Your Project)**: the project summary is hidden at 1180px and below
  (`build-areas.css:41-45`). The owner does not need it there (answer below).
- **Prompt Library**: always three columns (`PromptGrid.tsx:110`); 147px for text at 700. Long names
  are cut there, with no hover text to read the rest.
- **Datapack windows**: the wide window keeps a fixed 320px rail (`data-installer.css:360`); at 700
  long product names take two lines and nothing is lost. The run window no longer has columns while
  it runs: a spinner and one line, the same at every width. The columns remain only in a failed
  run's list, and fixing them when the window opens was the owner's choice (walk F135), not a fault.
- **Integrations**: the 392px detail drawer (`drawer.css:50`) covers over half the view below ~780
  (56% at 700). Not a fault: the page behind is dimmed and cannot be used at any width.
- Projects list, Datapacks screen: three columns from 848, two below (clean, measured). Site Access:
  clean. Configure is not clean: see the tabs above. The sidebar is its own panel, so the chat does
  not change its width.

Underneath: no width convention (fixed widths, fixed column counts and auto-fill grids all in use),
no shared breakpoints (each written into its own file; the one list, a comment in
`wizard-timeline.css`, is stale), and the visual baseline captures 420, 900 and 1280 only, none of
them the chat-open case.

## What to do

1. Done 2026-12-03: pictures at 700, 900, 1000 and 1280 (the page lists what has no picture).
2. Done 2026-12-03: three dashboard designs. The owner's answers the same day, word for word:
   - Dashboard: "One row always, but I don't want a ton of text wrapping on the tiles because then it
     makes the tiles super tall."
   - Into beta.154: the dashboard design, tabs on a second line, Prompt Library cards, and the failed
     install reason (DI-33).
   - The project summary that is hidden at 1180 and below: "Not needed". Do not propose it again.

   Built the same day, all four: the tabs on a second line, the dashboard's one row (the owner saw
   pictures of it and said "Yes, build it in"), two Prompt Library cards across below 848, and DI-33.
   The live checks are section 13 of `.rptc/plans/beta-154-release-tests/overview.md`. What is above
   describes the screens before that.
3. One convention: chat-open widths are the design target; shared breakpoints; one card-grid
   pattern; windows and drawers that follow a resize. Enforced by a test, and the baseline captures
   700 and 1000.
4. Then each screen, smallest first.

## Shipped so far

- 2026-11-30  docs(rptc): PL-123 chat-open layouts, the beta.154 walk since beta.153, the plain-words completion plan (`944e08362`)
- 2026-12-09  Shipped in v1.0.0-beta.154. Its live look (section 13) moved to the beta.155 plan by the owner's decision of 2026-12-08.
