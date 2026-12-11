# Resolution of review pl106-progress-window-fixes

Date: 2026-12-11
Reviewer: rptc:code-review-agent
Model: opus
Scope: src/core/ui/components/feedback/progressFailureButtons.ts, src/core/utils/fixWithAi.ts, src/core/vscode/operationFixWithAi.ts, src/types/webviewRequests.ts, tests/core/ui/components/feedback/OperationProgressModal-failure.test.tsx, tests/core/ui/components/feedback/OperationProgressModal-prompt.test.tsx, tests/core/ui/components/feedback/OperationProgressModal.testUtils.tsx, tests/core/utils/fixWithAi.test.ts, tests/core/vscode/operationFixWithAi.test.ts, tests/sop/agent-detail-off-screen.test.ts, tests/sop/own-sentences.ledger.json, tests/sop/ui-label-case.test.ts, tests/templates/action-doors.entry-points.json

4 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| F1 | low | Correctness: no webview test covers a failed run with no error, whose Fix with AI request now omits reason after this fix moved the default to the extension. | PROPOSE FIX | Fixed: a webview test now fails a run with no error and asserts Fix with AI posts the title with no reason. |
| F2 | low | Fit: the rename left 32 `mockShown.progress ={` sites and a new import line over 100 characters, against .prettierrc printWidth 100. | PROPOSE FIX | Fixed: prettier run over the prompt test, the failure test and the shared setup; no `progress ={` left. |
| F3 | low | Fit: the new ledger row lists an AI prompt input as one of Demo Builder's own failure sentences, which the ledger says it holds only. | PROPOSE FIX | Fixed: the reason goes straight into operationFixPrompt with a comment saying it only feeds the prompt; plain_words ledger-sync deleted the row. |
| F4 | low | Fit: operationFixPrompt's @param says reason is what the window shows, but with no error the extension now passes COULDNT_TELL, which the window does not show. | PROPOSE FIX | Fixed: the @param now reads 'the window's reason, or that Demo Builder could not tell'. |
