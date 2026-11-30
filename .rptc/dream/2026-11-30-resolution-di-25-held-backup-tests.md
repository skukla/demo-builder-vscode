# Resolution of review di-25-held-backup-tests

Date: 2026-11-30
Reviewer: rptc:code-review-agent
Model: opus
Scope: tests/features/data-installer/services/demoBuilderEngine/catalogDetach.test.ts, tests/sop/progress-surface.ledger.json, tests/templates/cloud-reversals.ledger.json

5 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| F1 | low | Correctness: no test covers a refused put-back of the batch that failed. | DECLINE | Held branch, committed for backup only; recorded under 'Fix before merge' in the DI-25 item. |
| F2 | low | Correctness: the half-done tests never assert the catalog is kept or the batch put back. | DECLINE | Held branch, backup commit; recorded under 'Fix before merge'. |
| F3 | low | Correctness: the no-reads test has no positive control. | DECLINE | Held branch, backup commit; recorded under 'Fix before merge'. |
| F4 | low | Fit: the category-products query URL is written out in full instead of using page(). | DECLINE | Held branch, backup commit; recorded under 'Fix before merge'. |
| F5 | low | Fit: a cast types a literal that CatalogHolds could type. | DECLINE | Held branch, backup commit; recorded under 'Fix before merge'. |
