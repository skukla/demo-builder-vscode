# Resolution of review pl125-batch-j-review

Date: 2026-12-01
Reviewer: rptc:code-review-agent
Model: opus
Scope: docs/development/handbook.md, src/core/constants.ts, src/features/ai/aiSetupVerifier.ts, src/features/ai/server/handoff.ts, src/features/ai/server/mcpToolResult.ts, src/features/ai/server/toolNarration.ts, src/features/dashboard/ui/components/AiSkillsList.tsx, src/features/dashboard/ui/styles/ai.css, src/features/project-creation/services/aiBundle/claudeSettingsWriter.ts, src/features/project-creation/services/aiBundle/skillsWriter.ts, src/types/ai.ts, tests/sop/no-hand-counts.test.ts, tests/sop/tooling-registry.test.ts, .rptc/CLAUDE.md

5 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| F1 | medium | Request: handbook section 6 still types counts the scanner cannot see (666, 502, 738). | PROPOSE FIX | All three dropped: "the entries in its ledger", "a per-provider formatter", "These modules own the surfaces". |
| F2 | medium | Correctness: removing "20" left a sentence with no main verb. | PROPOSE FIX | Now "The other sites that predate the router are ledgered with the reason ...". |
| F3 | low | Correctness: "that many build failures" points back to no number. | PROPOSE FIX | Now "a rule arriving as a wall of build failures". |
| F4 | low | Correctness: the scanRepo docstring still refers to rebuilding the deleted ledger (lines the change did not touch). | PROPOSE FIX | Now "The whole-repo suite and its control share this". |
| F5 | low | Fit: dropping "two" makes the v17 note read as if every skill made the claim. | PROPOSE FIX | The note now names the two skills, read from commit c8a385c7f: scrape-reference-site and connect-authenticated-site. |
