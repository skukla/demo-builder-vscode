# Resolution of review stronger-tests-batch-9

Date: 2026-12-06
Reviewer: rptc:code-review-agent
Model: opus
Scope: tests/features/data-installer/ui/components/DatapackCard.test.tsx, tests/features/data-installer/ui/components/DatapackCard-marks.test.tsx, tests/features/data-installer/ui/components/DatapackCard.testUtils.tsx, tests/features/ai/server/validateSelectionTool.test.ts, tests/features/eds/handlers/storeStructureHandler.test.ts, tests/features/project-creation/ui/steps/commerceSections-datapackTarget.test.ts, tests/features/components/services/commerceCredentialStore.test.ts

2 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| F1 | low | Correctness: the test titled 'draws a focusable amber mark' never checks the amber colour, so a change to the StatusDot variant would survive. | PROPOSE FIX | Added expect(mark.querySelector('.status-dot')).toHaveAttribute('data-variant', 'warning'); suite passes. |
| F2 | low | Correctness: the comment says the mark shows its words on hover, but only the aria-label is checked, so emptying the tooltip text would survive. | PROPOSE FIX | Added expect(mark.parentElement).toHaveTextContent(NEWER), reading the tooltip text the mock draws beside the button; suite passes. |
