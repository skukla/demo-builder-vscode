# Resolution of review clear-preview-company-admins-fixes

Date: 2026-12-03
Reviewer: rptc:code-review-agent
Model: opus
Scope: src/features/data-installer/services/demoBuilderEngine/alreadyInStore.ts, src/features/data-installer/services/demoBuilderEngine/companyAdmins.ts, src/features/data-installer/services/demoBuilderEngine/customersExportKind.ts, src/features/data-installer/services/demoBuilderEngine/storeChanges.ts, src/features/data-installer/ui/importDependencies.ts, tests/features/data-installer/services/demoBuilderEngine/alreadyInStore.test.ts, tests/features/data-installer/services/demoBuilderEngine/fullCycle.test.ts, tests/features/data-installer/ui/importDependencies.test.ts

1 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| R1 | medium | Correctness: For a datapack holding b2b_companies, customers and customers_export, an install or Update that asks only for companies now deletes the unedited customers made from the customers_export rows, though the pack still holds them. | PROPOSE FIX | Fixed: a customer held only in the import form is left out of the comparison before the customers rows are looked at. Tested with a pack that holds customers in both forms. |
