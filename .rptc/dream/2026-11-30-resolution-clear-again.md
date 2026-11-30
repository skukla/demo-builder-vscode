# Resolution of review clear-again

Date: 2026-11-30
Reviewer: rptc:code-review-agent
Model: opus
Scope: src/core/ui/components/feedback/OperationProgressModal.tsx, src/core/vscode/withOperationProgress.ts, src/features/ai/server/dataInstallerDescriptors.ts, src/features/data-installer/handlers/demoDataClear.ts, src/features/data-installer/handlers/demoDataInstanceClear.ts, src/features/data-installer/ui/clearDemoDataWords.ts, src/features/data-installer/ui/components/CatalogHeaderActions.tsx, src/features/data-installer/ui/hooks/useClearDemoData.tsx, src/types/webviewPayloads.ts, tests/core/ui/components/feedback/OperationProgressModal-prompt.test.tsx, tests/core/vscode/withOperationProgress.test.ts, tests/features/data-installer/handlers/demoDataHandlers-removal.test.ts, tests/features/data-installer/handlers/demoDataHandlers-uninstallFirst.test.ts, tests/features/data-installer/handlers/demoDataHandlers.test.ts, tests/features/data-installer/ui/clearAgainLine.test.ts, tests/features/data-installer/ui/hooks/useClearDemoData.test.tsx, src/features/dashboard/ui/components/integrations/ErpAssignDialogs.tsx

2 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| F1 | low | Correctness: when the uninstall left part of the datapack in Commerce on purpose, the refusal now says it 'was uninstalled' and records that fact nowhere: not in the window, the agent's error, or the logs (the instance path at demoDataInstanceClear.ts:171 does the same). | DECLINE | The owner approved this exact wording; the rare left-in-Commerce case was not in it. Raised with the owner in the report as a follow-up wording question rather than invented here. |
| F2 | low | Correctness: no test shows that pressing Clear Again reopens the Clear window, which is the behaviour the owner specified; the tests stop at the `clearAgain` callback. | DECLINE | Low. Each half is tested (the offer becomes the button; the button calls clearAgain) and the reviewer traced the close-then-open order and found it works; the end-to-end case goes to the owner's live check of this window. |
