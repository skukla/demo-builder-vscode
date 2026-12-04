# Resolution of review dashboard-stack-name-review-2

Date: 2026-11-30
Reviewer: rptc:code-review-agent
Model: opus
Scope: tests/features/dashboard/commands/showDashboard-initialData.test.ts, scripts/mutation-equivalents.ledger.json

1 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| F1 | low | Fit: the stack-name tests still depend on the shipped catalog containing the ids 'eds-accs' and 'headless-accs', so renaming or removing either id breaks these dashboard logic tests. | DECLINE | Reading the real catalog is the point: the bug was a lookup aimed at the wrong file, and only a test that reads the shipped catalog catches that. A renamed id fails loudly with a message naming it. Adding a test-data parameter to getStackById touches its other callers and is outside this small fix. |
