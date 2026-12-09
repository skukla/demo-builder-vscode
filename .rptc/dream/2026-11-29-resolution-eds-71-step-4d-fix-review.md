# Resolution of review eds-71-step-4d-fix-review

Date: 2026-11-29
Reviewer: rptc:code-review-agent
Model: opus
Scope: src/mcp/blocksNeedingExamples.ts, tests/features/ai/mcpServer-blocksNeedingExamples.test.ts, src/features/eds/services/blockLibrary/storefrontBlockLibrary.ts, tests/features/eds/services/blockLibrary/storefrontBlockLibrary.test.ts, src/features/project-creation/templates/skills/draft-block-examples.md, tests/features/project-creation/services/aiBundle/skillsWriter.test.ts, src/core/constants.ts, tests/core/constants.test.ts

2 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| F1 | low | Correctness: the new build test cannot catch removal of the C3 filter at repoBlockIds, because the two things it checks are each also filtered elsewhere, and it never checks the library-site probes C3 was meant to skip. | PROPOSE FIX | The test gives Isle5 the left-out blocks and asserts no library-site read for them, with tabs read as the positive control. Removing the repoBlockIds filter now fails it (control run: 1 failed). |
| F2 | low | Fit: the notInPalette filter runs three times on one call path; only the Adobe-id part of the allIds filter adds anything. | PROPOSE FIX | Adobe's ids are filtered once where they are read; the second filter on allIds is gone. The builder keeps its own filter as a guard for direct callers. |
