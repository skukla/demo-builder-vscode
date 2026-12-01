# Resolution of review pl125-batch-i-second-review

Date: 2026-12-01
Reviewer: rptc:code-review-agent
Model: opus
Scope: docs/development/handbook.md, tests/core/shell/fileWatcher-branches.test.ts, tests/core/shell/processCleanup-coverage.test.ts, tests/features/ai/server/discoveryTools.testUtils.ts, tests/features/ai/server/responseEnvelope.test.ts, tests/features/components/services/componentManager.testUtils.ts, tests/features/dashboard/commands/configure.testUtils.ts, tests/features/dashboard/commands/openAi.testUtils.ts, tests/features/data-installer/integrationPoints.test.ts, tests/features/data-installer/services/projectDatapackInstallDeps.testUtils.ts, tests/features/eds/handlers/edsHandlers-githubAuth.test.ts, tests/features/eds/handlers/storefrontSetup/storefrontSetupPhases.testUtils.ts, tests/features/eds/services/errorFormatters.test.ts, tests/features/eds/services/reset/edsResetService.testUtils.ts, tests/features/eds/services/toolManager.test.ts, tests/features/eds/ui/hooks/useGitHubAuth.test.tsx, tests/features/mesh/commands/deployMesh.testUtils.ts, tests/features/mesh/handlers/deleteHandler.testUtils.ts, tests/features/mesh/services/deployMeshWithFeedback.testUtils.ts, tests/features/project-creation/services/aiBundle/aiBundleFixtures.ts, tests/features/project-creation/services/aiBundle/skillsWriter.toolGating.test.ts, tests/integration/features/mesh/meshArchitectureRouting.test.ts, tests/sop/toolboxTools.ts

5 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| F1 | medium | Request: the Covers list keeps DA.live and ACCS items the file does not test (stale before the change). | PROPOSE FIX | Header now names the two GitHub handlers the file tests. |
| F2 | low | Request: the Covers list no longer describes the file (stale before the change). | PROPOSE FIX | Covers list now names the file's actual groups (the third review then added the sign-in flow). |
| F3 | low | Request: titles with counts survive in edited files (also skillsWriter.toolGating.test.ts:225). | PROPOSE FIX | Both titles drop the number; toHaveLength(6) still pins the reads. |
| F4 | low | Request: an undated count of the suite family remains. | PROPOSE FIX | Now "every suite in the family repeats". |
| F5 | low | Fit: rewording pushed lines past 100 characters (also toolGating titles at :103, :112). | PROPOSE FIX | toolboxTools re-wrapped; the toolGating titles shortened under 100. |
