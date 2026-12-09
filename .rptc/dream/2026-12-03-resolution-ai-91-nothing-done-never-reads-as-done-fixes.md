# Resolution of review ai-91-nothing-done-never-reads-as-done-fixes

Date: 2026-12-03
Reviewer: rptc:code-review-agent
Model: opus
Scope: .claude/skills/mcp-tool-authoring/SKILL.md, .rptc/backlog/2026-12-03-agent-answers-with-an-error-and-no-outcome.md, .rptc/dream/2026-12-03-resolution-ai-91-nothing-done-never-reads-as-done.md, .rptc/plans/beta-154-release-tests/overview.md, docs/systems/mcp-server.md, src/features/ai/server/addedDemoTools.ts, src/features/ai/server/agentOperationNotifier.ts, src/features/ai/server/agentOutcome.ts, src/features/ai/server/applyUpdatesTool.ts, src/features/ai/server/cancelProjectCreationTool.ts, src/features/ai/server/configureProjectTool.ts, src/features/ai/server/demoPackageTools.ts, src/features/ai/server/finishStorefrontUpdateTool.ts, src/features/ai/server/inExtensionMcpServer.ts, src/features/ai/server/lifecycleTools.ts, src/features/ai/server/mcpToolResult.ts, src/features/ai/server/mcpToolServer.ts, src/features/ai/server/siteTools.ts, src/features/dashboard/handlers/dashboardHandlers.ts, src/features/dashboard/handlers/demoLifecycleHandlers.ts, src/features/eds/services/configService/siteAccessManagerHeadless.ts, tests/extension-activation-navigation.test.ts, tests/features/ai/server/agentOutcome.test.ts, tests/features/ai/server/applyUpdatesTool.test.ts, tests/features/ai/server/cancelProjectCreationTool.test.ts, tests/features/ai/server/configureProjectTool-connection.test.ts, tests/features/ai/server/deleteProjectTool.testUtils.ts, tests/features/ai/server/finishStorefrontUpdateTool.test.ts, tests/features/ai/server/mcpToolResult-failureFlag.test.ts, tests/features/ai/server/realSdkRegistration.test.ts, tests/features/ai/server/siteTools-contentAccess.test.ts, tests/features/ai/server/siteTools.test.ts, tests/features/ai/server/wholeSurface.testUtils.ts, tests/features/ai/server/writeToolRefusals.test.ts, tests/features/dashboard/handlers/dashboardHandlers-lifecycle.test.ts, tests/templates/action-doors.ledger.json

2 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| R1 | medium | Request: the F5 fix gives the SC no reason for any set_site_admin refusal worded by us, only for a raw network failure, and no test covers the reason. | PROPOSE FIX | In the next commit, pushed with this one: this change has had its two reviews. |
| C1 | low | Correctness: a start or stop asked for while the same one is still running is answered as failed, though the demo then starts or stops normally. | PROPOSE FIX | In the next commit, pushed with this one. |
