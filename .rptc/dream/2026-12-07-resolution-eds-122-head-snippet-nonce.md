# Resolution of review eds-122-head-snippet-nonce

Date: 2026-12-07
Reviewer: rptc:code-review-agent
Model: opus
Scope: src/features/components/config/demo-packages.json, src/features/components/config/demo-packages.schema.json, src/features/eds/services/blockLibraryReplace.ts, src/features/eds/services/brandAssetPublisher.ts, src/features/eds/services/headScriptNonce.ts, tests/features/eds/services/brandAssetPublisher-policy.test.ts, tests/features/eds/services/brandAssetPublisher.test.ts, tests/features/eds/services/brandAssetPublisher.testUtils.ts, tests/features/eds/services/brandFileUpdate.test.ts, tests/features/eds/services/headScriptNonce.test.ts, tests/templates/demo-packages-bodea.test.ts, src/features/updates/services/blockLibraryPlan.ts

4 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| F1 | high | Correctness: the Bodea package test still expects the un-nonced script line, which the change removed from both Bodea snippets in demo-packages.json, so the test fails for both eds-paas and eds-accs. | PROPOSE FIX | Expect the nonced script line in tests/templates/demo-packages-bodea.test.ts. Done; two more tests that pinned the old line (brandAssetPublisher-contention, blockLibraryUpdate-handDeletions) updated the same way. |
| F2 | medium | Correctness: when the SC removed a brand link and the old brand script needs its nonce, the verdict becomes 'replace' and head.html is no longer reported as left 'changed', so the SC loses the notice that a link stays out; no test covers this combination. | PROPOSE FIX | headVerdict returns 'changed' with the repaired content when a link stays out, so head.html gets its nonce and is still named as left. New test in brandFileUpdate.test.ts. Done. |
| F3 | low | Correctness: no update-path test uses the snippet as shipped (already nonced) against an old un-nonced head.html, which is the case every existing Bodea project hits. | PROPOSE FIX | The update-path repair test runs with the snippet as shipped (nonced) and with an un-nonced one; plus an end-to-end update test in blockLibraryUpdate-handDeletions.test.ts. Done. |
| F4 | low | Request: the request asked for nonce="aem" on any script tag missing one; the code adds head.html's existing nonce and uses 'aem' only as a fallback, which differs from the request's wording though it matches on the standard template. | CONTEST (source src/features/eds/services/headScriptNonce.ts:16, VERIFIED) | Deliberate: the nonce is the one head.html's own scripts carry, as the smart-404 block already does (extractCspNonce), with 'aem' as fallback. On the boilerplate that is 'aem', so the request's outcome holds; forcing 'aem' would block the script on a template whose scripts carry another nonce. |
