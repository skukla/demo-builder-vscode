# Resolution of review pl-124-slice5-dashboard-rest-review11

Date: 2026-12-01
Reviewer: rptc:code-review-agent
Model: opus
Scope: src/features/dashboard/handlers/destinationHandlers.ts, tests/features/dashboard/handlers/destinationHandlers.testUtils.ts, tests/features/dashboard/handlers/destinationHandlers-leavingAdobeProject.test.ts, tests/features/dashboard/handlers/destinationHandlers-payload.test.ts, src/features/project-creation/handlers/executorEditDestination.ts

3 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| F1 | medium | Request: the fix for item 4 covers only the project half of target, so a workspace with no title and no name still puts 'undefined' in the progress title the SC sees. | PROPOSE FIX | Done: with no workspace name, target is the project words alone ('the new Adobe project' or its name), never 'undefined'. |
| F2 | medium | Request: the Edit flow builds its own target that falls back to the project and workspace ids and passes it into applyDestination's 'Moved to ...' sentence, so ids still reach the SC (there before the change; the same copied rule item 4 targets). | DECLINE | Out of scope for the dashboard step: the label is built in project creation's Edit flow (executorEditDestination.ts), which the plan's later 'everything else' step covers; its tests pin that shape. Named to the owner as the next place to fix. |
| F3 | low | Correctness: no test covers the new project-name fallback in target at destinationHandlers.ts:95; the new test checks only the leave-project dialog, which has its own fallback. | PROPOSE FIX | Done: destinationHandlers-payload.test.ts asserts the progress title 'Changing Destination to the new Adobe project' for a destination with ids only. |
