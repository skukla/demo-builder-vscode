# Resolution of review dashboard-stack-name-review-1

Date: 2026-11-30
Reviewer: rptc:code-review-agent
Model: opus
Scope: src/features/dashboard/commands/showDashboard.ts, tests/features/dashboard/commands/showDashboard-initialData.test.ts

1 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| F1 | low | Fit: the dashboard tests hard-code the shipped catalog's stack names, so renaming a stack in stacks.json breaks dashboard logic tests, contrary to the tests/README rule that logic tests stay green when shipped config changes. | PROPOSE FIX | Expected names now come from the catalog through a catalogStackName helper (getStackById, throws when the id is missing), so the real-file check stays and the copied names go. |
