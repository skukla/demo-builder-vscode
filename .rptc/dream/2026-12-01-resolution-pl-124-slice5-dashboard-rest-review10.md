# Resolution of review pl-124-slice5-dashboard-rest-review10

Date: 2026-12-01
Reviewer: rptc:code-review-agent
Model: opus
Scope: src/features/dashboard/handlers/destinationHandlers.ts, tests/features/dashboard/handlers/destinationHandlers.testUtils.ts, tests/features/dashboard/handlers/destinationHandlers-leavingAdobeProject.test.ts, tests/features/dashboard/handlers/destinationHandlers-payload.test.ts

2 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| F1 | low | Correctness: the not-rolled-back failure sentence always says 'Redeploy it ... it is already set up' even when the cause lists several integrations; this was there before the change and is the same singular/plural slip the accepted 'were' fix addressed. | PROPOSE FIX | Done: 'Redeploy them to try again: they are' when more than one failed; new test with two failures. |
| F2 | low | Correctness: destination wording can still show an id or the word 'undefined' to the SC: 'to' falls back to nextProject.id and is now passed to plainName, and target at line 94 interpolates title ?? name with no fallback; both fallbacks were there before the change. | PROPOSE FIX | Done: both fall back to 'the new Adobe project', never the id or undefined; new test with a nameless destination. |
