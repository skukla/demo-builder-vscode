# Resolution of review pl-124-slice-5-mesh-review2

Date: 2026-12-02
Reviewer: rptc:code-review-agent
Model: opus
Scope: src/features/mesh/services/meshDeploymentVerifier.ts, src/features/mesh/utils/errorFormatter.ts, tests/features/mesh/services/meshDeploymentVerifier-errors.test.ts, tests/features/mesh/utils/errorFormatter.test.ts

2 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| F1 | low | Correctness: MAY_HOLD_A_KEY cuts some addresses wrongly, so an address with an @ in its query and no path names the wrong host, and a login with an unencoded @ keeps part of its password in the sentence that is shown and saved. | PROPOSE FIX | Fixed with the pattern the finding gives; tests cover a login with two @ and an @ in the query. |
| F2 | low | Fit: the fix makes the known-cause branch of extractMeshErrorSummary unreachable in production but leaves the branch, its doc comment and its tests in place. | PROPOSE FIX | Fixed: the branch is deleted, the comment corrected, and its tests now test knownMeshFailure. |
