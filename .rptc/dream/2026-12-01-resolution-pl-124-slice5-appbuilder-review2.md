# Resolution of review pl-124-slice5-appbuilder-review2

Date: 2026-12-01
Reviewer: rptc:code-review-agent
Model: opus
Scope: src/features/authentication/services/organizationValidator.ts, src/features/dashboard/handlers/appBuilderComponentGuards.ts, src/features/dashboard/handlers/appBuilderComponentRemove.ts, src/features/dashboard/handlers/appBuilderComponentOperation.ts, src/features/app-builder/services/appRepoPromotion.ts, src/features/dashboard/handlers/consoleApiHandlers.ts, src/features/dashboard/handlers/storePreparationHandlers.ts, tests/features/dashboard/handlers/appBuilderComponentHandlers-plumbing.test.ts, tests/features/dashboard/handlers/appBuilderComponentHandlers-remove.test.ts, tests/sop/own-sentences.test.ts, tests/sop/plain-text-debt.test.ts, tests/sop/own-sentences.ledger.json, tests/sop/progress-surface.ledger.json, scripts/mutation-equivalents.ledger.json

3 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| F1 | medium | Correctness: when a removal runs the ERP ownership pass, the pass's raw reasons (applied.reasons, or applied.reason on failure) are neither logged nor returned as agentDetail, so they reach no one; this was already true at HEAD (step 2a), but this change rewrote these lines. | PROPOSE FIX | The removal calls logOwnershipReasons after the pass. To avoid an import cycle (remove -> erpCall -> handlers -> remove), the function moved unchanged into its own module, ownershipReasons.ts, and its five importers were updated. Done. |
| F2 | low | Correctness: the raw reason behind a failed Commerce undo (commerceDetach.reason) is never logged on the removal path, unlike the Runtime note this change now logs at line 124. | CONTEST (source src/features/dashboard/handlers/appBuilderComponentRemove.ts, VERIFIED) | A log line was added, but the third review showed the runner already logs this reason to the same logger (appBuilderComponentTeardown.ts, 'Commerce undo failed: <raw>', inside cleanUpBeforeUndeploy), so the line was a duplicate and was removed again. The reason is logged once. |
| F3 | low | Fit: now that GuardableResult has agentDetail?: string, the same field declared again on top of it in SetsOutcome (erpOwnerSetsHandlers.ts:97) and in erpResetHandlers.ts:202 is a verified duplicate one import from the changed type. | PROPOSE FIX | Deleted both extra declarations; the comment above SetsOutcome now points at GuardableResult's field. Done. |
