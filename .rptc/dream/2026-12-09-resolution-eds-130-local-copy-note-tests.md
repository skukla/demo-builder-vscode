# Resolution of review eds-130-local-copy-note-tests

Date: 2026-12-09
Reviewer: rptc:code-review-agent
Model: opus
Scope: src/features/ai/server/finishStorefrontUpdateTool.ts, src/features/updates/handlers/handlerUpdateContext.ts, src/features/ai/server/applyUpdatesTool.ts, src/features/updates/handlers/updateRowPush.ts, src/features/updates/handlers/updatesModalHandlers.ts, src/features/updates/handlers/localCopyReplaceHandler.ts, src/features/ai/server/applyUpdatesLocalCopy.ts, tests/features/ai/server/applyUpdatesTool-localCopy.test.ts, tests/sop/own-sentences.ledger.json, tests/sop/progress-surface.ledger.json, tests/features/updates/handlers/localCopyReplaceHandler.test.ts

1 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| F1 | low | Correctness: the two new replace-fails tests check only success:false, so the error the handler now builds itself after fix #1 is not pinned and could be dropped or changed without a test failing. | PROPOSE FIX | Fixed: both replace-fails tests now assert the whole result with toStrictEqual, error: localCopyNote(undefined), and the row's note is pinned to the same value. |
