# Resolution of review eds-114-overlay-message

Date: 2026-12-07
Reviewer: rptc:code-review-agent
Model: opus
Scope: src/features/eds/services/catalogMenu/catalogMenuSummary.ts, src/features/eds/services/catalogMenu/categoryPagePublish.ts, tests/features/eds/services/catalogMenu/catalogMenuService.test.ts, tests/features/eds/services/catalogMenu/catalogMenuService.testUtils.ts, tests/features/eds/services/catalogMenu/catalogMenuSummary.test.ts

4 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| F1 | low | Correctness: the declined sentence always claims the product page service would not serve category pages 'for this store', even when only some overlay pages were declined and the rest published. | PROPOSE FIX | Fixed: 'for this store' only when no category page was published; otherwise 'wouldn't serve N category pages (paths)'. Tested. |
| F2 | low | Correctness: the new summary test covers only two declined pages, so the singular 'wasn't' form and a run with both declined and other failures (which repeats the retry advice) are untested. | PROPOSE FIX | Fixed: added a singular case and a mixed run (one declined, one other failure, one published) to catalogMenuSummary.test.ts. |
| F3 | low | Fit: the new SC-facing sentence calls the overlay the 'product page service' while sentences in the same summary call it the 'product page overlay'. | DECLINE | The request names this wording: 'say plainly that the product page service would not serve category pages'. Renaming the existing 'product page overlay' sentences is outside this fix; flagged to the owner in the report. |
| F4 | low | Fit: RETRY_BUILD_SENTENCE copies RETRY_BUILD's words, so one retry instruction now has two sources that can drift apart. | PROPOSE FIX | Fixed: removed RETRY_BUILD_SENTENCE; the declined sentence now ends '; republish the storefront to try again' using RETRY_BUILD, like failedSentence. |
