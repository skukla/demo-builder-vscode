# Resolution of review pl-124-agentdetail-rename-review-2

Date: 2026-11-30
Reviewer: rptc:code-review-agent
Model: opus
Scope: tests/sop/agent-detail-off-screen.test.ts, src/features/dashboard/handlers/integrationUpdateHandlers.ts, tests/features/dashboard/handlers/integrationUpdateHandlers.test.ts, tests/features/ai/server/responseSize.test.ts, docs/development/handbook.md, src/types/handlers.ts, src/types/results.ts, src/core/vscode/withOperationProgress.ts

3 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| F1 | low | Correctness: the real-scope control is titled as proving the declaration is not counted as a read but only checks that handlers.ts is in the file list, and no control checks the reader over program-parsed files (the planted controls use their own pre-linked tree). | PROPOSE FIX | The control now walks the program-parsed files, finds the agentDetail declarations the bundles load (handlers.ts and withOperationProgress.ts; results.ts is in no bundle's graph, measured), and asserts the reader counts none of them. |
| F2 | low | Fit: parent links come from a side-effect call to `program.getTypeChecker()` whose result is thrown away, a hidden dependency that `ts.createCompilerHost(options, true)` would state directly. | PROPOSE FIX | Parent links now come from ts.createCompilerHost(options, true); the side-effect call is gone. |
| F3 | low | Fit: the handbook (and the rule header at tests/sop/agent-detail-off-screen.test.ts:6) cites "owner decision 8" with no location, and that label names at least three other decisions in the repo. | PROPOSE FIX | Both now state the reason instead of the label: the owner chose agentDetail over detail, which screens use for a row's second line and which sits one letter from OperationOutcome.details. |
