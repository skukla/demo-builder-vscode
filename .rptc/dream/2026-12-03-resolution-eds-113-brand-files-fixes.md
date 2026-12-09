# Resolution of review eds-113-brand-files-fixes

Date: 2026-12-03
Reviewer: rptc:code-review-agent
Model: opus
Scope: src/features/eds/services/blockLibraryReplace.ts, src/features/eds/services/brandAssetPublisher.ts, src/features/updates/services/updateCore.ts, tests/features/eds/services/brandFileUpdate.test.ts, tests/sop/own-sentences.test.ts

1 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| F1 | low | Correctness: hadLinks reads at most 30 head.html commits and treats a full page with no match as proof the brand's links never came, so an update can put back links the SC took out. | PROPOSE FIX | Done: a history longer than was looked through counts as links that came, so they stay out and head.html is named, with a test. |
