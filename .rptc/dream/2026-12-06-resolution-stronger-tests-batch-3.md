# Resolution of review stronger-tests-batch-3

Date: 2026-12-06
Reviewer: rptc:code-review-agent
Model: opus
Scope: tests/features/eds/services/github/githubRepoArchive.test.ts, tests/features/eds/services/github/githubRepoOperations-apiPaths.test.ts, tests/features/eds/services/github/githubRepoLifecycle-orgRefusals.test.ts, tests/features/updates/services/githubApiClient.test.ts, tests/features/eds/handlers/checkRepoReadinessHandler.test.ts, tests/features/eds/handlers/refreshBlockLibraryHandler.test.ts, tests/features/eds/services/reset/edsResetPreflight-appCheck.test.ts, tests/features/eds/services/reset/edsResetUI-appCheck.test.ts, tests/features/eds/services/reset/edsResetUI.testUtils.ts, tests/features/eds/services/reset/edsResetPreflight-adobeIoAuth.test.ts, tests/features/eds/services/reset/edsResetContentStep.test.ts, tests/features/eds/services/reset/edsResetService-orchestration.test.ts, tests/features/eds/services/reset/edsResetService.orchestrationHarness.ts, tests/features/eds/services/reset/edsResetService-lostAdmins.test.ts, tests/features/eds/services/reset/edsResetCodeSyncStep.test.ts, tests/features/eds/services/configService/configServiceRequest.test.ts

3 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| F1 | low | Correctness: the 'Install App then Cancel' test never delivers 'Cancel'; its showInformationMessage mock is dead and the second answer is the beforeEach dismissal (undefined). | DECLINE | There before (moved test). Fixed anyway in this change under PL-107, since the file is in reach: Cancel is now the second answer queued on showWarningMessage; the dead showInformationMessage line is gone, with a note. |
| F2 | low | Fit: the header says moved assertions are unchanged 'except where noted', but the 'Install App opens the install URL' test gained an askSpy assertion with no note. | PROPOSE FIX | Added an 'Added on the move' note above the askSpy assertion. |
| F3 | low | Fit: the testUtils header still describes the file as only the mocks every suite agreed on, but it now also holds an App-check setup used by 2 of its 8 importers. | PROPOSE FIX | The header now says the file also holds the App-check harness shared by the two appCheck suites. |
