# Resolution of review pl125-step2-review-3

Date: 2026-12-01
Reviewer: rptc:code-review-agent
Model: opus
Scope: scripts/lib/handCounts.js, scripts/lib/handCounts.d.ts, tests/scripts/handCounts.test.ts, tests/sop/claude-md-handbook-agreement.test.ts

7 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| C1 | medium | Correctness: a match thrown out because an earlier number grabbed the real count as a modifier makes matchAll restart after the noun, so the real count is never found. | PROPOSE FIX | nounHits loops with exec and, on a refused match, restarts just after its number (lastIndex), so the swallowed count is still tried; planted 'Between 3 and 37 skills' and 'Of 5 or 4 stacks'. |
| C2 | medium | Correctness: the dated-opener check skips a leading bullet marker, so a first bullet starting 'On/Measured <date>' hides every bullet below it, breaking the documented rule that each list item is judged on its own. | PROPOSE FIX | A paragraph counts as dated by its opener only when its first line is not a list item (LIST_ITEM); planted with '- On <date>' and '- Measured <date>:' first bullets, the dated-opener-above-a-list case still passing. |
| C3 | low | Correctness: the ledger-ceiling pattern takes the first number after the key; when that number is 0 or 1 the match is dropped and a later count is never tried. | PROPOSE FIX | ledgerHits reads the 40 characters after each key up to the clause end and takes the first cardinal that is a count; planted 'went from 1 to 7'. |
| C4 | low | Correctness: the past-tense markers 'used to' and 'until' also appear in present-tense sentences, so live counts in those sentences are treated as history and missed. | PROPOSE FIX | 'until' and 'used to' dropped from the past markers, with the reason in a comment; planted both sentences as live. |
| C5 | low | Correctness: grepCount runs git grep without --untracked, so the seam count disagrees with the agreement test that shares AI_BUNDLE_SEAMS and counts untracked files on purpose. | PROPOSE FIX | grepCount passes --untracked, matching the agreement test (PL-67). |
| C6 | low | Correctness: isTestCall unwraps only one call and one property access, so titles written as it.skip.each(...)(...) or as a tagged-template describe.each are never scanned. | PROPOSE FIX | isTestCall unwraps call, property-access and tagged-template layers in a loop; planted it.skip.each(...)(...) and describe.each`a`(...). |
| F1 | low | Fit: the file is 528 lines, over the 500-line file limit and longer than any sibling in scripts/lib. | PROPOSE FIX | The countable-things table, its sources, countables(), ledgerKeys() and AI_BUNDLE_SEAMS moved unchanged to scripts/lib/handCountsTable.js (195 lines), re-exported by handCounts.js (352 lines); the word lists are now one string each. |
