# Resolution of review di-25-replaced-datapack-fixes

Date: 2026-12-04
Reviewer: rptc:code-review-agent
Model: opus
Scope: src/features/dashboard/commands/configureConnectionAnswer.ts, src/features/data-installer/handlers/datapackSwitch.ts, src/features/data-installer/services/demoBuilderEngine/engine.ts, src/features/data-installer/services/demoBuilderEngine/engineRemoval.ts, src/features/data-installer/services/demoBuilderEngine/installRecordUpdate.ts, src/features/data-installer/services/demoBuilderEngine/storeCopies.ts, src/features/data-installer/services/importRequest.ts, src/features/project-creation/handlers/executorEditApply.ts, src/features/project-creation/handlers/executorEditDatapack.ts, tests/features/dashboard/commands/configureConnectionAnswer.test.ts, tests/features/data-installer/handlers/importHandlers-replace.test.ts, tests/features/data-installer/handlers/restoreDatapack.test.ts, tests/features/data-installer/handlers/undoLastSave.test.ts, tests/features/data-installer/services/demoBuilderEngine/engine-replaceCatalog.test.ts, tests/features/data-installer/services/demoBuilderEngine/memoryStore.testUtils.ts, tests/features/project-creation/handlers/executorEditApply.test.ts, tests/features/project-creation/handlers/executorEditDatapack.test.ts, tests/sop/own-sentences.test.ts, tests/sop/progress-surface.ledger.json

1 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| F1 | low | Correctness: the fix for a kept, edited container does not hold when Commerce refuses part of the removal and the SC tries again, so the dropped edit stays in the store after the retry (a path the fix leaves uncovered, not one it broke). | PROPOSE FIX | Fixed as proposed: marked right after the read-back (settleWhatStayed), whatever was refused, with a test of the refusal and the retry. |
