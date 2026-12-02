# Resolution of review pl-124-slice-5-storefront-review5

Date: 2026-12-02
Reviewer: rptc:code-review-agent
Model: opus
Scope: src/commands/repairSiteConfiguration.ts, src/features/eds/services/errorFormatters.ts, src/features/eds/services/reset/edsResetService.ts, src/features/project-creation/handlers/executorEditPackage.ts, tests/commands/repairSiteConfiguration.test.ts, tests/features/eds/handlers/storefrontSetup/storefrontSetupPhase3-confirmCodeSync.test.ts, tests/features/eds/services/errorFormatters-patterns.test.ts, tests/features/eds/services/errorFormatters-plain.test.ts, tests/features/eds/services/helix/helixPublishedPaths.test.ts, tests/features/eds/services/reset/edsResetCodeSyncStep.test.ts, tests/features/eds/services/reset/edsResetService-orchestration.test.ts, tests/features/eds/services/storefront/storefrontContentRepublishService.test.ts, tests/features/project-creation/handlers/executorEditPackage.test.ts

5 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| F1 | low | Request: the new helper `stoppedAt` is a near-copy of the `stoppedAt` in storefrontContentRepublishService.ts, and the request asks for duplicated helpers to be flagged. | DECLINE | Two near copies, left at two: the repo extracts at the third. |
| F2 | medium | Correctness: a real Helix 503 on a code or bulk publish never gives the "temporarily unavailable, try again" sentence, and the updated tests hide it by throwing an error shape the Helix client does not throw for a 503. | PROPOSE FIX | Fixed in this change. |
| F3 | medium | Correctness: there before the change, Migrate Storefront Names tells the person "the storefront was migrated" when a migration failed and lost admins; this change corrected the same wording in repair and reset but not here. | PROPOSE FIX | Fixed in this change. |
| F4 | medium | Correctness: there before the change, when the repair's rename step succeeds but loses admins, those admins are dropped and the repair command's lost-admins warning never names them. | PROPOSE FIX | Fixed in this change. |
| F5 | low | Fit: the raw failure text for the log and an agent has a doubled full stop when the reset's error is a full sentence and there is no agentDetail. | PROPOSE FIX | Fixed in this change. |
