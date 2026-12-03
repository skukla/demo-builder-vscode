# Resolution of review update-check-saves-old-copy-fixes

Date: 2026-12-03
Reviewer: rptc:code-review-agent
Model: opus
Scope: src/core/state/workingProjectStateManager.ts, src/features/dashboard/handlers/integrationUpdateHandlers.ts, src/features/updates/services/boilerplateCheck.ts, src/features/updates/services/updateSelections.ts, tests/core/state/workingProjectStateManager.test.ts, tests/features/dashboard/handlers/integrationUpdateHandlers.test.ts, tests/features/updates/services/boilerplateCheck.test.ts

2 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| F1 | low | Correctness: saveOnFreshRead's load, change and save are not one locked step, so the integrations check and the boilerplate check, which run at the same time on the same projects, can each load the project before the other writes and the later write drops the other's answer. | PROPOSE FIX | Done: saveOnFreshRead calls run one at a time, read and save together, with a test that two at once keep both changes. |
| F2 | low | Correctness: copyUpdateAnswers says it skips an integration deployed meanwhile but compares only deployedCommit, so a redeploy of the same commit that finishes during the check gets its cleared updateAvailable written back until the next check. | PROPOSE FIX | Done: when it was last deployed is compared too, with a test for a redeploy of the same commit. |
