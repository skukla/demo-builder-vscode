# Screens with the chat open (PL-123, steps 1 and 2)

2026-12-03. The pictures and designs the owner chose from. Their answers are in the PL-123 item: one
row always with short tiles, the tabs, the Prompt Library cards and DI-33 go into beta.154, and the
project summary is "Not needed".

- `chat-open-layouts.html`: the page. Pictures of every screen reached at 700, 900, 1000 and 1280
  pixels, the three dashboard designs, and the proposal for beta.154. It needs no network.
- `dashboard-option-a-one-row.png`, `dashboard-option-b-two-full-rows.png`,
  `dashboard-option-c-tiles-down-the-side.png`: each design at four widths, five and six tiles.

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

## If option A is built

The design's rules, as measured: tiles in a grid that fills the row, at most 196 wide; icon above the
words below 1108 (five tiles) or 1320 (six); 12 pixels between tiles, 8 for six tiles below 820; the
second line of a tile cut after two lines. Six tiles fit down to about 680; below that, three and three.
Use the width of the dashboard's own area, not the window's.
Between 1108 and 1319, starting a local demo adds the sixth tile and so changes every tile's shape. To
avoid that, give every local demo the six-tile look, running or not.
