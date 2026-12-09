# Resolution of review ai-77-ask-permission-mode

Date: 2026-12-08
Reviewer: rptc:code-review-agent
Model: opus
Scope: src/features/ai/engine/chatLaunch.ts, package.json, tests/features/ai/engine/chatLaunch.test.ts, tests/commands/openInClaude.cli-missing.test.ts, tests/commands/openInClaude.home-context.test.ts, tests/commands/openInClaude.misc.test.ts, tests/commands/openInClaude.pick-past.test.ts, tests/commands/openInClaude.prompt-injection.test.ts, tests/commands/openInClaude.terminal-surface.test.ts, docs/systems/ai-agents.md, src/commands/CLAUDE.md, docs/architecture/adr/025-demo-builder-serves-the-scs-agent.md

2 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| F1 | low | Correctness: the Ask First flag uses the mode name `default`, which the installed CLI accepts but no longer lists, so if a later CLI drops it the Chat button fails for every SC on the default setting. | PROPOSE FIX | Kept `default` (the docs' config value, and what older CLIs know); the comment above PERMISSION_FLAGS now says newer CLIs list it as `manual` and still take `default`. Switching names is not needed while 2.1.339 accepts it. |
| F2 | low | Fit: changed test lines exceed the repo's Prettier printWidth of 100, so chatLaunch.test.ts (Prettier-clean before) and openInClaude.pick-past.test.ts now fail `prettier --check`. | PROPOSE FIX | Added lines wrapped to 100 columns: the openInClaude suites use a shared CLAUDE_ASK constant from openInClaude.testUtils.ts, chatLaunch.test.ts lines wrapped. (The HEAD copy of chatLaunch.test.ts was not Prettier-clean either: `git show HEAD:... | prettier` rewraps lines 32-47, so the whole-file check is not a gate here.) |
