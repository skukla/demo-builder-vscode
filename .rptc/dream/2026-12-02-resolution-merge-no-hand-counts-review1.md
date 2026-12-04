# Resolution of review merge-no-hand-counts-review1

Date: 2026-12-02
Reviewer: rptc:code-review-agent
Model: opus
Scope: .claude/hooks/rules/22-toolbox-scripts.rule, scripts/datapackCheck.mjs, scripts/lib/plainSentences.d.ts, scripts/lib/plainSentences.js, scripts/lib/plainWordsCommands.js, scripts/lib/plainWordsWork.d.ts, scripts/lib/plainWordsWork.js, scripts/plainWords.mjs, src/features/ai/server/actionDescriptors.ts, src/features/dashboard/handlers/destinationHandlers.ts, src/features/data-installer/handlers/libraryWriter.ts, tests/features/ai/server/demoPackageTools.test.ts, tests/features/dashboard/handlers/appBuilderComponentHandlers-plumbing.test.ts, tests/features/dashboard/handlers/appBuilderComponentHandlers-remove.test.ts, tests/features/dashboard/handlers/destinationHandlers-payload.test.ts, tests/features/dashboard/handlers/exportDemoBundleHandler.test.ts, tests/features/dashboard/ui/components/share/ShareModal.testUtils.tsx, tests/features/data-installer/handlers/demoDataHandlers.test.ts, tests/features/project-creation/services/erpOwnershipReconcile.test.ts, tests/scripts/plainWords.test.ts, tests/scripts/plainWordsCommands.test.ts, tests/sop/plain-text-debt.test.ts

3 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| F1 | low | Correctness: the declarations still export debtLines, which the merge removed from plainSentences.js, so an import of it would typecheck and then fail at run time. | PROPOSE FIX | Done: the stale declaration is deleted. |
| F2 | low | Fit: plain gaps and split read every source file from disk twice, which undoes a fix this branch had already made. | PROPOSE FIX | Done: the full list takes its sources from the scan's own parse; only --debt reads the files itself. |
| F3 | low | Fit: the handbook still describes --debt as a swap of one list for another, but after the merge plain gaps and split list both unmarked sentences and notYetPlain uses, and --debt only narrows the list. | PROPOSE FIX | Done: the handbook says both lists hold both, and --debt only the uses. |
