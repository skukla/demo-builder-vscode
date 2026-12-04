# Resolution of review systems-that-are-not-erps

Date: 2026-12-03
Reviewer: rptc:code-review-agent
Model: opus
Scope: src/features/app-builder/services/appBuilderDeploySteps.ts, src/features/components/services/appBuilderComponentLinks.ts, src/features/dashboard/handlers/erpSetupTeardown.ts, src/features/dashboard/ui/components/integrations/integrationCardModel.ts, src/features/dashboard/ui/components/integrations/removalConsequence.ts, tests/features/app-builder/services/appBuilderComponentRunner-listSystems.test.ts, tests/features/dashboard/handlers/erpSetupTeardown.test.ts, tests/features/dashboard/ui/components/integrations/integrationCardModel-linked.test.ts, tests/features/dashboard/ui/components/integrations/integrationCardModel.testUtils.ts, tests/features/dashboard/ui/components/integrations/removalConsequence.test.ts

3 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| F1 | low | Request: the fifth site the item lists, a system card's Open, is unchanged, so its error copy still calls any system an ERP. | DECLINE | Left on purpose, and the item says so now: Open works for any system with a screen, and the two sentences show only when the system is missing from the project. |
| F2 | medium | Correctness: the Remove dialog no longer says the demo setup will be undone in Commerce for an integration whose linked systems are not ERPs, but the removal still undoes it. | PROPOSE FIX | An integration with no ERP that has a setup applied says it is undone, from the same record the removal acts on. |
| F3 | low | Correctness: removing a system that is not an ERP still runs the ERP ownership pass over the systems left, with ERP wording. | DECLINE | There before, and the same defect as the item: fixed under it. |
