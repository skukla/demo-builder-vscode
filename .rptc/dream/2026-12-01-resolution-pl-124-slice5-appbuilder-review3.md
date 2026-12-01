# Resolution of review pl-124-slice5-appbuilder-review3

Date: 2026-12-01
Reviewer: rptc:code-review-agent
Model: opus
Scope: src/features/dashboard/handlers/appBuilderComponentRemove.ts, src/features/dashboard/handlers/erpOwnerSetsHandlers.ts, src/features/dashboard/handlers/erpResetHandlers.ts, src/features/dashboard/handlers/erpCall.ts, src/features/dashboard/handlers/erpAssignHandlers.ts, src/features/dashboard/handlers/erpFillHandler.ts, src/features/dashboard/handlers/erpAddHandler.ts, src/features/dashboard/handlers/erpSettingsHandlers.ts, src/features/dashboard/handlers/ownershipReasons.ts, tests/sop/own-sentences.test.ts

4 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| F1 | low | Correctness: the new Commerce-undo reason log repeats a line the runner already writes to the same logger, so every failed undo with a reason is logged twice and the new line never adds anything. | PROPOSE FIX | Deleted the two added lines; the runner's own log line (appBuilderComponentTeardown.ts) carries the reason once. Done. |
| F2 | medium | Correctness: none of the three log lines the fixes added (ownership reasons, stop reasons, Runtime note) is asserted, so removing the review's fix would leave the suite green. | DECLINE | This repo forbids tests that assert a logger call's wording: tests/sop/no-logger-wording-assertions.test.ts holds every test file at a ceiling of zero, and it failed this change's checks once already when two such assertions were added (they were replaced by assertions on agentDetail and data). What reaches an agent is asserted (the stop's agentDetail, data.runtimeCleanup); logOwnershipReasons itself is covered where the ERP fill tests it. Pinning the call would need a wording assertion the repo bans. |
| F3 | low | Fit: applyOwnershipAfterRemove, edited by this change, still takes 5 parameters against the global limit of 4 (removeWithCleanup at :89 also takes 5, which predates the change). | DECLINE | The parameter count is unchanged by this change (credentials was swapped for context, 5 before and after), as is removeWithCleanup's. Reshaping both signatures is a refactor outside a plain-words change. |
| F4 | low | Fit: lines edited by this change exceed the 100-character limit, the worst being the 162-character log line at :106. | DECLINE | The long lines are log templates and sentence templates matching the file's existing style; eslint and the format-on-edit hook leave them, and splitting a plainLine template would split its sentence. Line 126 is gone with F1. |
