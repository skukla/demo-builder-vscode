# Resolution of review eds-113-brand-files

Date: 2026-12-03
Reviewer: rptc:code-review-agent
Model: opus
Scope: tests/features/eds/services/brandFileUpdate.test.ts, tests/templates/brand-assets-library.test.ts, src/features/ai/server/agentAlertCopy.ts, src/features/ai/server/applyUpdatesTool.ts, src/features/ai/server/blockLibraryTools.ts, src/features/dashboard/services/configureBlockLibraries.ts, src/features/eds/services/blockLibraryRemoval.ts, src/features/eds/services/blockLibraryReplace.ts, src/features/eds/services/brandAssetPublisher.ts, src/features/eds/services/github/githubFileOperations.ts, src/features/updates/handlers/updateQuestionsInModal.ts, src/features/updates/services/addonUpdateChecker.ts, src/features/updates/services/blockLibraryInstall.ts, src/features/updates/services/blockLibraryPlan.ts, src/features/updates/services/blockLibraryUninstall.ts, src/features/updates/services/updateApplyService.ts, src/features/updates/services/updateCore.ts, tests/features/eds/services/blockLibraryReplace.test.ts, tests/features/eds/services/github/githubFileOperations-repoReads.test.ts, tests/features/updates/handlers/updateQuestionsInModal.test.ts, tests/features/updates/services/addonUpdateChecker-plumbing.test.ts, tests/features/updates/services/blockLibraryPlan.test.ts, tests/features/updates/services/blockLibraryUpdate-handDeletions.test.ts, tests/features/updates/services/updateApplyService-apply.test.ts, tests/features/updates/services/updateApplyService.test.ts, tests/features/updates/services/updateApplyService.testUtils.ts, tests/features/updates/services/updateCore.test.ts

2 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| F1 | medium | Correctness: An update can add a brand file without its link in head.html, and no later update puts the link in, whenever another of the brand's links is missing for a file that update does not add. | PROPOSE FIX | Done: the links go in one by one, each with its own file, beside whatever the SC has there, with a two-link test for both paths. |
| F2 | low | Request: When creation or a reset copied the brand's files but failed to write head.html, an update never adds the links and tells the SC that head.html was 'changed since it was added', so update does not end with the same files as creation. | PROPOSE FIX | Done: the history of head.html since the last reset says whether the links ever came; when not, they all go in. |
