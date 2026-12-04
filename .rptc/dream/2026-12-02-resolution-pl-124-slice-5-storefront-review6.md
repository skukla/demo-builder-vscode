# Resolution of review pl-124-slice-5-storefront-review6

Date: 2026-12-02
Reviewer: rptc:code-review-agent
Model: opus
Scope: scripts/mutation-equivalents.ledger.json, src/commands/migrateStorefrontNames.ts, src/features/eds/services/configService/repairSiteConfigForProject.ts, src/features/eds/services/errorFormatters.ts, src/features/eds/services/helix/helixBulkPublish.ts, src/features/eds/services/helix/helixCodeOperations.ts, src/features/eds/services/helix/helixPublishedPaths.ts, src/features/project-creation/handlers/executorEditPackage.ts, tests/commands/migrateStorefrontNames-reporting.test.ts, tests/features/eds/services/configService/repairSiteConfigForProject.test.ts, tests/features/eds/services/helix/helixService.test.ts, tests/features/project-creation/handlers/executorEditPackage.test.ts, tests/sop/progress-surface.ledger.json

3 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| F1 | medium | Request: a Helix 503 while unpublishing pages used to tell the SC the service is temporarily unavailable and to try again, and now says only "(Failed to unpublish)", because knownHelixPlain returns the error's own sentence first and helixStatusSaid was not added to the page delete. | PROPOSE FIX | Fixed in this change. |
| F2 | low | Correctness: the new 503 sentence for bulk preview, bulk publish and cache purge is not tested, so removing helixStatusSaid from those calls would leave the tests green. | PROPOSE FIX | Fixed in this change. |
| F3 | low | Fit: the function's doc comment says it returns the headless service's result unchanged, but the change now merges the migration's lost admins into that result. | PROPOSE FIX | Fixed in this change. |
