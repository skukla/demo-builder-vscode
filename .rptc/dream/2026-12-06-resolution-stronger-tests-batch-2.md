# Resolution of review stronger-tests-batch-2

Date: 2026-12-06
Reviewer: rptc:code-review-agent
Model: opus
Scope: tests/core/ui/components/ui/Modal-dialogState.test.tsx, tests/core/ui/components/ui/Modal.testUtils.tsx, tests/features/ai/server/diagnosticsTools-bounds.test.ts, tests/features/ai/server/diagnosticsTools.test.ts, tests/features/ai/server/diagnosticsTools.testUtils.ts, tests/features/ai/server/progressCapture.test.ts, tests/features/data-installer/handlers/dataInstallerHandlers-library.test.ts, tests/features/data-installer/handlers/dataInstallerHandlers-responses.test.ts, tests/features/data-installer/handlers/dataInstallerHandlers.testUtils.ts, tests/features/data-installer/handlers/importTargetHandlers-installState.test.ts, tests/features/data-installer/services/dataInstallerClient-paging.test.ts, tests/features/data-installer/services/dataInstallerClient.test.ts, tests/features/data-installer/services/dataInstallerClient.testUtils.ts, tests/features/data-installer/services/dataInstallerConfig.test.ts, tests/features/data-installer/services/dataInstallerTransport.test.ts, tests/features/data-installer/ui/hooks/useDataInstallerRequest.test.tsx, tests/features/eds/services/daLive/daLiveApiClient.test.ts, tests/features/eds/services/github/githubHelpers.test.ts, tests/features/eds/services/placeholderStubs.test.ts

6 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| F1 | low | Request: 'is the only button a wait shows' largely repeats an existing check, against the request's no-duplication rule. | PROPOSE FIX | Deleted the repeated wait test; tightened Modal.test.tsx's wait test to assert Close is the only button. |
| F2 | low | Correctness: the test title says 'as short as a date and minute' but it asserts a bare '09:30', and the schema has no lower bound, so that assertion checks only that the value is a string. | PROPOSE FIX | Renamed the test to match what it checks and dropped the '09:30' line, which could not catch anything. |
| F3 | low | Fit: the main suite keeps its own writeDebugLog after the change exported the same helper from diagnosticsTools.testUtils.ts. | PROPOSE FIX | The main suite now writes every log through the shared writeDebugLog from testUtils. |
| F4 | low | Fit: the new commit-message test repeats the setup of the existing test just above it instead of tightening that test's loose argument. | PROPOSE FIX | Merged the repeated tests into the existing ones (placeholderStubs asserts the literal commit message; daLiveApiClient's two pairs merged, both assertions kept). |
| F5 | low | Fit: the project fixture is an untyped literal passed into an unknown parameter, where the family types projects as Partial<Project>. | PROPOSE FIX | Typed the fixture as Partial<Project>, like its sibling suites. |
| F6 | low | Fit: moving the settings helper to the top level makes it hidden by an unrelated const settings in the same file. | PROPOSE FIX | Renamed the top-level helper to stubSettings and updated every call. |
