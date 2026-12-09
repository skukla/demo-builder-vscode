# Resolution of review pl125-step2-review-4

Date: 2026-12-01
Reviewer: rptc:code-review-agent
Model: opus
Scope: scripts/lib/handCounts.js, scripts/lib/handCountsTable.js

2 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| F1 | low | Correctness: the C3 fix cuts the text after a ledger key to 40 characters before matching, so a number that crosses that limit is read in part (wrong value) or dropped (if what is left is 1), where the previous pattern read the whole number. | PROPOSE FIX | ledgerHits now runs CARDINAL over the whole text from the key and keeps the first count whose start is inside the 40-character clause, so the number is read whole; planted 412 and 1234 starting at character 39, and a number starting past the window that is not read. |
| F2 | low | Correctness: ledgerHits does not remove duplicates across keys (and sentenceHits does not across shapes), so one number is reported once per backticked key before it; this was there before the change. | PROPOSE FIX | sentenceHits drops hits at an offset already reported, so one number is one hit; planted two keys before one 68. |
