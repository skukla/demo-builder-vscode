# Resolution of review auth-handlers-split

Date: 2026-12-11
Reviewer: rptc:code-review-agent
Model: opus
Scope: src/features/authentication/handlers/authenticationHandlers.ts, src/features/authentication/handlers/checkAuthHandler.ts, src/features/project-creation/handlers/addIntegrationFlowHandlers.ts, tests/features/authentication/handlers/checkAuthHandler.test.ts, tests/features/authentication/handlers/authenticationHandlers-messages.test.ts, tests/sop/architecture-rules.exemptions.json, tests/sop/logger-wording-assertions.ledger.json, tests/sop/own-sentences.ledger.json, scripts/mutation-equivalents.ledger.json

4 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| F1 | medium | Request: the routine's mutation step was skipped, so the new checkAuthHandler.ts has no baseline row and the authenticationHandlers.ts row still describes the file before the split. | DECLINE | The owner paused all mutation work on 2026-12-11, so no Stryker run is started. The skipped measurement is named in the commit message and on EDS-8's needs-a-check list, so the next mutation run adds the checkAuthHandler.ts row and re-measures authenticationHandlers.ts. |
| F2 | low | Request: only part of the required checks ran; the routine asks for full jest, whole-repo lint and compile, and the enforcers for two edited ledgers were not run. | DECLINE | Not a defect in the change: the pipeline runs the full checks (full jest, both typecheckers, whole-repo lint, compile) once, after this review is filed. They run next, before the commit. |
| F3 | low | Fit: the remaining authenticationHandlers.ts ledger rows give reasons that no longer match the file after the split. | PROPOSE FIX | Fixed with the ledger tool (set): entry 34's reason now names the one remaining inspectToken read and says the no-service test moved with check-auth; entry 37's decision says 'the log'. |
| F4 | low | Fit: the mutation ledger rows were edited by hand instead of with the ledger tool, which breaks the file's format. | PROPOSE FIX | Fixed with the ledger tool (set): the decisions of entries 33, 36 and 37 rewritten without the dash, so the diff now carries no literal em dash. |
