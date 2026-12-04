# Resolution of review pl124-slice4-rr-f

Date: 2026-12-01
Reviewer: rptc:code-review-agent
Model: opus
Scope: scripts/mutation-equivalents.ledger.json, src/core/utils/plainText.ts, src/features/dashboard/handlers/replaceDeployedElsewhere.ts, src/features/eds/handlers/storefrontSetup/storefrontSetupStop.ts, tests/features/dashboard/handlers/erpDemoControlHandlers.test.ts, tests/sop/own-sentences.ledger.json, tests/sop/progress-surface.ledger.json, tests/sop/user-facing-errors.ledger.json

2 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| F1 | medium | Correctness: the new `shown` lines, which now build the sentence a stopped storefront setup shows when something was left behind, are not asserted by any test, so `left` and `shown` can drift apart with the suite green. | PROPOSE FIX | Done: the failed-row test asserts res.error, and a new test covers a network reason (the resource name stays, the reason reads No answer came in time.) plus outcome.stopped, asserting both res.error and the raw data.left. |
| F2 | low | Fit: the rewritten doc comment line is 190 characters, against the repo's printWidth of 100 and the rest of the block wrapping near 100. | PROPOSE FIX | Done: the doc comment lines are wrapped under 100 characters. |
