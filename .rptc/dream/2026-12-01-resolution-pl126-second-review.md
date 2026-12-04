# Resolution of review pl126-second-review

Date: 2026-12-01
Reviewer: rptc:code-review-agent
Model: opus
Scope: tests/features/projects-dashboard/handlers/dashboardHandlers.testUtils.ts, tests/features/project-creation/services/aiBundle/aiBundleFsMock.ts, tests/features/project-creation/services/aiBundle/mcpConfigWriter.testUtils.ts, tests/core/state/projectConfigWriter.testUtils.ts, tests/features/eds/handlers/storefrontSetup/storefrontSetupPhases.blockLibraries.testUtils.ts, src/features/eds/handlers/storefrontSetup/storefrontSetupPhases.ts, tests/features/components/services/componentManager.testUtils.ts, tests/sop/test-family-setup.test.ts

6 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| F1 | medium | Correctness: "each" claims every importer covers title or storeStructure; line 31 still says "neither suite" (was there before). | PROPOSE FIX | Header now says what the file supplies and which suites check field absence; line 31 says "no suite asserts it". |
| F2 | medium | Correctness: "Every suite declares the same six module mocks" is false today. | PROPOSE FIX | Dated: "On 2026-09-02 the suites then in the family declared ... agreed in pairs". |
| F3 | low | Correctness: -adminPanel does not exercise handleGetProjects. | PROPOSE FIX | Now "the dashboardHandlers suites outside the action family", with the four named. |
| F4 | medium | Correctness: present-tense "many suites module-mock" is false today. | PROPOSE FIX | Now "ADR-016's mock-wall table (measured 2026-08-29) lists this file, whose ... suites then module-mocked". |
| F5 | low | Request: an undated present-tense count remains (was there before). | PROPOSE FIX | Dated in the sentence: "Read on 2026-09-02, its four suites in fact mocked ...". |
| F6 | low | Fit: "WHAT THE SIX AGREE ON" lost its referent. | PROPOSE FIX | Now "WHAT THE SIX SUITES IT THEN COVERED AGREED ON, measured 2026-09-02". |
