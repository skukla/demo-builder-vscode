# Resolution of review loop-ai97-2

Date: 2026-12-09
Reviewer: rptc:code-review-agent
Model: opus
Scope: src/features/ai/server/createProjectTool.ts, src/features/ai/server/createProjectInputs.ts, tests/features/ai/server/createProjectTool-validation.test.ts, tests/features/ai/server/createProjectTool-accsOrg.test.ts, tests/features/ai/server/createProjectTool-storeList.test.ts, tests/features/ai/server/copyProjectTool.test.ts, tests/features/ai/server/createProjectFromFileTool.test.ts, tests/sop/own-sentences.ledger.json, tests/sop/own-sentences.test.ts, scripts/mutation-equivalents.ledger.json

3 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| F1 | low | Correctness: the tool's organization check is stricter than the creation's for a deploying ACCS creation. | PROPOSE FIX | Organization named only for a shipped package; added demos and links left to the creation. Tested. |
| F2 | low | Correctness: a signed-out caller is told to pick an organization instead of to sign in. | PROPOSE FIX | Named only when signed in. Tested. |
| F3 | low | Correctness: the creation's no-session-organization refusal has no test reaching it. | PROPOSE FIX | runProjectCreation test for the creation's own refusal. |
