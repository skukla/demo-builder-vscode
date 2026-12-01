# Resolution of review pl-124-agentdetail-rename-review-1

Date: 2026-11-30
Reviewer: rptc:code-review-agent
Model: opus
Scope: src/types/handlers.ts, src/types/results.ts, src/core/vscode/withOperationProgress.ts, src/features/data-installer/handlers/removalChanges.ts, tests/sop/agent-detail-off-screen.test.ts, tests/features/ai/server/toolDescriptors.test.ts, tests/features/ai/server/agentOutcome.test.ts, tests/features/data-installer/handlers/removalChanges.test.ts, docs/development/handbook.md, .rptc/plans/plain-words-completion/overview.md, src/features/dashboard/handlers/integrationUpdateHandlers.ts, tests/features/dashboard/handlers/integrationUpdateHandlers.test.ts

2 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| F1 | low | Request: the Update handler (older than eaec9136d) still answers a HandlerResponse with `detail`, which defaultShape forwards to agents, so after the rename agents see two names for agent-facing text, and the compiler cannot flag it because HandlerResponse has an index signature. | PROPOSE FIX | No webview reads the Update answer's field (useComponentOperation.ts reads neither name), so the handler's answer now says agentDetail; the service keeps its own detail. Its test and the responseSize comment follow. |
| F2 | low | Fit: the rule test's header still says the type checker is needed because "Detail" is a common word on screens, which no longer holds for `agentDetail`, and keeping the type-based check leaves the inline-typed gap that a name-based check would now close. | PROPOSE FIX | The rule is now name-based: any read of agentDetail in a webview bundle (property, index, destructuring) is a break whatever its type, which closes the inline-typed gap. Declarations are not reads. Proven on a planted real read in RemoveFromLibraryButton.tsx (named by file and line), then reverted. Comments and handbook say 'No webview reads it'. |
