# Resolution of review ai-84-tools-in-every-window

Date: 2026-12-03
Reviewer: rptc:code-review-agent
Model: opus
Scope: .rptc/backlog/2026-11-24-copilot-chat-finds-demo-builder-in-any-window.md, .rptc/plans/beta-154-release-tests/overview.md, README.md, docs/architecture/adr/025-demo-builder-serves-the-scs-agent.md, docs/systems/ai-agents.md, docs/systems/mcp-server.md, package.json, scripts/mutation-equivalents.ledger.json, src/commands/CLAUDE.md, src/commands/commandManager.ts, src/commands/diagnostics.ts, src/commands/diagnosticsReport.ts, src/commands/openInClaude.ts, src/commands/toolsInEveryWindow.ts, src/core/utils/oneTimeTip.ts, src/extension.ts, src/features/ai/mcpDriftDetector.ts, src/features/dashboard/ui/hooks/aiStatusDerivations.ts, src/features/data-installer/handlers/saveQuestionTip.ts, src/features/project-creation/commands/createProject.ts, src/features/project-creation/services/aiBundle/globalMcpRegistration.ts, tests/commands/commandManager-flows.test.ts, tests/commands/commandManager.test.ts, tests/commands/diagnostics-command.test.ts, tests/commands/diagnosticsReport-summary.test.ts, tests/commands/diagnosticsReport.testUtils.ts, tests/commands/openInClaude.misc.test.ts, tests/commands/toolsInEveryWindow.test.ts, tests/core/utils/oneTimeTip.test.ts, tests/extension-activationWiring.test.ts, tests/extension.testUtils.ts, tests/sop/own-sentences.test.ts, tests/sop/progress-surface.ledger.json, tests/templates/action-doors.entry-points.json, tests/templates/ai-bundle-coherence.test.ts

4 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| F1 | medium | Request: Turn Off stops at the first settings file it can't read, so a malformed ~/.claude.json leaves Copilot's entry in place, and the SC's no is not remembered when any file fails. | PROPOSE FIX | Every file is tried before a failure is reported, and the no is saved first. The malformed-file test has a Copilot file now. |
| F2 | low | Correctness: An SC whose ~/.claude.json has the entry but whose Copilot file does not is told that chats outside Demo Builder's own window can't reach the tools, which is untrue for their Claude Code chats. | PROPOSE FIX | Diagnostics names the agents that have the tools in every window, and the offer asks without claiming this window has none. |
| F3 | low | Correctness: With DEMO_BUILDER_PROJECTS_DIR set, Demo Builder's own window is treated as another window and gets the offer, which says its chats can't reach the tools. | PROPOSE FIX | shouldAutoReopenProjectsList reads resolveProjectsRoot, as the server and the re-home check do. |
| F4 | low | Fit: The Reset AI Onboarding confirmation lists what it clears but not the every-window offer flag that the change made it clear. | PROPOSE FIX | The question names the offer. |
