# Resolution of review pl106-every-screen-fixes

Date: 2026-12-11
Reviewer: rptc:code-review-agent
Model: opus
Scope: src/core/vscode/operationFixWithAi.ts, src/features/data-installer/services/installFailure.ts, src/types/datapack.ts, src/features/ai/server/dataInstallerDescriptors.ts, tests/features/data-installer/services/installFailure.test.ts, tests/features/data-installer/handlers/importTargetHandlers.test.ts, tests/features/data-installer/ui/components/PackActions.test.tsx

3 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| F1 | low | Request: the tool description now says retryable tells whether installing again can help, but still tells the agent to install it again with install_datapack no matter what. | PROPOSE FIX | Fixed: the get_datapack_import_target description now says to install again with install_datapack when retryable is not false, and otherwise to fix the cause first. |
| F2 | medium | Correctness: now that the card offers Fix with AI on the first failure when retryable is false, the prompt it opens says '0 retries have not helped'. | PROPOSE FIX | Fixed in fixInstallFailedPrompt (importFixHandlers.ts): the retries clause is left out when retries is 0, so the prompt reads '... failed.' New test in importFixHandlers.test.ts: with retries 0 the prompt names no retry and ends 'failed.'; the retries-2 test is unchanged. |
| F3 | low | Fit: mainRow's comment still says Fix with AI comes only once retries have not helped, which the retryable-aware label at line 285 no longer matches. | PROPOSE FIX | Fixed: mainRow's comment now says Retry while installing again can help, then Fix with AI, at once when it cannot. |
