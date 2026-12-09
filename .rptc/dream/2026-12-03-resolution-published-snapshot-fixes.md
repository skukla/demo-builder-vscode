# Resolution of review published-snapshot-fixes

Date: 2026-12-03
Reviewer: rptc:code-review-agent
Model: opus
Scope: src/features/eds/services/reset/edsResetFinalize.ts, src/features/eds/services/storefront/storefrontRepublishService.ts, src/features/eds/services/storefront/storefrontStalenessDetector.ts, tests/features/eds/services/reset/edsResetFinalize.test.ts, tests/features/eds/services/storefront/storefrontRepublishService.test.ts, tests/features/eds/services/storefront/storefrontStalenessDetector.test.ts

2 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| F1 | medium | Correctness: after a republish that also changed the store, clearMarker turns the new 'settings changed while it ran' stale status back to 'published', so the republish half of the F2 fix does not hold on that path. | DECLINE | Right, and not a regression. The file was in neither review and this change has had its two, so the one-line fix is the next commit under EDS-76, with a review of its own. |
| F2 | low | Correctness: the detector writes the old and new catalog API key in plain text to the debug log when that key changed. | DECLINE | There before; the line that printed the values is removed with this change, under the item. |
