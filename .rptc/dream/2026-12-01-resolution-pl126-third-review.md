# Resolution of review pl126-third-review

Date: 2026-12-01
Reviewer: rptc:code-review-agent
Model: opus
Scope: tests/core/state/projectConfigWriter.testUtils.ts, tests/features/eds/handlers/storefrontSetup/storefrontSetupPhases.blockLibraries.testUtils.ts, tests/features/projects-dashboard/handlers/dashboardHandlers.testUtils.ts, tests/features/project-creation/services/aiBundle/aiBundleFsMock.ts, src/features/eds/handlers/storefrontSetup/storefrontSetupPhases.ts, tests/features/eds/handlers/storefrontSetup/storefrontSetupPhases.testUtils.ts

6 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| F1 | medium | Correctness: "bodies only agree in pairs ... wrong for half its callers" is false today. | PROPOSE FIX | Dated: "agreed only in pairs when this was measured (2026-09-02) ... would have been wrong". |
| F2 | medium | Request: undated suite counts remain (also :98 and blockLibraries testUtils :78). | PROPOSE FIX | "Until 2026-09-02, all four suites carried", "what most suites passed by hand before 2026-09-02", "The block-library suites otherwise repeat". |
| F3 | medium | Correctness: "builds SIX collaborators" but it returns ten (there before). | PROPOSE FIX | Now "builds the collaborators"; the comment keeps its line count so the line-keyed user-facing-errors ledger stays right. |
| F4 | low | Correctness: omits -manifestFields; "forty-odd lines" does not match the file. | PROPOSE FIX | Names -manifestFields too; the line figure is dropped. |
| F5 | low | Correctness: the sentence has no object. | PROPOSE FIX | Now "lists this file for the ConfigurationService, GitHubAppService and HelixService that suites then module-mocked". |
| F6 | low | Correctness: "SOME SUITES ... NOT COVERED" overstates; the exclusion is the suites that mock fs/promises themselves. | PROPOSE FIX | Now "THE SUITES THAT MOCK fs/promises THEMSELVES ARE NOT COVERED". |
