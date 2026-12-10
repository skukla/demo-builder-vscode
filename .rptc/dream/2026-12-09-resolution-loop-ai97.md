# Resolution of review loop-ai97

Date: 2026-12-09
Reviewer: rptc:code-review-agent
Model: opus
Scope: src/features/ai/server/createProjectTool.ts, src/features/ai/server/createProjectInputs.ts, tests/features/ai/server/createProjectTool-validation.test.ts, tests/sop/own-sentences.ledger.json, scripts/mutation-equivalents.ledger.json

5 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| F1 | medium | Request: the combined list covers three of the item's four refusals; the Adobe organization one is still separate. | PROPOSE FIX | The organization joins the list for an ACCS stack (refined after the second review: signed in, shipped package). |
| F2 | low | Request: the optional schema-description part was not done. | PROPOSE FIX | The stack description names each stack's inputs. |
| F3 | low | Correctness: the in-creation EDS and endpoint checks are no longer reached by any test. | PROPOSE FIX | createEds uses the same rule; two runProjectCreation tests reach it. |
| F4 | low | Correctness: the link branch of mayCarryEndpoint has no test. | PROPOSE FIX | Link test added; a planted removal was caught. |
| F5 | low | Fit: the required-input rules are decided both at the door and in the shared creation path. | PROPOSE FIX | One module holds the rule and the sentence; the door and createEds both call it. |
