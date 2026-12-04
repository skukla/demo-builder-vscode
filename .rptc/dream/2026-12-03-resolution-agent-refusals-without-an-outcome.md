# Resolution of review agent-refusals-without-an-outcome

Date: 2026-12-03
Reviewer: rptc:code-review-agent
Model: opus
Scope: scripts/mutation-equivalents.ledger.json, src/features/ai/server/adobeTools.ts, src/features/ai/server/copyProjectTool.ts, src/features/ai/server/createProjectFromFileTool.ts, src/features/ai/server/createProjectTool.ts, src/features/ai/server/deleteProjectTool.ts, src/features/ai/server/mcpToolResult.ts, src/features/ai/server/resetProjectTool.ts, tests/features/ai/server/adobeTools.test.ts, tests/features/ai/server/copyProjectTool.test.ts, tests/features/ai/server/createProjectTool-addedDemo.test.ts, tests/features/ai/server/createProjectTool-validation.test.ts, tests/features/ai/server/deleteProjectTool.test.ts, tests/features/ai/server/resetProjectTool-headless.test.ts

4 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| F1 | medium | Request: the same bug remains on another path, because a confirmed apply_updates refused for a running demo still reads as done in the window. | DECLINE | There before this change; filed. |
| F2 | low | Request: delete_project called with confirm:true but a blank name, or a confirmName that does not match, still reads as done when nothing was deleted. | DECLINE | There before this change; filed. |
| F3 | low | Correctness: the default sentence "The agent didn't give everything the project needs." is shown to the SC for refusals where nothing was missing from the call. | PROPOSE FIX | The default sentence now says the request needs a change, which is true of each; the demo bundle has its own sentence. |
| F4 | low | Correctness: no test protects the new failed outcome of create_project_from_file's refusals, so reverting them to asText({ error }) would leave the suite green. | PROPOSE FIX | Every refused project file is now also asserted as the window reads it. |
