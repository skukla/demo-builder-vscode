# Resolution of review ai-84-tools-in-every-window-fixes

Date: 2026-12-03
Reviewer: rptc:code-review-agent
Model: opus
Scope: .rptc/backlog/2026-11-24-copilot-chat-finds-demo-builder-in-any-window.md, .rptc/dream/2026-12-03-resolution-ai-84-tools-in-every-window.md, .rptc/plans/beta-154-release-tests/overview.md, README.md, docs/architecture/adr/025-demo-builder-serves-the-scs-agent.md, docs/systems/ai-agents.md, docs/systems/mcp-server.md, package.json, scripts/mutation-equivalents.ledger.json, src/commands/CLAUDE.md, src/commands/ResetAiOnboardingCommand.ts, src/commands/commandManager.ts, src/commands/diagnostics.ts, src/commands/diagnosticsReport.ts, src/commands/openInClaude.ts, src/commands/toolsInEveryWindow.ts, src/core/utils/oneTimeTip.ts, src/extension.ts, src/features/ai/mcpDriftDetector.ts, src/features/dashboard/commands/showDashboard.ts, src/features/dashboard/ui/hooks/aiStatusDerivations.ts, src/features/data-installer/handlers/saveQuestionTip.ts, src/features/project-creation/commands/createProject.ts, src/features/project-creation/services/aiBundle/globalMcpRegistration.ts, tests/commands/commandManager-flows.test.ts, tests/commands/commandManager.test.ts, tests/commands/diagnostics-command.test.ts, tests/commands/diagnosticsReport-summary.test.ts, tests/commands/diagnosticsReport.testUtils.ts, tests/commands/openInClaude.misc.test.ts, tests/commands/toolsInEveryWindow.test.ts, tests/core/utils/oneTimeTip.test.ts, tests/extension-activationCallbacks.test.ts, tests/extension-activationWiring.test.ts, tests/extension.testUtils.ts, tests/features/dashboard/commands/showDashboard-autoReopen.test.ts, tests/sop/own-sentences.test.ts, tests/sop/progress-surface.ledger.json, tests/templates/action-doors.entry-points.json, tests/templates/ai-bundle-coherence.test.ts

1 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| F1 | low | Correctness: The cold-start test for a window anchored to a Demo Builder project no longer opens such a window, because shouldAutoReopenProjectsList now reads resolveProjectsRoot() and this test still builds its folder from the home directory, so it passes without covering its case. | PROPOSE FIX | Fixed in the next commit (AI-91), with that review: this change has had its two. |
