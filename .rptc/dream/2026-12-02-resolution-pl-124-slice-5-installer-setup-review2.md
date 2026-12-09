# Resolution of review pl-124-slice-5-installer-setup-review2

Date: 2026-12-02
Reviewer: rptc:code-review-agent
Model: opus
Scope: src/features/app-builder/services/appBuilderAddRun.ts, src/features/app-builder/services/appBuilderDeploySteps.ts, src/features/app-builder/services/appBuilderRedeployRun.ts, src/features/app-builder/services/appBuilderRunAnswers.ts, src/features/app-builder/services/erpActionRun.ts, src/features/app-builder/services/erpIntegrationClient.ts, src/features/app-builder/services/storePreparation/storePreparationEngine.ts, src/features/dashboard/handlers/appManagementInstallHandlers.ts, src/features/dashboard/handlers/storePreparationHandlers.ts, src/features/project-creation/services/erpStorePreparation.ts, tests/features/app-builder/services/appBuilderComponentRunner-install.test.ts, tests/features/app-builder/services/storePreparation/storePreparationEngine.test.ts, tests/features/dashboard/ui/components/integrations/SetupGuideModal.test.tsx, tests/sop/own-sentences.ledger.json, tests/sop/own-sentences.test.ts

1 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| F1 | medium | Request: The fix that returns a failed install's raw words to an agent misses the update path, whose handler replaces them with the update's own line, so an agent updating an integration still does not learn why the upgrade in Commerce failed. | PROPOSE FIX | Not in this commit: integrationUpdateHandlers.ts was in neither review and both reviews are used. The fix is its own commit straight after this one, with its own review. Until then the reason is in the Debug Logs. |
