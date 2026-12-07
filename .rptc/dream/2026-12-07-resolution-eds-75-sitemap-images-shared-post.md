# Resolution of review eds-75-sitemap-images-shared-post

Date: 2026-12-07
Reviewer: rptc:code-review-agent
Model: opus
Scope: src/features/eds/services/daLive/daLiveSourcePost.ts, src/features/eds/services/daLive/daLiveFileCopy.ts, src/features/eds/services/daLive/daLiveSpreadsheetCopy.ts, scripts/mutation-equivalents.ledger.json, src/features/eds/services/daLive/daLiveAccountChrome.ts

3 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| F1 | low | Fit: the stub-page write in daLiveAccountChrome.ts is a third copy of the POST block that the new postSourceBlob replaced in the other two files, and it is in reach but not switched over. | PROPOSE FIX | Verified the same job (FormData 'data' blob, Bearer header, rateLimit 'return'); the account stub write now calls postSourceBlob, and its two ledger entries were re-anchored with the ledger tool (198 -> 186, 203 -> 191). |
| F2 | low | Fit: the module header says this is 'the POST every copy uses', but the stub-page copy in daLiveAccountChrome.ts does not use it. | PROPOSE FIX | With F1 done the header is true; it now names all three callers. |
| F3 | low | Fit: the ledger entry whose reason describes 'the return after the retry for-loop' points at the reachable return false inside the catch (daLiveFileCopy.ts:284), not the unreachable one after the loop (line 287), and the move from 297 to 284 kept that wrong target. | DECLINE | There before the change. This entry is fixed anyway: its reason describes the unreachable return after the retry loop, daLiveFileCopy.ts:287, and the ledger tool moved it there (284 -> 287). The general gap (an anchor that repeats in its module passes on the wrong copy) is filed as PL-135. |
