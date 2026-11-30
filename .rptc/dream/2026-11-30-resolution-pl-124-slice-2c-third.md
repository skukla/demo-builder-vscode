# Resolution of review pl-124-slice-2c-third

Date: 2026-11-30
Reviewer: rptc:code-review-agent
Model: opus
Scope: scripts/mutation-equivalents.ledger.json, src/features/app-builder/services/subscriptionList.ts, src/features/authentication/services/apiAccessCatalog.ts, src/features/mesh/utils/errorFormatter.ts, tests/features/app-builder/plainWordsSurvive.test.ts, tests/features/mesh/services/meshDeploymentVerifier-errors.test.ts, tests/features/mesh/utils/errorFormatter.test.ts, tests/features/project-creation/services/meshSetupService-deployment.test.ts

3 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| F1 | medium | Request: the proof test's it.each still builds each PlainError itself, so the listed throw sites (runtimeCredentials.ts:307, appDeployment.ts:83, runtimeNamespace.ts:133, runtimeUndeclaredActions.ts:137/188) could go back to plain Error and it would stay green, short of the plan's 'Proven by'; the second review's R1 is unanswered and the file's header and line-79 comment claim otherwise. | PROPOSE FIX | Fixed the part that is wrong: the proof test's header and comment no longer claim it catches a throw site going back to plain Error, and the list notes NO_ADOBE_PROJECT is returned as an error field, not thrown. The site-by-site guard is tests/sop/own-sentences.test.ts (planted revert in erpProducts.ts failed three of its tests on 2026-11-30), named in the test's header. |
| F2 | medium | Request: meshDeploymentFailure replaces the unreachable-source and refused-connection line with 'Couldn't deploy the API Mesh.' on the project creation screen, against the plan's statement that these stay unmarked word for word, while the dashboard deploy still shows them, so the two surfaces disagree and creation loses the address. | PROPOSE FIX | Fixed: meshDeploymentFailure returns an unreachable source's line as a plain Error, word for word and unmarked, before the known causes; project creation shows it (plainOf(failed) ?? failed.message), so creation and the dashboard's deploy say the same thing. The full CLI text is logged with the failed attempt. Tests in errorFormatter.test.ts and meshSetupService-deployment.test.ts. |
| F3 | low | Correctness: the auth and rate-limit patterns match 401/403/429 anywhere (there before this change), and meshDeploymentFailure now runs them over the whole aio CLI output on creation, so a request id or mesh id containing those digits tells the SC to sign out and back in. | PROPOSE FIX | Fixed: the sign-in and rate-limit causes match 401, 403 and 429 only as whole numbers (\b401\b and so on). Test: a RequestId holding 401 and 429 gives MESH_NOT_DEPLOYED. |
