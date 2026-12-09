# Resolution of review di-40-doors-fixes

Date: 2026-12-04
Reviewer: rptc:code-review-agent
Model: opus
Scope: src/features/ai/server/agentAlertCopy.ts, src/features/data-installer/handlers/removalChanges.ts, src/features/data-installer/services/importRequest.ts, src/features/data-installer/services/shownHolders.ts, src/features/data-installer/ui/hooks/useSwitchChanges.ts, src/features/eds/services/reset/edsResetRun.ts, src/features/eds/services/reset/resetDatapackAdded.ts, src/features/eds/services/reset/resetDatapackStep.ts, src/features/lifecycle/services/projectResetService.ts, tests/features/ai/server/consentText.test.ts, tests/features/data-installer/handlers/removalAdded.test.ts, tests/features/data-installer/handlers/removalChanges.test.ts, tests/features/data-installer/ui/components/job/DatapackJobWindow-uninstall.test.tsx, tests/features/eds/services/reset/edsResetUI-answered.test.ts, tests/features/eds/services/reset/sampleDataRemovalAdded.test.ts, tests/features/lifecycle/services/projectResetService-datapack.test.ts, tests/sop/own-sentences.ledger.json

1 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| F1 | low | Fit: The module header of removalAdded.ts still says each list handed out is kept by its project, which the fix to shownHolders.ts made untrue. | PROPOSE FIX | Accepted. removalAdded.ts is in neither review of this change, so its header is corrected in the next commit, with its own review. |
