# Resolution of review eds74-unregister-publish-key

Date: 2026-12-10
Reviewer: rptc:code-review-agent
Model: opus
Scope: src/features/eds/services/pdp/publishKeyRegistrar.ts, src/features/eds/services/storefront/storefrontTeardown.ts, tests/features/eds/services/pdp/publishKeyRegistrar.test.ts, tests/features/eds/services/storefront/storefrontTeardown.test.ts, tests/templates/cloud-reversals.ledger.json, tests/sop/own-sentences.ledger.json

1 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| F1 | medium | Correctness: tearDownStorefront unregisters the action's publish key for the GitHub owner/repo even when another project shares that repository, so the surviving project's later-added products 404 on first visit until its next config write or the 30-day renewal sweep. | PROPOSE FIX | Fixed: the unregister runs only when deps.otherProjectsOnRepo(owner/repo) returns none, as product-page removal already does. New teardown test: another project on the repository leaves the key registered. |
