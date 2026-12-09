# Resolution of review eds-122-head-snippet-nonce-fixes

Date: 2026-12-07
Reviewer: rptc:code-review-agent
Model: opus
Scope: tests/features/eds/services/brandAssetPublisher-contention.test.ts, tests/features/updates/services/blockLibraryUpdate-handDeletions.test.ts

2 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| F1 | low | Correctness: the new test is titled 'in the same commit' but never checks that the theme file shares head.html's commit or that only one commit was made, so splitting them into two commits would still pass. | PROPOSE FIX | The test now asserts the first commit holds exactly the theme and head.html entries. A one-commit count was tried and is wrong: the library's new-blocks commit always follows (installBlockCollections), so it is not asserted. Done. |
| F2 | low | Fit: the new test types out the brand-assets marker strings instead of importing the exported BRAND_ASSETS_MARKER_START/END constants that the sibling contention test uses. | PROPOSE FIX | Imports BRAND_ASSETS_MARKER_START/END. Done. |
