# Resolution of review eds-133-134-third-review

Date: 2026-12-15
Reviewer: rptc:code-review-agent
Model: opus
Scope: scripts/mutation-equivalents.ledger.json, src/features/updates/services/localCopyLevel.ts, src/features/updates/services/localStorefrontRefresh.ts, tests/features/ai/mcpServer-promoteBlock-push.test.ts, tests/features/ai/mcpServer-promoteBlock.test.ts, tests/features/ai/mcpServer-promoteBlock.testUtils.ts, tests/features/updates/services/localCopyLevel.test.ts, tests/helpers/realGit.ts, tests/templates/action-doors.ledger.json

1 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| F1 | low | Fit: the comment on childProcessWithGitEnv still says only execFile runs with gitEnv, though the fix now wraps exec too, so the comment no longer describes the helper. | PROPOSE FIX | Fixed: the comment now says both execFile and exec run with gitEnv(home()), for production code calling either without an env. |
