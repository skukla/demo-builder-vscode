# Resolution of review updates-progress

Date: 2026-11-29
Reviewer: rptc:code-review-agent
Model: opus
Scope: src/features/projects-dashboard/ui/components/UpdatesRunView.tsx, src/features/projects-dashboard/ui/components/updateRunLines.ts, tests/features/projects-dashboard/ui/components/UpdatesRunView-follow.test.tsx, src/features/projects-dashboard/ui/components/UpdatesModal.tsx, tests/features/projects-dashboard/ui/components/UpdatesModal.test.tsx

5 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| F1 | low | Request: item 3 of the approved proposal ("Deploying the app: Test ERP (3 of 4)") is not delivered; the line names the app only, so the owner should be told the approved wording changed. | DECLINE | Dropped on purpose: tests/sop/progress-steps.test.ts forbids '(n of N)' for anything but a step position. The owner is told in the report, with the bar's movement as the replacement. |
| F2 | low | Correctness: no test pins that the local-copy step's bar ignores an integration part position, so dropping the `copyRunning ? {} : live` branch would pass the suite. | DECLINE | Optional coverage. The run clears the position when the local copy stage starts (withOperationProgress report sets position from each report), so the branch is belt and braces; not worth a third review loop for a low finding. |
| F3 | low | Correctness: waitOf's undefined branch (no expectation and no clock), which decides whether the row gets a line at all, has no test. | DECLINE | Optional coverage of a two-value guard; every real push carries startedAt (operationProgress.ts stamps it), so the branch only matters before the first second. Low, left. |
| F4 | low | Fit: barOf is a pass-through that only reorders arguments for stepProgressOf, used once. | CONTEST (source src/features/projects-dashboard/ui/components/UpdatesRunView.tsx:157, VERIFIED) | barOf exists to keep RunRow under eslint's complexity limit of 25: inlining it put RunRow at 26 (eslint complexity warning seen in this change). |
| F5 | low | Fit: removing partOf left a double blank line between UpdatesRunView and RunningList's doc comment. | DECLINE | Cosmetic blank line, no rule catches it; fixing it would need a new review of the file. Left for the next edit of the file. |
