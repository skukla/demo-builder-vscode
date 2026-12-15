# Resolution of review eds-135-ue-files-without-record

Date: 2026-12-14
Reviewer: rptc:code-review-agent
Model: opus
Scope: src/features/components/services/blockLibraryLoader.ts, src/features/updates/services/authoringFileDeletion.ts, src/features/updates/services/authoringFileEvidence.ts, src/features/updates/services/pendingClash.ts, src/features/updates/services/templateMergeBase.ts, src/features/updates/services/templateSyncService.ts, tests/features/updates/services/templateMergeBase-deletions.test.ts, tests/features/updates/services/templateMergeBase.testUtils.ts, tests/features/updates/services/templateMergeBase-unrecordedEntries.test.ts

5 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| F1 | low | Fit: the doc comment says known libraries are read only when entries remain beyond the template's, but they are read whenever the file still differs after the recorded pass, including an SC edit to a template entry with no extras. | PROPOSE FIX | withoutLibraryEntries returns at once when no entry goes beyond the template's; test asserts no read on a template-entry edit. |
| F2 | low | Request: the change deletes the exported isAlwaysIncludedBlockLibrary, which the brief did not ask for; safe dead-code removal but should be named in the commit. | PROPOSE FIX | Deletion kept; named in the commit message and report. |
| F3 | low | Correctness: an installed library with addedEntries is fetched from GitHub twice at the same ref. | PROPOSE FIX | One shared read per owner/repo@ref; test asserts a single read. |
| F4 | low | Correctness: no test covers knownLibraries' de-duplication, and the Fix with AI case injects authorship by hand. | PROPOSE FIX | Added the recorded-commit test; the pendingClash end-to-end half is not added (same builder and seam as the GitHub path, typechecked). |
| F5 | low | Correctness: the merge() test helper uses real GitHubFileOperations, so a test reaching the library pass would call the live GitHub API. | PROPOSE FIX | merge() stubs getFileContent to null. |
