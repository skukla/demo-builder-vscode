# Resolution of review mutation-batch-12

Date: 2026-12-06
Reviewer: rptc:code-review-agent
Model: opus
Scope: tests/features/eds/services/storefront/storefrontContentRepublishService.test.ts, tests/features/eds/services/storefront/storefrontRepublishService.test.ts

1 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| F1 | low | Correctness: the failed-save test rejects the first persist call, which reaches recheckCodeStep only because the config step quits early and the catalog menu mock returns nothing, so an earlier save added later would take the rejection and the test would stop pinning the recheckCodeStep catch. | PROPOSE FIX | The fake save now fails only for a project whose republish-code step is done (the save recheckCodeStep makes), and the test asserts the last save carried that step. Suite: 23 passed; eslint clean. |
