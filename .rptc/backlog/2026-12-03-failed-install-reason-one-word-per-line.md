---
id: DI-33
kind: fix
area: data-installer
needs: []
value: med
status: shipped
---

# A failed install's reason is squeezed to about one word per line

Filed 2026-12-03, found while taking the PL-123 pictures. Not caused by the chat panel: it looks the
same at 700 and at 1280 pixels wide.

## What the SC sees

When a datapack install stops with an error, the window lists the data types. Under the one that
failed is the reason, in red. The reason is as narrow as the type's name, so under "Products" it is
51 pixels wide and breaks inside words ("Commer / ce / stopped / answerin / g while"). A longer
sentence pushes the rest of the list out of sight.

Picture: `.rptc/plans/chat-open-layouts/chat-open-layouts.html`, under "A bug the pictures showed".

## Cause (measured in the test browser, real bundle, made-up job record)

- The nested rows' reason has `contain: inline-size` (`src/core/ui/styles/work-row.css`, the
  `.work-row--dense` rules), so it adds nothing to its column's width. That was right while the
  reason was one line, cut short.
- Since F184 a reason shows whole once the run has ended (`.work-row-problem--whole`), so it wraps
  inside its box. Its box, `.work-row-text`, is only as wide as the type's name, because nothing
  tells it to fill the row. The row itself is 250 pixels wide.

## Fix

Let `.work-row-text` fill a nested row (`flex: 1`, with `min-width: 0`). Check the other windows that
draw nested rows with `StepRows`, and compare with the visual baseline. Not yet seen in a real
VS Code window.

## Built 2026-12-03

As proposed. The reason is now as wide as its column, and the whole list fits the window: 593 pixels
high where it was 672 with a scrollbar (test browser, 900 to 1280 wide). No other pictured window
moved. The live check is test 13.2 in `.rptc/plans/beta-154-release-tests/overview.md`.

## Shipped so far

- 2026-12-09  Released in v1.0.0-beta.154
