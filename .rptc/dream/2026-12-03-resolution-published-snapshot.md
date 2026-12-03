# Resolution of review published-snapshot

Date: 2026-12-03
Reviewer: rptc:code-review-agent
Model: opus
Scope: src/features/eds/services/reset/edsResetFileOverrides.ts, src/features/eds/services/reset/edsResetFinalize.ts, src/features/eds/services/reset/edsResetRepoHelper.ts, src/features/eds/services/reset/edsResetService.ts, src/features/project-creation/handlers/executor.ts, src/features/project-creation/handlers/executorEdsPhase.ts, tests/features/eds/services/configJsonFatalFailure.test.ts, tests/features/eds/services/reset/edsResetFinalize.test.ts, tests/features/eds/services/reset/edsResetRepoHelper-template.test.ts, tests/features/eds/services/reset/edsResetService.orchestrationHarness.ts, tests/features/project-creation/handlers/executor-orchestrationSeams.test.ts

2 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| F1 | low | Correctness: a new mesh project whose Commerce endpoint was given with a trailing slash is recorded with the raw value while the project then holds the stripped one, so the first unrelated settings save marks the storefront out of date and offers an unneeded republish. | PROPOSE FIX | The staleness check compares addresses without their last slash, on both sides. |
| F2 | low | Correctness: the reset sets the storefront status to 'published' even when the settings changed while it ran, so the dashboard shows the storefront as current until the next settings save. | DECLINE | There before, and the same defect as the item: fixed under it with statusAfterPublish, for the reset and the republish. |
