# Resolution of review prompts-button-opens-library

Date: 2026-12-08
Reviewer: rptc:code-review-agent
Model: opus
Scope: src/commands/commandManager.ts, src/features/sidebar/providers/sidebarProvider.ts, src/commands/CLAUDE.md, src/features/sidebar/CLAUDE.md, scripts/mutation-equivalents.ledger.json, tests/commands/commandManager-delegation.test.ts, tests/commands/commandManager.test.ts, tests/commands/commandManager.testUtils.ts, tests/features/sidebar/providers/sidebarProvider-messages.test.ts, tests/features/sidebar/providers/sidebarProvider.test.ts, tests/sop/progress-surface.ledger.json, tests/templates/action-doors.entry-points.json, src/features/dashboard/commands/openAi.ts, src/features/sidebar/ui/components/AiZone.tsx, src/features/sidebar/ui/Sidebar.tsx, src/features/sidebar/ui/index.tsx

2 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| F1 | low | Fit: the Prompt Library's header comment still says it is reached from the AI QuickPick's "Manage prompts…" action, which this change deleted. | PROPOSE FIX | Fixed: the comment now says the library is opened by the sidebar's Prompts button. |
| F2 | low | Fit: three sidebar webview comments still describe the Prompts button as showing a prompt picker, which it no longer does. | PROPOSE FIX | Fixed: all three comments now say the button opens the Prompt Library; also fixed the same stale line in src/features/sidebar/CLAUDE.md ('a plain button opening the QuickPick'). |
