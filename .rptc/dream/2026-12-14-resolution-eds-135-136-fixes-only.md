# Resolution of review eds-135-136-fixes-only

Date: 2026-12-14
Reviewer: rptc:code-review-agent
Model: opus
Scope: src/features/eds/services/blockLibraryRecording.ts, tests/features/eds/handlers/storefrontSetup/storefrontSetupPhase2-blockLibraries.test.ts, tests/features/eds/services/blockCollectionHelpers-adoption.test.ts, tests/features/eds/services/blockLibraryRemoval.test.ts, scripts/mutation-equivalents.ledger.json

2 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| F1 | low | Correctness: after the fix, the path where listRepoFiles throws is no longer run by any test, because the only 'template cannot be read' test now goes through the empty-listing branch instead of the catch. | PROPOSE FIX | Fixed: new test 'claims nothing already there when reading the template fails, and still runs' makes listRepoFiles reject and checks the installer still runs with no proof and one warning. |
| F2 | low | Correctness: the replacement assertion only counts warn calls, so any single unrelated warning (e.g. the 'no source commit to record' warning) would satisfy the test's 'and says so' half. | DECLINE | The repo's rule (tests/sop/no-logger-wording-assertions.test.ts, ceiling 0 for this file) forbids asserting the warning's wording; the behaviour that matters, no proof handed to the installer, is asserted exactly. The reviewer called the trade acceptable. |
