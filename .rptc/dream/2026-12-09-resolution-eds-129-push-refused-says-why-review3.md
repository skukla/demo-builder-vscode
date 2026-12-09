# Resolution of review eds-129-push-refused-says-why-review3

Date: 2026-12-09
Reviewer: rptc:code-review-agent
Model: opus
Scope: src/features/eds/services/github/githubRepoOperations.ts, src/features/updates/services/githubWriteAccess.ts, tests/features/updates/services/githubWriteAccess.test.ts, tests/features/updates/services/templateSyncService-writeAccess.test.ts, tests/features/eds/services/github/githubRepoOperations.test.ts, tests/features/eds/services/github/githubRepoOperations-apiPaths.test.ts, tests/features/eds/services/github/githubRepoOperations-orgRefusals.test.ts, tests/sop/own-sentences.test.ts

2 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| F1 | low | Fit: the denial code 'org-sign-on' is set for every organization refusal explainOrgRefusal recognises (OAuth app restrictions and no-create-rights too), while the RepositoryAccess doc comment says it means single sign-on refused the sign-in. | PROPOSE FIX | Renamed the code to 'org-refusal' and widened the RepositoryAccess doc, writeAccessRefusal's doc and the updates README to name an organization's own rule (single sign-on, or its approval of the app) rather than single sign-on alone; tests updated. |
| F2 | low | Fit: explainOrgRefusal(error, owner) is evaluated twice in one return, making the same decision twice where one local would serve both denial and error. | PROPOSE FIX | Computed explainOrgRefusal once into a local that sets both denial and error; the own-sentences enforcer still passes at its pin. |
