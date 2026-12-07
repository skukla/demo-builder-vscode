# Resolution of review eds-73-config-service-site-fixes

Date: 2026-12-07
Reviewer: rptc:code-review-agent
Model: opus
Scope: scripts/mutation-equivalents.ledger.json, src/features/eds/services/storefront/siteRegistrationRemoval.ts, src/features/projects-dashboard/services/edsCleanupRows.ts, tests/features/ai/server/agentProjectCleanup.test.ts, tests/features/ai/server/cloudResourceTools-siteCode.test.ts, tests/features/eds/commands/manageGitHubRepos.test.ts, tests/features/eds/services/storefront/storefrontCodeRemoval.test.ts, tests/sop/own-sentences.test.ts, tests/sop/progress-surface.ledger.json, tests/templates/cloud-reversals.ledger.json, tests/templates/cloud-reversals.test.ts

2 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| F1 | low | Correctness: the config-service-site row now claims Delete Project removes the record, but its remove pattern matches the delete's definition inside ConfigurationService.deleteSiteConfig, not the call on the reversal path, so the check passes whenever configurationService.ts is loaded, whether or not the delete is called. | PROPOSE FIX | Fixed: the row's remove pattern is now the call site service\.deleteSiteConfig\( in siteRegistrationRemoval.ts, reached by Delete Project and Manage GitHub Repos through deleteStorefrontRepository. |
| F2 | low | Fit: the ledger's _method still says the Configuration Service delete is unreachable from Delete Project, which this change made false. | PROPOSE FIX | Fixed: the _method note says the two gaps were unreachable when it was calibrated, and that EDS-73 has since closed the first. |
