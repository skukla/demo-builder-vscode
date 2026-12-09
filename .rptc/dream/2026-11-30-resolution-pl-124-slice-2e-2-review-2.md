# Resolution of review pl-124-slice-2e-2-review-2

Date: 2026-11-30
Reviewer: rptc:code-review-agent
Model: opus
Scope: src/features/authentication/handlers/projectHandlers.ts, tests/features/authentication/plainWordsSurvive.test.ts, src/features/lifecycle/services/projectResetMesh.ts, src/features/authentication/services/authenticationErrors.ts, src/features/authentication/handlers/consoleCreateGate.ts, src/features/authentication/handlers/deleteAdobeProjectHandler.ts, src/features/authentication/handlers/renameAdobeProjectHandler.ts, src/core/logging/errorLogger.ts, tests/features/ai/plainWordsSurvive.test.ts, src/core/utils/failureSentence.ts, .rptc/plans/plain-words-completion/overview.md

4 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| F1 | low | Request: the select-project send-failure error now carries a sentence of ours, but the door's catch still sends the raw message (holding the sendError text) as details, so that sentence's words did not change on screen. | PROPOSE FIX | Fixed: the select-project catch pushes plainOf(error) when the failure carries a sentence of ours, else the message as before (the raw words are logged on the line above); the plan says the request's own reply still carries the message (slice 3). |
| F2 | low | Correctness: the unmarked unreachable-source branch of redeployWarning and redeployError, where the full-stop fix landed, is exercised by no test. | PROPOSE FIX | Fixed: a meshContext case drives an unreachable GraphQL source through the redeploy and checks the exact warning (one full stop) and the early answer. |
| F3 | low | Correctness: the get-projects tests check only the returned error, not the 'get-projects' push the picker actually reads. | PROPOSE FIX | Fixed: both get-projects tests also check the 'get-projects' push the picker reads. |
| F4 | low | Fit: `rawBehind(error as PlainError)` casts at a call boundary for no reason, since AdobeOrgMismatchError now extends PlainError. | PROPOSE FIX | Fixed: the cast is gone. |
