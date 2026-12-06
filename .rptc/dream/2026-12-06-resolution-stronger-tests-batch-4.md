# Resolution of review stronger-tests-batch-4

Date: 2026-12-06
Reviewer: rptc:code-review-agent
Model: opus
Scope: tests/features/dashboard/ui/configure/ConfigureScreen-defaults.test.tsx, tests/features/dashboard/ui/aiSurface/AiOverviewScreen-prompts.test.tsx, tests/features/dashboard/ui/integrationsSurface/IntegrationsScreen.testUtils.tsx, tests/features/dashboard/ui/integrationsSurface/IntegrationsScreen-setupGuide.test.tsx, tests/features/dashboard/ui/integrationsSurface/IntegrationsScreen-addCard.test.tsx, tests/features/dashboard/ui/integrationsSurface/useIntegrationsScreenActions.test.ts, tests/features/dashboard/ui/integrationsSurface/useIntegrationCards.test.ts, tests/features/dashboard/ui/configure/hooks/useConfigureFieldRow.test.ts

2 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| F1 | low | Request: the setup-guide suite claims to pin the screen's guide-to-progress-window wiring but leaves the 'no Open demo setup while away' decision untested, because the OperationProgressModal stub never surfaces `next`. | PROPOSE FIX | The stub surfaces next as data-next; the setup-guide suite uses a card with open setup steps and asserts the guide-opened run offers no Open Demo Setup, with an Add-opened control that does. Checked by hand that the test fails when the line always passes setupNextStep. |
| F2 | low | Request: the new 'no org' hook test repeats a check an existing suite already makes, which the brief says not to do. | PROPOSE FIX | Kept with a comment: the hook's mutation run counts only useConfigureFieldRow*.test.* suites (scripts/moduleSuites.mjs), so the screen suite does not kill that mutant. |
