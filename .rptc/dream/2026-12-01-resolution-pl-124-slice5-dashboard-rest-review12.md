# Resolution of review pl-124-slice5-dashboard-rest-review12

Date: 2026-12-01
Reviewer: rptc:code-review-agent
Model: opus
Scope: src/features/dashboard/handlers/destinationHandlers.ts, tests/features/dashboard/handlers/destinationHandlers.testUtils.ts, tests/features/dashboard/handlers/destinationHandlers-leavingAdobeProject.test.ts, tests/features/dashboard/handlers/destinationHandlers-payload.test.ts, tests/sop/progress-surface.ledger.json

2 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| F1 | low | Fit: when the destination project has no title or name, the progress-window title reads 'Changing Destination to the new Adobe project', a lowercase phrase inside a title that Words on screen wants in Title Case. | DECLINE | The title's own words ('Changing Destination to') are Title Case; what follows is the destination value, which stands where a project's own name goes and is shown as given, like 'New Project, Production'. The phrase is also the same words the move's failure sentences use, which are sentences. |
| F2 | low | Fit: the fallback wording 'the new Adobe project' is now written in two places in this file, and the planned Edit-flow label would add a third. | DECLINE | Two copies; the repo's rule of three shares it at the third, which the Edit flow's label would be when its step lands. |
