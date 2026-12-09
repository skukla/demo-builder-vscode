# Resolution of review eds-129-push-refused-says-why

Date: 2026-12-09
Reviewer: rptc:code-review-agent
Model: opus
Scope: src/features/eds/services/github/githubRepoOperations.ts, src/features/updates/canary/canaryUpdateCli.ts, src/features/updates/services/pendingClashFinish.ts, src/features/updates/services/templateCheckout.ts, src/features/updates/services/templateSyncTypes.ts, src/features/updates/services/githubWriteAccess.ts, tests/features/eds/services/github/githubRepoOperations-apiPaths.test.ts, tests/features/eds/services/github/githubRepoOperations.test.ts, tests/features/updates/services/pendingClashFinish.test.ts, tests/features/updates/services/templateSyncService-ownPieces.test.ts, tests/features/updates/services/templateSyncService-patchesRelease.test.ts, tests/features/updates/services/templateSyncService-tailspinReplay.test.ts, tests/features/updates/services/templateSyncService.testUtils.ts, tests/helpers/githubAccessFake.ts, tests/features/updates/services/githubWriteAccess.test.ts, tests/features/updates/services/templateSyncService-writeAccess.test.ts

2 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| F1 | medium | Correctness: a push blocked by an organization's single sign-on (or another 403 that is not a permission refusal) is now reported as 'cannot write ... give that account write access on github.com', which is the wrong fix, and the pre-check throws away the correct SSO explanation that checkRepositoryAccess already produced. | PROPOSE FIX | Fixed: checkRepositoryAccess now returns reason 'org-sign-on' when explainOrgRefusal matches, and the pre-check stops with that explanation; readPushRefusal only matches git's named 'Permission to ... denied to ...' line, so a bare 403 keeps the general push sentence. Tests: githubWriteAccess.test.ts, templateSyncService-writeAccess.test.ts, githubRepoOperations-orgRefusals.test.ts. |
| F2 | low | Correctness: a 404 (repository deleted or invisible) is worded as 'cannot write to owner/repo ... give X write access', advice that cannot work for a repository that is gone, where the old path said 'Could not clone owner/repo from GitHub.' | PROPOSE FIX | Fixed differently from the suggestion: 'not-found' no longer stops the update at all, so the clone keeps its own 'Could not clone' sentence. This also removes the risk the reviewer raised of a just-created repository answering 404. Likewise a response with no permissions block (reason 'unknown', e.g. a non-user token) lets the push decide. |
