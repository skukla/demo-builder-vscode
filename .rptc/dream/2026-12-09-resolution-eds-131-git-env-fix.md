# Resolution of review eds-131-git-env-fix

Date: 2026-12-09
Reviewer: rptc:code-review-agent
Model: opus
Scope: tests/helpers/realGit.ts, tests/features/eds/services/storefront/storefrontPushHook.test.ts, tests/features/eds/services/storefront/storefrontSyncService-localCopy.test.ts

2 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| F1 | low | Correctness: childProcessWithGitEnv always replaces a caller-supplied env with no warning, so if production later passes an env to execFile these suites would test without it. | PROPOSE FIX | Fixed: a caller's env is kept, minus its GIT_* keys, with gitEnv winning on overlap. |
| F2 | low | Fit: the new CONTROL test sits between the beforeEach and afterEach hooks, outside every describe, unlike the push-hook suite where it comes after the hooks. | PROPOSE FIX | Fixed: the CONTROL test now comes after afterEach, as in the push-hook suite. |
