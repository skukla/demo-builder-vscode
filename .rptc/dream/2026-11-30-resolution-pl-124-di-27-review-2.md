# Resolution of review pl-124-di-27-review-2

Date: 2026-11-30
Reviewer: rptc:code-review-agent
Model: opus
Scope: src/features/project-creation/handlers/creationPause.ts, tests/features/project-creation/handlers/creationPause.test.ts, src/features/data-installer/services/installFailure.ts, docs/systems/mcp-server.md, src/features/ai/server/createProjectTool.ts, src/features/ai/server/continueProjectCreationTool.ts, tests/features/project-creation/handlers/executorDatapackPhase.test.ts, tests/sop/own-sentences.test.ts, src/core/state/config/manifest.schema.json

7 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| F1 | medium | Request: fix F5 says the timeout test asserts exactly, but it still uses a negative matcher that excludes one string and accepts any other value. | PROPOSE FIX | The timeout test now asserts reason 'No answer came in time.' exactly. |
| F2 | low | Correctness: the negative matchers at lines 188, 265 and 428 also pass when the plain sentence is missing, so they do not protect shown or the step line. | PROPOSE FIX | The three now use a positive matcher (PLAIN_NOT_RAW: a non-empty string with no route or status), which fails on a missing value. |
| F3 | low | Correctness: failureFrom treats an empty raw reason as absent for shown but keeps it as reason, so a blank error message is stored as reason '' and answered as agentDetail ''. | PROPOSE FIX | failureFrom treats a blank raw reason as none for both fields. |
| F4 | low | Correctness: the new comment says Fix with AI gets the run's own words 'when there are any', but a step that throws a PlainError has raw words (logged at line 132 via rawBehind) that never reach Fix with AI or the agent's pause; the gap was there before this change. | PROPOSE FIX | stepFailureOfError now sets agentDetail from a PlainError's rawBehind, so a thrown failure's raw words reach the log, Fix with AI and the agent as a reported one's do; untilDone logs agentDetail only. The comment says 'when the failure carries them'. |
| F5 | low | Fit: new lines exceed the repo's 100-character print width (creationPause.ts:132 and 198, installFailure.ts:61 and 170). | PROPOSE FIX | The new long lines are wrapped (failureFrom signature, installFailedOf, the log line, stepFailureOf, two comments). creationPause.ts lines 108 and 235 were over 100 before this change and are left. |
| F6 | low | Fit: the new agentDetail test sits under 'untilDone under an agent' but runs with a wizard panel open, so the agent-only path is never run with agentDetail, and the log test at line 288 sits under the 'caught' group without using caught. | PROPOSE FIX | The agentDetail test now runs with no panel (a true agent run) and still asserts the screen's pause carries no agentDetail. The log test stays in the caught group, next to the PlainError log test it mirrors. |
| F7 | low | Fit: the generated PlainText definition says it is 'Made only by the functions in this module.', which names no module inside a project-manifest schema. | PROPOSE FIX | The PlainText comment names src/core/utils/plainText.ts, and the schema is regenerated. |
