# Resolution of review eds-112-why-a-library-was-kept

Date: 2026-12-03
Reviewer: rptc:code-review-agent
Model: opus
Scope: src/features/updates/services/updateApplyService.ts, tests/features/updates/services/updateApplyService-apply.test.ts, tests/features/updates/services/updateApplyService-questions.test.ts, tests/features/updates/services/updateApplyService.test.ts, src/features/updates/services/updateApplyResult.ts, src/features/ai/server/applyUpdatesTool.ts

2 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| F1 | low | Request: the sentence for a library left under Ask First says what happened but not why, though it is shown to the SC as the reason nothing was applied. | PROPOSE FIX | Done: with nobody to ask, the sentence says library updates are set to Ask First and nobody was asked. |
| F2 | low | Fit: the change makes the description of outcomeOf's deferredLine parameter false, because no core records only a name any more. | PROPOSE FIX | Done: the comment says the line is for a row that already names the item. |
