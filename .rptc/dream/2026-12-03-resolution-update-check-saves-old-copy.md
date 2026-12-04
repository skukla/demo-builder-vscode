# Resolution of review update-check-saves-old-copy

Date: 2026-12-03
Reviewer: rptc:code-review-agent
Model: opus
Scope: src/features/updates/services/boilerplateCheck.ts, src/features/updates/services/updateSelections.ts, tests/features/updates/services/boilerplateCheck.test.ts, tests/features/updates/services/updateApplyService.testUtils.ts

3 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| F1 | medium | Request: only the boilerplate save was fixed; the integrations half of the same update check still writes an old copy of the project over newer data, and through Check Again can still switch the open project. | PROPOSE FIX | Done: the integrations half saves only its answers, through the same saveOnFreshRead, which never moves the open project, so Check Again can't either. |
| F2 | low | Correctness: foundBaseSaver writes the found base onto the fresh project without checking whether a base was recorded meanwhile, so it can move a newer recorded base back to the starting commit. | PROPOSE FIX | Done: a base recorded while the check looked is left as it is. |
| F3 | low | Fit: the doc comment and a test title say the open project is written on the object its screens hold, which the real state manager does not do. | PROPOSE FIX | Done: the comment and the test title are gone; every project is read fresh the same way. |
