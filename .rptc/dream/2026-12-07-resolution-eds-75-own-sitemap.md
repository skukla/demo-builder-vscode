# Resolution of review eds-75-own-sitemap

Date: 2026-12-07
Reviewer: rptc:code-review-agent
Model: opus
Scope: src/features/eds/services/daLive/daLiveContentCopy.ts, src/features/eds/services/daLive/daLiveSpreadsheetCopy.ts, src/features/eds/services/daLive/daLiveOwnSitemap.ts, tests/features/eds/services/daLive/daLiveContentCopy-ownSitemap.test.ts, tests/sop/own-sentences.ledger.json

3 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| F1 | medium | Correctness: a /sitemap the source lists but does not serve as a sheet used to be skipped as missing-on-source and now becomes a real failure, so a reset throws 'Content copy failed'. | PROPOSE FIX | Fixed: takeSitemapSheet now sets /sitemap aside only when the source serves it as a sheet (isSpreadsheetPath); otherwise it stays with the main copy, which copies an authored page or skips a 404 as before. Tests added: unserved sitemap skipped with success, authored /sitemap page copied as a page. |
| F2 | low | Correctness: removing /sitemap from contentPaths before reference discovery lets a page link to /sitemap copy the template's sheet unchanged, so copiedFiles and sheetPaths list it twice before writeOwnSitemap overwrites it. | PROPOSE FIX | Fixed: when the sitemap sheet was set aside, reference discovery is given [...contentPaths, SITEMAP_PATH] as already seen, so a page linking to /sitemap never copies the source sheet. Test added: one sitemap write, sheetPaths listed once. |
| F4 | low | Request: the change deletes six comments in copyContent, a method the fix does not touch, apparently to keep the file at its 400-line limit. | DECLINE | Kept. The six comments restated the next line of code; removing them changes no behaviour, and the file must stay within its 400-line limit, which tests/sop/god-file-ratchet.test.ts enforces (it failed at 407 lines). The alternative, a further split of daLiveContentCopy.ts, is larger than this fix. |
