# Resolution of review pl-124-slice-3-review-2

Date: 2026-11-30
Reviewer: rptc:code-review-agent
Model: opus
Scope: CLAUDE.md, docs/development/conventions.md, docs/development/handbook.md, src/core/vscode/withOperationProgress.ts, src/features/data-installer/handlers/removalChanges.ts, src/types/handlers.ts, src/types/results.ts, tests/features/ai/server/agentOutcome.test.ts, tests/features/ai/server/toolDescriptors.test.ts, tests/features/data-installer/handlers/removalChanges.test.ts, tests/sop/own-sentences.ledger.json, tests/sop/own-sentences.test.ts, tests/sop/agent-detail-off-screen.test.ts

3 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| F1 | high | Correctness: couldNotCheck passes a template built at run time to plain(), whose Literal<T> parameter makes it never, so the change fails the typecheck. | PROPOSE FIX | Fixed: plain() no longer takes the built string. After the third review the sentence is a plain template left as an unmarked own-sentences ledger row until slice 4 types HandlerResponse.error (no debt rise). tsc clean. |
| F2 | medium | Correctness: the rule flags detail only when read off HandlerResponse, SimpleResult or OperationOutcome, but many webviews type responses inline, so the 'No webview reads it' comments on the three types claim more than is checked. | PROPOSE FIX | Type comments narrowed: 'No webview reads it off this type', and HandlerResponse's says a webview typing an answer inline is not covered. |
| F3 | low | Correctness: the reset and delete-project paths keep only settled.response.error, so the 'Call again with changes:"drop"' instruction moved to detail no longer reaches the agent on those paths. | DECLINE | Deferred to the next part of slice 3, recorded in the plan: a removal's outcome carries no detail by design, and the reset and delete_project tool descriptions already explain changes:"drop" (dataInstallerDescriptors.ts, deleteProjectTool.ts). |
