# Resolution of review wizard-failures-nobody-sees

Date: 2026-12-03
Reviewer: rptc:code-review-agent
Model: opus
Scope: scripts/mutation-equivalents.ledger.json, src/core/communication/webviewCommunicationManager.ts, src/features/authentication/handlers/projectHandlers.ts, src/features/authentication/handlers/workspaceHandlers.ts, src/features/prerequisites/handlers/continueHandler.ts, src/features/prerequisites/ui/steps/PrerequisitesStep.tsx, src/features/prerequisites/ui/steps/hooks/usePrerequisiteState.ts, src/features/project-creation/ui/wizard/WizardContainer.tsx, src/features/project-creation/ui/wizard/hooks/useWizardNavigation.ts, src/features/project-creation/ui/wizard/wizardFooter.tsx, tests/core/communication/requestTimeouts.test.ts, tests/features/authentication/plainWordsSurvive.test.ts, tests/features/prerequisites/ui/steps/PrerequisitesStep-checkStopped.test.tsx, tests/features/prerequisites/ui/steps/PrerequisitesStep-checking.test.tsx, tests/features/prerequisites/ui/steps/PrerequisitesStep-decisions-rows.test.tsx, tests/features/prerequisites/ui/steps/PrerequisitesStep-recheck.test.tsx, tests/features/prerequisites/ui/steps/PrerequisitesStep.testUtils.tsx, tests/features/project-creation/ui/wizard/hooks/useWizardNavigation-refusal.test.tsx, tests/features/project-creation/ui/wizard/wizardFooter.test.tsx, tests/sop/own-sentences.ledger.json

2 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| F1 | medium | Correctness: when the check that follows an install stops, the new notice can say "Click Recheck to try again." while Recheck is disabled, because endStoppedCheck never clears installingIndex. | PROPOSE FIX | The buttons come back on when the extension says the install is over, whatever the row says; the test now presses Install first and expects Recheck to work. |
| F2 | medium | Correctness: a failed or unverified install leaves Recheck and every Install button disabled, although the handler's sentences tell the SC to click Recheck. | DECLINE | There before this change; filed as its own item. |
