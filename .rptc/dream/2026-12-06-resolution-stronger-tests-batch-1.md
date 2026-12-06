# Resolution of review stronger-tests-batch-1

Date: 2026-12-06
Reviewer: rptc:code-review-agent
Model: opus
Scope: tests/features/ai/server/currentProjectTool.test.ts, tests/features/ai/server/dataInstallerDescriptors-facts.test.ts, tests/features/ai/server/dataInstallerDescriptors-schemas.test.ts, tests/features/ai/server/dataInstallerDescriptors.test.ts, tests/features/data-installer/handlers/importJobWatch-progress.test.ts, tests/features/data-installer/handlers/importJobWatch-progressLine.test.ts, tests/features/data-installer/handlers/importJobWatch-project.test.ts, tests/features/data-installer/handlers/importJobWatch-update.test.ts, tests/features/eds/services/patches/lkgReader.test.ts, tests/features/project-creation/ui/components/integration-flow/stages/ApiPickerStage.test.tsx, tests/features/project-creation/ui/steps/ProjectCreationStep-wiring.test.tsx

4 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| F1 | medium | Fit: the new schemas suite re-pins input key sets, keep/drop answers and the 45-second wait that dataInstallerDescriptors.test.ts already pins. | PROPOSE FIX | Overlapping checks deleted from the old suite; the table-driven ones kept; create_datapack stray-confirmName test moved into the old suite's name-check group. |
| F2 | low | Fit: two headers say their tests were split from importJobWatch.test.ts, but nothing was moved. | PROPOSE FIX | Both headers now say new tests kept apart because importJobWatch.test.ts is over the limit. |
| F3 | low | Correctness: the schemas suite loops over its own CALLS table, so a new descriptor with input passes until CALLS is edited. | PROPOSE FIX | New test: CALLS must name exactly the descriptors that have an inputSchema. |
| F4 | low | Fit: deleting the old key-set tests dropped the comments explaining why alwaysSave, version and target are absent. | PROPOSE FIX | The two reasons are now comments on the uninstall_datapack and restore_datapack CALLS entries. |
