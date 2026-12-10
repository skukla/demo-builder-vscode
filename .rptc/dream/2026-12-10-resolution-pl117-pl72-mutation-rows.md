# Resolution of review pl117-pl72-mutation-rows

Date: 2026-12-10
Reviewer: rptc:code-review-agent
Model: opus
Scope: tests/features/ai/server/mcpToolResult.test.ts, tests/features/projects-dashboard/ui/hooks/useProjectSelectHandlers.test.tsx, tests/features/project-creation/services/aiBundle/agentsMdSections.test.ts, reports/mutation/baseline.json, scripts/mutation-equivalents.ledger.json, stryker.config.json, stryker.focus.config.json, stryker.pl22.config.json, tests/sop/test-family-setup.ledger.json

2 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| F1 | low | Fit: the replacement _note records only the agentsMdSections measurement, though this change writes rows for three modules. | PROPOSE FIX | Accepted. The _note now names all three modules with their scores: agentsMdSections.ts 77.33%, useProjectSelectHandlers.ts 100%, mcpToolResult.ts 89.55%. |
| F2 | low | Fit: the new suite asserts the failure flag on asText even though its header and the adjudicated ledger reason say the failureFlag suite owns that. | PROPOSE FIX | Accepted by fixing the header rather than dropping the assertion: that test's point is that a flagged result keeps the same text, which needs the flag in the expected object. The header now says the failureFlag suite owns which answers are flagged, and a flagged result appears here only to show it keeps its text. |
