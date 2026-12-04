# Screens with the chat open (PL-123, steps 1 and 2)

2026-12-03. The pictures and designs the owner chose from. Their answers are in the PL-123 item: one
row always with short tiles, the tabs, the Prompt Library cards and DI-33 go into beta.154, and the
project summary is "Not needed".

- `chat-open-layouts.html`: the page. Pictures of every screen reached at 700, 900, 1000 and 1280
  pixels, the three dashboard designs, and the proposal for beta.154. It needs no network.
- `dashboard-option-a-one-row.png`, `dashboard-option-b-two-full-rows.png`,
  `dashboard-option-c-tiles-down-the-side.png`: each design at four widths, five and six tiles.
- `dashboard-built-five-tiles.png`, `dashboard-built-six-tiles.png`,
  `dashboard-built-hover-and-stopped.png`: the dashboard as built. The owner said "Yes, build it in" to
  these (2026-12-03).

## What the pictures show

| Screen | Verdict |
|---|---|
| Dashboard | Ugly. The tiles wrap below 1108 (five) and 1320 (six). Nothing is hidden |
| Create Demo Project and Configure tabs | Hide something. Datapacks is cut below 910, Catalog below 800, Configure's Storefront below 754 |
| Build Your Project summary | Hides something. Gone at 1180 and below |
| Prompt Library | Cuts long names at 700, with no hover text |
| Integrations | Ugly at 900: short names take two lines |
| Everything else pictured | Fine |

One bug that has nothing to do with the width is filed as DI-33 (a failed install's reason, about one
word per line).

## Recommendation

Dashboard option A, one row always: the tiles get narrower, and the icon moves above the words when a
tile is narrower than today. Nothing moves to another row when the chat opens.

- **Proposed for beta.154**: option A, tabs that continue on a second line, two prompt cards across
  below 848, and DI-33.
- **Later**: one width rule for all screens with a test, and 700 and 1000 in the visual baseline.

## How the pictures were made

The real bundles in the visual-baseline harness, in Chromium on a Mac, 800 pixels high, dark, with
scrollbars on. The data is made up and was typechecked against the real interfaces. The designs are
style rules laid over the real dashboard: same components, same number of tiles and actions.

Not seen in a VS Code window or on Windows. No picture of: the Update, Reset, Delete and Clear windows,
Add a Demo Package, Save as Package, editing a prompt, the later part of creating a project, and the
sign-in and empty screens. The harness can show them, but each needs its own made-up data.

## The dashboard as built

Option A, changed to the owner's words ("I don't want a ton of text wrapping on the tiles").

- One row from 680 pixels up. The icon is above the title below 1116 (storefront projects) and below
  1328 (local demos). From there on the tiles are as in beta.153.
- A title never wraps and is never cut: each column is at least as wide as its own title, and the rest
  of the row is shared.
- Below 900 no tile shows its second line, and the hover text says it. Tiles are 66 pixels high there
  and 82 from 900.
- A datapack's name that is too long is cut on the tile, as before, and whole on hover.
- A local demo's row keeps the place for Restart, running or not, so starting it changes no tile.
- Below 680 the six titles no longer fit on one row (Manage Commerce alone takes 138 pixels), so the
  tiles wrap as they did before.

The rules are in `src/features/dashboard/ui/styles/dashboard.css`, kept by
`tests/features/dashboard/ui/components/openRowLayout.test.ts`.
