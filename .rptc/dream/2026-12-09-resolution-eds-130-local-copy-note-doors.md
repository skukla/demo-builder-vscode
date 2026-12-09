# Resolution of review eds-130-local-copy-note-doors

Date: 2026-12-09
Reviewer: rptc:code-review-agent
Model: opus
Scope: src/features/ai/server/finishStorefrontUpdateTool.ts, src/features/updates/handlers/handlerUpdateContext.ts, src/features/ai/server/applyUpdatesTool.ts, src/features/updates/handlers/updateRowPush.ts, src/features/updates/handlers/updatesModalHandlers.ts, src/features/updates/handlers/localCopyReplaceHandler.ts, src/features/ai/server/applyUpdatesLocalCopy.ts, tests/features/ai/server/applyUpdatesTool-localCopy.test.ts, tests/sop/own-sentences.ledger.json, tests/sop/progress-surface.ledger.json, tests/features/updates/handlers/localCopyReplaceHandler.test.ts, tests/templates/action-doors.ledger.json, tests/templates/action-doors.entry-points.json, .rptc/research/entry-point-drift-audit/research.md

1 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| F1 | low | Correctness: the new door's reason and audit row 31 say VS Code asks the user before the agent replaces files, but the agent consent can be turned off, so the claim is false in that case while the button always asks. | PROPOSE FIX | Fixed: the ledger reason and audit row 31 now say VS Code asks first unless the user turned agent confirmations off, and that the tool description tells the agent to pass it only when the user agreed (checked: applyUpdatesTool.ts description ends 'so pass it only when the user has agreed'). |
