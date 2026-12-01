# Resolution of review pl-124-simpleresult-review-2

Date: 2026-11-30
Reviewer: rptc:code-review-agent
Model: opus
Scope: src/features/app-builder/services/appDeployment.ts, src/features/mesh/services/meshDeployment.ts, src/features/mesh/services/types.ts, tests/features/app-builder/services/appDeployment-toolchainRetry.test.ts, tests/sop/user-facing-errors.ledger.json

2 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| F1 | medium | Correctness: when the stale-CLI failure also names a network error and consent is refused, notYetPlain replaces the whole text (remedy hint included) with 'No answer came in time.', and the agentDetail spread from `first` lacks the hint, so neither the person nor the agent gets the fix instructions. | PROPOSE FIX | The remedy hint is now a plain sentence added after the translated failure (plainLine), so a translation cannot swallow it; the branch returns agentDetail with the run's words and the hint. New test: consent no with ECONNRESET keeps the npm instruction on screen and the run's words plus refreshCli in agentDetail. The dispatch forwarding only result.error is the slice 5 move (owner decision 9). |
| F2 | low | Fit: five rows were deleted because wrapping in notYetPlain hides the pattern from the scan, not because each site was triaged, which the test's header treats as the meaning of a removed row. | PROPOSE FIX | user-facing-errors.test.ts's header now says a site moved under notYetPlain (PL-124 slice 4) also leaves the ledger, and plain-text-debt.test.ts counts it. |
