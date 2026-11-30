# Resolution of review pl-124-slice-2a-fifth

Date: 2026-11-30
Reviewer: rptc:code-review-agent
Model: opus
Scope: tests/sop/own-sentences.test.ts, tests/sop/own-sentences.ledger.json

4 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| F1 | low | Correctness: five new 'no longer a site' assertions (lines 205-207, 224-225, 238-240) prove only absence and would pass if the sentence were deleted or reworded; only the buildDatapackEngine test checks the sentence is still present and marked. | PROPOSE FIX | Added markedIn(file, text): every no-longer-a-site check now also asserts the source still holds the plain-marked sentence. |
| F2 | low | Correctness: removing the layerStep control left no in-tree or fixture assertion on the 'rethrowRaw returnedWords' kind and sink pair (a wording function returning a raw reason), though the tree still has 7 such sites. | PROPOSE FIX | Added a tree control: refusedRows.ts's two `return text;` are read as rethrowRaw returnedWords. |
| F3 | low | Fit: the new CONTROL repeats the daLiveApiClient assertion already at lines 263-268 and checks a different file and kind (passedOn), so it does not control the marked-sentence check at the same scope as CLAUDE.md 'Verifying' requires. | PROPOSE FIX | Removed the duplicate control; the markedIn check is the same-scope control for that test. |
| F4 | low | Fit: seven new lines (127, 136, 207, 224, 225, 240, 244) exceed the 100-character printWidth set in .prettierrc and the 100-character line rule; eslint does not catch it. | PROPOSE FIX | The long assertions are split into named consts; prettier ran on the file. The lines still over 100 are string literals prettier cannot wrap, as at HEAD. |
