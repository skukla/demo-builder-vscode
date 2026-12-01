# Resolution of review pl125-batch-f-review

Date: 2026-12-01
Reviewer: rptc:code-review-agent
Model: opus
Scope: .claude/skills/adobe-docs-lookup/SKILL.md, .claude/skills/agent-gap-scan/SKILL.md, .claude/skills/ai-bundle-coherence/SKILL.md, .claude/skills/ai-context-authoring/SKILL.md, .claude/skills/ai-coverage-scan/SKILL.md, .claude/skills/architecture-duplication-scan/SKILL.md, .claude/skills/call-path-audit/SKILL.md, .claude/skills/code-duplication-scan/SKILL.md, .claude/skills/codebase-sweep/SKILL.md, .claude/skills/cut-release/SKILL.md, .claude/skills/dead-code-scan/scan.sh, .claude/skills/dead-mock-scan/SKILL.md, .claude/skills/decompose-god-file/SKILL.md, .claude/skills/mcp-live-probe/SKILL.md, .claude/skills/mcp-tool-authoring/SKILL.md, .claude/skills/mutation-test-pilot/SKILL.md, .claude/skills/rptc-hygiene-scan/SKILL.md, .claude/skills/spectrum-webview-ui/SKILL.md, .claude/skills/test-divergence-scan/SKILL.md, .claude/skills/test-strategy-scan/SKILL.md, .claude/skills/tool-verdicts/SKILL.md, .claude/skills/webview-test-authoring/SKILL.md, .claude/skills/webview-visual-baseline/SKILL.md, .claude/skills/webview-visual-baseline/capture-interactions.js, .claude/skills/webview-visual-baseline/capture.js, docs/architecture/adr/018-css-architecture.md, docs/architecture/adr/README.md, tests/sop/hand-counts.ledger.json

7 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| F1 | medium | Request: the verdict table keeps undated present-tense hand counts, and the file's ledger row was removed so the enforcer now treats it as clean. | PROPOSE FIX | The table's counts are dated: 'The counts in the Why column were measured on 2026-08-30; run the scan for today's.' (date from git blame). |
| F2 | medium | Request: the sweep table's Sites column of undated hand counts was left in a file this change edited. | PROPOSE FIX | The table now says its Sites column is what each row's audit found on the date of that audit, and that tests/templates/spine-chokepoints.test.ts holds the live allowlists. Dropping the column would lose each row's audit evidence. |
| F3 | low | Request: 'The 11 current survivors' is a present-tense count under an undated heading. | PROPOSE FIX | Now 'The 11 survivors on 2026-08-30' (git blame). |
| F4 | medium | Correctness: the rewritten status and ratification text point to a section that no longer exists (there before, kept by the rewrite). | PROPOSE FIX | Both sentences now name the 'SUPERSEDED 2026-09-08 — the migration measurement was wrong' section that replaced the old evidence bar. |
| F5 | medium | Correctness: 'Roughly a day of work closes it, and that work is phase 4's step 0 regardless.' reads as open work after a paragraph saying the migration ran. | PROPOSE FIX | Now 'On 2026-08-29 roughly a day of work was expected to close it, as phase 4's step 0.' |
| F6 | low | Fit: 'the footgun no tool catches' and 'Nor will the compiler' contradict root CLAUDE.md (there before, in the edited paragraph). | PROPOSE FIX | Heading now 'the footgun lint cannot catch', and the paragraph says the type checker follows the call to the hook's declaration, which is how tests/sop/stable-hook-arguments.test.ts catches it. |
| F7 | low | Fit: the generated index cuts ADR-018's new status off mid-phrase because the generator takes only the first line. | PROPOSE FIX | ADR-018's status is now one line, so the regenerated index shows it whole. ADR-025's existing wrap is outside this change. |
