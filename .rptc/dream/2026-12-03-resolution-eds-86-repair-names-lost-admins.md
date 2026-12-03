# Resolution of review eds-86-repair-names-lost-admins

Date: 2026-12-03
Reviewer: rptc:code-review-agent
Model: opus
Scope: src/features/eds/services/configService/repairSiteConfigForProject.ts, src/features/eds/services/storefront/storefrontNameMigrationForProject.ts, tests/features/eds/services/configService/repairSiteConfigForProject.test.ts, tests/features/eds/services/storefront/storefrontNameMigrationForProject.test.ts, scripts/mutation-equivalents.ledger.json, src/features/ai/server/siteTools.ts, src/features/ai/server/mcpToolResult.ts, src/features/ai/server/agentOutcome.ts, src/features/ai/server/agentOperationNotifier.ts, src/commands/repairSiteConfiguration.ts, src/commands/migrateStorefrontNames.ts, src/features/eds/services/configService/siteConfigRegistrar.ts

3 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| F1 | medium | Correctness: An agent's repair_site_configuration that stops on an unexpected error used to show the SC a failed warning and now reads as done, because the new catch turns the throw into an answer the agent window does not recognise as a failure. | PROPOSE FIX | The tool answers success:false with our sentence when the repair failed, so the window says failed; a test reads the outcome the window shows. |
| F2 | medium | Correctness: An agent's migrate_storefront_name whose project could not be saved used to show the SC a failed warning and now reads as done, and the new sentence for the SC is dropped. | PROPOSE FIX | The same for a move whose project could not be saved, with its own test. |
| F3 | low | Correctness: When the first site config update loses admins and ends in a 403, the retry's outcome replaces it, so a repair that then succeeds never names those admins. | DECLINE | There before the change: filed. |
