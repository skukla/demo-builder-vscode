# Loop report, 2026-12-10, second hour (10:48 to about 11:45)

Branch `loop/2026-12-10-backlog-b`, made from develop and pushed for backup. Nothing went to
develop. No cloud writes, sign-ins or windows. The only outside reads were public: the Bodea
source site's published home page, and two GitHub repositories' code.

## The takeaway

One copy fix shipped, one item reached your decision, and two items turned out to be nearly or
fully done already. The 207 dependency alerts are down to one, and this branch closes that one.
Nothing the extension ships has a known vulnerability.

## Shipped (on the branch, waiting for a merge)

**EDS-128: a storefront copy follows the fragments a targeted block names.** Kind: all of it
could be done here. A targeted block names the page it shows in a plain table cell, not a
link, so the copy never saw it. If the site listing failed and the copy fell back to the
published index, Bodea's hero pages were left out with no warning. The copy now reads the
block's "Fragment" or "Fragments" row. Both labels are in real use: Adobe's template example
says "Fragment" and the Bodea source home page says "Fragments" (read from the published
page). It reads one path, or one per line, inside that block only. The Opus review found
three real gaps, and all three were fixed: paths on separate lines, a test shape I had made
up and labelled as real, and a styled element ending the block early. Planted bugs in each
part are caught by the tests, the full checks passed, and the done scans are clean.

**PL-107: closed.** Every periodic check now records its own last run, and all are within
their 30-day budget. The two the item still listed (the storefront contract check and the
overnight mutation re-measure) both ran on 5 December. The item was never closed.

**PL-96: dependency alerts.** GitHub now shows 1 open alert where the item counted 207, and
`npm audit` finds none in what the extension ships. The one alert was an old `glob` copy used
by the import-loop scan's resolver. The in-range fix removed it, because a newer version of
that resolver no longer needs glob at all. Two small development-only packages moved within
range too. Reviewed (no findings), and checked with your yes for the extra checks run.

## Handed off

**EDS-74: deleting a storefront leaves its publish key registered.** The extension can't
remove the registration, because the shared action has no way to delete a key. It takes
"store" and "is one stored" only (accs-discovery-service, read today). The fix spans two repos:
a delete route on the action, a deploy of it (a cloud step), then the call from Delete
Project. Recorded on the item and on the reversal ledger.

## Filed

- **Lead on EDS-128:** Bodea's own targeted block reads the setting "fragment", but its page
  labels the row "Fragments". If so, the Bodea home page's targeted blocks never load their
  hero and show the row instead. Only a rendered page can settle it.
- **PL-96 remainder:** 5 moderate alerts in the VSIX packaging tool (`@vscode/vsce`), all
  development-only. The fix is its next major version, which can change how releases are
  packaged.

## Corrected

- My first log line on PL-96 said glob was "raised to 14.0.6". The review showed the old copy
  was removed, not raised. Reworded before the commit.

## Your decisions

1. **Merge `loop/2026-12-10-backlog-b` into develop?** Recommended: yes.
2. **EDS-74:** add a delete route to the publish-key action, so Delete Project can undo the
   registration? Recommended: yes. I would build both sides; the action's deploy is yours.
3. **The packaging tool's major version (PL-96's last 5 alerts):** move to `@vscode/vsce` 4 in
   its own change, tried with a dry `npm run package` before a release? Recommended: yes, after
   beta.155.
4. **The Bodea hero lead:** look at the Bodea home page in a browser when you're at the Mac.
