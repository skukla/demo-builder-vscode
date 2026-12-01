# Resolution of review pl-124-slice5-downtime-review1

Date: 2026-12-01
Reviewer: rptc:code-review-agent
Model: opus
Scope: src/features/app-builder/services/erpDowntime.ts, src/features/app-builder/services/erpProducts.ts, src/features/dashboard/handlers/erpCall.ts, src/features/dashboard/handlers/erpResetHandlers.ts, src/features/project-creation/services/erpFillForProject.ts, tests/features/app-builder/services/erpDowntime.test.ts, tests/features/app-builder/services/erpProducts.test.ts, tests/features/dashboard/handlers/erpDemoControlHandlers.test.ts, tests/features/dashboard/handlers/erpIntegrationHandlers.test.ts, tests/features/dashboard/handlers/erpResetHandlers.test.ts, tests/sop/own-sentences.ledger.json, src/features/project-creation/services/erpOwnershipReconcile.ts, src/features/project-creation/services/erpMappingAfterFill.ts, tests/features/dashboard/handlers/erpFillHandler.test.ts

5 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| F1 | medium | Request: the demo-data fill's import, one of the three card paths the request names, has no test driving the ERP's downtime answer, so reverting the new erpRefusal call fails nothing. | PROPOSE FIX | Added an erpFillHandler test that sends a 503 ERP_MAINTENANCE through the handed importRecords and asserts the downtime sentence and the raw message. Done. |
| F2 | medium | Correctness: the assignment path reaches listErpProducts (GET products, blocked in downtime) before any status change, but only setErpProductStatus has a downtime test, so the branch the card actually hits is unprotected. | PROPOSE FIX | Added a listErpProducts downtime test in erpProducts.test.ts asserting the downtime sentence and the raw words. Done. |
| F3 | low | Correctness: the import and product-route downtime sentences say 'The ERP' while the wipe and agent routes name the ERP, so the assignment note reads "Nordwind's products could not be read: The ERP is in downtime until ...". | DECLINE | On both paths the sentence the downtime lands in already starts with the ERP's name (reconcile: "<name>'s products could not be read: ..."; the runner prefixes "<name>: " to a fill's detail), so naming it again would repeat it. The wipe and agent routes have no such prefix, so they pass the name. Kept as is. |
| F4 | low | Fit: the change adds a second blank line after callOwnErp, unlike the rest of the file. | PROPOSE FIX | Removed the extra blank line. Done. |
| F5 | low | Fit: the agent-route downtime test's pattern is unanchored and names no ERP, so it would pass if callOwnErp passed the wrong name or none. | PROPOSE FIX | Anchored the pattern with the ERP's name: /^Nordwind is in downtime until .../. Done. |
