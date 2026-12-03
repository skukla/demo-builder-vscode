# Resolution of review eds-91-library-update-fixes

Date: 2026-12-03
Reviewer: rptc:code-review-agent
Model: opus
Scope: src/features/eds/services/blockCollectionHelpers.ts, src/features/eds/services/blockLibraryRemoval.ts, src/features/eds/services/blockLibraryReplace.ts, src/features/eds/services/libraryFileEntry.ts, src/features/eds/services/github/githubFileOperations.ts, src/features/eds/services/github/githubTreeCommits.ts, src/features/updates/services/addonUpdateChecker.ts, src/features/updates/services/blockLibraryPlan.ts, src/features/updates/services/updateCore.ts, src/features/updates/services/updateSelections.ts, src/types/blockLibraries.ts, tests/features/eds/services/blockLibraryReplace.test.ts, tests/features/eds/services/github/githubFileOperations-repoReads.test.ts, tests/features/eds/services/github/githubTreeCommits-commitRebase.test.ts, tests/features/updates/services/addonUpdateChecker.test.ts, tests/features/updates/services/addonUpdateChecker-plumbing.test.ts, tests/features/updates/services/blockLibraryPlan.test.ts, tests/features/updates/services/blockLibraryUpdate-handDeletions.test.ts, tests/features/updates/services/updateSelections.test.ts

3 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| C1 | high | Correctness: The update check's new save writes a whole project manifest from a copy loaded before a long run of GitHub calls, so anything saved to that project in the meantime is silently reverted. | PROPOSE FIX | Done: the save is gone. The check saves nothing about a library. |
| C2 | medium | Correctness: The new save during a check can make another project the open one when the SC presses Check Again in the Updates window. | PROPOSE FIX | Done: it came with the same save. updateSelections.ts is back as it was. |
| R1 | low | Request: When the replacement commit lands and adding the new blocks then fails, the SC and the agent are told only that the update failed, and the replaced blocks are never reported, even after a successful retry. | PROPOSE FIX | Done: when adding the new blocks fails after a replacement, the error says how many blocks were replaced and keeps the raw reason for the log. |
