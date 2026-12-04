# Resolution of review pl-124-slice-5-storefront-review3

Date: 2026-12-02
Reviewer: rptc:code-review-agent
Model: opus
Scope: scripts/mutation-equivalents.ledger.json, src/features/ai/server/siteTools.ts, src/features/eds/handlers/storefrontSetup/storefrontSetupPhase1.ts, src/features/eds/services/configService/configServiceRequest.ts, src/features/eds/services/configService/configurationService.ts, src/features/eds/services/configService/repairSiteConfigForProject.ts, src/features/eds/services/configService/repairSiteConfigHeadless.ts, src/features/eds/services/configSyncService.ts, src/features/eds/services/storefront/productPageRemoval.ts, src/features/eds/services/storefront/storefrontNameMigration.ts, src/features/eds/services/storefront/storefrontTeardown.ts, src/features/eds/services/storefront/storefrontUnpublish.ts, tests/features/ai/server/siteTools.test.ts, tests/features/eds/services/configService/configurationService.test.ts, tests/features/eds/services/configService/repairSiteConfigForProject.test.ts, tests/features/eds/services/configSyncService.test.ts, tests/features/eds/services/storefront/storefrontTeardown.test.ts, tests/sop/own-sentences.ledger.json, tests/sop/own-sentences.test.ts

4 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| F1 | high | Correctness: ConfigSyncResult.error now holds our sentence instead of the raw words, but project creation still builds its PlainError message from it, so a timed-out or dropped GitHub push loses its Retry button and the raw cause for the agent and Fix with AI. | PROPOSE FIX | Fixed in this change. |
| F2 | medium | Request: A Helix 503 while listing published pages used to read as temporarily unavailable, try again in a few minutes; it now reads 'Helix refused to list the published pages', which loses the known cause and repeats the sentence around it (the unpublish summary has the same wording). | PROPOSE FIX | Fixed in this change. |
| F3 | medium | Correctness: There before the change: when the migration step of a repair fails after destroying site admin grants, lostGrants is not passed on, so neither the SC nor the agent is told that admins were removed. | PROPOSE FIX | Fixed in this change. |
| F4 | low | Correctness: The new sentence says the site configuration 'wasn't updated', which reads as unchanged, but the update deletes the old configuration first, so when re-registering fails the configuration is gone. | PROPOSE FIX | Fixed in this change. |
