# Resolution of review di-9-category-url-path-review2

Date: 2026-12-09
Reviewer: rptc:code-review-agent
Model: opus
Scope: src/features/data-installer/services/demoBuilderEngine/recordFingerprints.ts, tests/features/data-installer/services/demoBuilderEngine/sharedUrlKeyCycle.test.ts

1 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| F1 | low | Correctness: no test ran rehashAfterRemoval over a record made before DI-9, so undoing the fix at recordFingerprints.ts:134 would have left the suite green (fixed in this round). | PROPOSE FIX | The pre-DI-9 test now runs rehashAfterRemoval and asserts the old hashes survive; it fails with the fix undone (control run). |
