# Resolution of review pl106-progress-window-fix-with-ai

Date: 2026-12-10
Reviewer: rptc:code-review-agent
Model: opus
Scope: src/core/ui/components/feedback/OperationProgressModal.tsx, src/core/ui/components/feedback/progressFailureButtons.ts, src/core/utils/fixWithAi.ts, src/core/vscode/operationFixWithAi.ts, src/core/vscode/operationProgress.ts, src/core/vscode/withOperationProgress.ts, src/features/dashboard/handlers/configureHandlers.ts, src/features/dashboard/handlers/dashboardHandlers.ts, src/features/data-installer/commands/showDataInstaller.ts, src/features/projects-dashboard/handlers/projectsListHandlers.ts, src/types/webviewPayloads.ts, src/types/webviewRequests.ts, tests/core/ui/components/feedback/OperationProgressModal-failure.test.tsx, tests/core/utils/fixWithAi.test.ts, tests/core/vscode/operationFixWithAi.test.ts, tests/core/vscode/operationProgress-failure.test.ts, tests/core/vscode/withOperationProgress.test.ts, tests/features/dashboard/handlers/appBuilderComponentHandlers-progressModal.test.ts, tests/features/dashboard/handlers/configureHandlers.test.ts, tests/features/dashboard/handlers/dashboardHandlers-map.test.ts, tests/features/data-installer/commands/showDataInstaller.test.ts, tests/features/projects-dashboard/handlers/projectsListHandlers.test.ts

3 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| F1 | medium | Correctness: useFailureRetries never clears its stored count, so a fresh start of the same operation (after closing the window, or after a later success) shows Fix with AI on its first failure instead of Retry, contrary to its own 'from nothing again once it succeeds' comment. | PROPOSE FIX | Fixed: useFailureRetries clears the count when the window closes (no operation) or a run succeeds. Not keyed on run, since Retry bumps run too. New test: two retries, close, reopen, fail shows Retry; a planted bug dropping the close reset is caught. |
| F2 | low | Correctness: a failure reason longer than MAX_REASON (2000) makes the handler refuse, and since the window fires fixOperationWithAi with postMessage and ignores the reply, Fix with AI silently does nothing. | PROPOSE FIX | Fixed: a reason over 2000 characters is cut to the limit with an ellipsis, never refused. New test; a planted bug restoring the refusal is caught. |
| F3 | low | Fit: FixOperationWithAiRequest was inserted between BackgroundOperationRequest and its JSDoc, leaving that doc comment orphaned and BackgroundOperationRequest undocumented. | PROPOSE FIX | Fixed: FixOperationWithAiRequest moved below BackgroundOperationRequest, so its doc comment attaches again. |
