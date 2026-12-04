# Resolution of review pl-124-slice5-downtime-review3

Date: 2026-12-01
Reviewer: rptc:code-review-agent
Model: opus
Scope: src/features/app-builder/services/erpDowntime.ts, src/features/project-creation/services/erpFillForProject.ts, tests/features/app-builder/services/erpDowntime.test.ts, tests/features/app-builder/services/erpProducts.test.ts, tests/features/dashboard/handlers/erpResetHandlers.test.ts, tests/features/dashboard/handlers/erpFillHandler.test.ts, tests/features/dashboard/handlers/erpIntegrationHandlers.test.ts

2 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| F1 | low | Fit: new test lines exceed the 100-character line limit in all four touched test suites (erpProducts.test.ts:48,49,51,75,76,79; erpResetHandlers.test.ts:216,219,220,226; erpFillHandler.test.ts:89,90,97,98; erpIntegrationHandlers.test.ts:589,590,594,598), though surrounding lines already do the same. | DECLINE | The new test lines follow each suite's existing style, where long single-line expectations are the norm. Wrapping only the new ones would mix styles in one file, and running prettier over the files would reformat many unrelated lines in a plain-words change. Out of scope here. |
| F2 | low | Fit: erpIntegrationHandlers.test.ts was already over the 500-line file limit before this change (613 lines) and the new downtime test grows it to 628. | DECLINE | This repo's own limit for test files is 750 lines, enforced every run (the test-size check in the gate: 'All test files within size limits (<750 lines)'), and the file is at 628, as the reviewer notes, over the global 500 since before this change. A split belongs to a test-size pass, not this change. |
