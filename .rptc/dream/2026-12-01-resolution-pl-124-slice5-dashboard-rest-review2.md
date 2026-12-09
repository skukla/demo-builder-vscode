# Resolution of review pl-124-slice5-dashboard-rest-review2

Date: 2026-12-01
Reviewer: rptc:code-review-agent
Model: opus
Scope: src/features/dashboard/commands/configureBlockLibraryExecutor.ts, src/features/dashboard/commands/configureRepublishRun.ts, src/features/dashboard/commands/configureStorefrontRepublish.ts, tests/features/dashboard/commands/configureBlockLibraryExecutor.test.ts, tests/features/app-builder/services/erpOwnership.test.ts, tests/sop/plain-text-debt.test.ts, tests/sop/own-sentences.test.ts

3 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| F1 | low | Correctness: the throw-branch test is still named 'says the same when the refresh throws' though the line no longer says the same thing, never asserts the raw text was logged, and no test covers the plainOf (PlainError) path. | PROPOSE FIX | Test renamed for what it checks, and a new test throws a PlainError and expects its sentence inside the line. The log is not asserted: this repo bans tests on a logger's wording (tests/sop/no-logger-wording-assertions.test.ts). Done. |
| F2 | low | Correctness: the F4 fallback (a failed republish with no error) has no test, so the old ': undefined' could come back unnoticed. | PROPOSE FIX | New test in configure-envFiles.test.ts: a failed republish with no error shows 'Failed to republish storefront.'. Done. |
| F3 | low | Fit: a full sentence is put in brackets without plainClause, so the line can read '(No answer came in time.). Run ...'; the new plainOf path adds a second source of full sentences to the notYetPlain path that was there before the change. | PROPOSE FIX | The bracket now uses plainClause; the new PlainError test covers it. Done. |
