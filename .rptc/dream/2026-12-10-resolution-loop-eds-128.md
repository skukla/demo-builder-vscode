# Resolution of review loop-eds-128

Date: 2026-12-10
Reviewer: rptc:code-review-agent
Model: opus
Scope: src/features/eds/services/daLive/daLiveContentReferences.ts, tests/features/eds/services/daLive/daLiveContentCopy-extractReferencedPaths.test.ts

3 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| F1 | medium | Request: several paths authored on separate lines in the Fragments cell are not followed, because the row pattern only matches a cell whose content is bare text with no inner tags. | PROPOSE FIX | Fixed: the cell pattern reads everything inside the cell and strips inner tags, so paragraph-wrapped paths are followed; a test pins the <p> form, and a planted bug (no tag strip) is caught. |
| F2 | medium | Correctness: the multi-path test uses a comma-separated single text node that was invented, not read from the Bodea page. | PROPOSE FIX | Fixed: the comma-separated case is gone; the two-block test uses the two real Bodea rows, and the paragraph and styled-row tests say constructed in their names. |
| F3 | low | Correctness: the block is assumed to end at the next 'class=', so a classed element inside an earlier row cuts the scan short. | PROPOSE FIX | Fixed: the block now ends at its own closing div, found by counting nested divs (blockEnd); a test with a classed span in an earlier row pins it, and a planted bug (no end) is caught. |
