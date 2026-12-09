# Resolution of review eds-112-confirmed-library-update

Date: 2026-12-03
Reviewer: rptc:code-review-agent
Model: opus
Scope: src/features/ai/server/agentAlertCopy.ts, src/features/ai/server/applyUpdatesTool.ts, src/features/updates/services/updateApplyService.ts, tests/features/updates/services/updateApplyService-apply.test.ts, tests/features/updates/services/updateApplyService.test.ts, docs/systems/custom-block-libraries.md

2 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| F1 | medium | Correctness: With demoBuilder.ai.requireAgentConsent off, an agent's apply_updates now replaces library blocks under Ask First although no person was asked, which goes beyond the owner's answer about a call the SC confirms in VS Code. | PROPOSE FIX | Done: the tool says whether VS Code asks before an agent changes anything; with that off, a library under Ask First is kept and named. |
| F2 | low | Fit: Three comments on the contracts this change altered still state the removed rule that a library under Ask First is kept when there is nobody to ask. | PROPOSE FIX | Done: the three comments say the new rule. |
