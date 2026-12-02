# Resolution of review pl-124-slice-5-storefront-review4

Date: 2026-12-02
Reviewer: rptc:code-review-agent
Model: opus
Scope: src/features/eds/services/configService/repairSiteConfigForProject.ts, src/features/eds/services/errorFormatters.ts, src/features/eds/services/helix/helixPublishedPaths.ts, src/features/eds/services/storefront/storefrontNameMigration.ts, src/features/project-creation/handlers/executorEditPackage.ts, src/features/project-creation/handlers/executorEdsPhase.ts, src/features/project-creation/helpers/componentConfigFiles.ts, tests/features/eds/services/configJsonFatalFailure.test.ts, tests/features/eds/services/configService/repairSiteConfigForProject.test.ts, tests/features/eds/services/helix/helixPublishedPaths.test.ts, tests/features/eds/services/storefront/storefrontNameMigration.test.ts, tests/features/project-creation/handlers/executorEditPackage.test.ts, tests/features/project-creation/helpers/componentConfigFiles.test.ts

4 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| F1 | medium | Correctness: A failed rename during repair now passes lostGrants to the repair command, which tells the SC 'The site configuration was updated' when it was deleted and not re-registered, contradicting the failure message that follows. | PROPOSE FIX | Fixed in this change. |
| F2 | medium | Correctness: There before the change: a reset whose rename fails drops the lost admin grants, so the SC is never told who must be re-added; this change fixed the same loss only for repair. | PROPOSE FIX | Fixed in this change. |
| F3 | low | Correctness: An Edit's failed reset now drops the sentence naming the failed step whenever raw words exist, so the paused screen, Fix with AI and the agent cannot tell which step failed. | PROPOSE FIX | Fixed in this change. |
| F4 | low | Request: A 503 while listing published pages now tells the SC that the Helix configuration service is unavailable, which is not the service that failed. | PROPOSE FIX | Fixed in this change. |
