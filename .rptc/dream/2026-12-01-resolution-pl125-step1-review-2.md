# Resolution of review pl125-step1-review-2

Date: 2026-12-01
Reviewer: rptc:code-review-agent
Model: opus
Scope: .claude/hooks/rules/31-registry-dir.rule, .claude/hooks/rules/36-ai-bundle.rule, tests/sop/claude-md-handbook-agreement.test.ts, tests/sop/doc-module-refs.test.ts, tests/sop/handbook-links.test.ts, tests/sop/tooling-registry.test.ts, tests/templates/sharing-a-demo-doc.test.ts, CLAUDE.md, CONTRIBUTING.md, docs/development/handbook.md, docs/development/conventions.md, docs/systems/sharing-a-demo.md, src/features/projects-dashboard/CLAUDE.md, src/features/sidebar/CLAUDE.md, .claude/skills/ai-context-authoring/SKILL.md

6 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| F1 | medium | Correctness: the new heading 'one registry, every cadence' is false, because the registry's on-demand cadence has no row in the table it heads. | PROPOSE FIX | Heading is now 'one registry, one table', as the inventory recommended. |
| F2 | low | Fit: the change rewrote 'four seams' as 'several seams' in CLAUDE.md, the handbook and this rule's quote, but the same rule file and three other places still say four, so the seam count is now worded two ways. | PROPOSE FIX | 36-ai-bundle.rule lines 1 and 31, the skill's Discipline 2 heading and CLAUDE.md:220 now say the gate seams without a number. 36-ai-bundle.proof.sh's 4 counts seam names found in code, not prose; left for step 3/4(g). |
| F3 | low | Correctness: the control test's title and comment say 524px is the guide's own worked example, but the guide no longer contains that figure. | PROPOSE FIX | The CONTROL now says its values are the test's own fixed values (600px for 2+5 tiles, 672px for 2+6, recorded before the table left the guide) and also asserts the padding is read. |
| F4 | low | Fit: the new header comment says every remaining check compares a list against its source in both directions, but the seam check is one-way against a hard-coded array. | PROPOSE FIX | Header now says bundles and areas are checked both ways and the seam names (a hand-kept list) one way only. |
| F5 | low | Correctness: 'Everything else on this page has something that fails the build' contradicts the new line 2146 and the generated totals; this was there before the change, which put the two sentences next to each other. | PROPOSE FIX | Sentence now reads: every convention that does not say Not enforced has something that fails the build. |
| F6 | low | Correctness: the guide says utilities.css points at it for the arithmetic, but the breakpoint rule lives in sidebar.css and utilities.css has no such pointer; this was there before the change, beside the new paragraph that names sidebar.css. | PROPOSE FIX | Guide now says the rule is in sidebar.css and the arithmetic lives here. The reviewer's context note was right too: sidebar.css pads .sidebar-view 20px + 16px = 36, not the formula's 32; the formula now says padding (.sidebar-view top + bottom) and the test reads both values from the sheet, giving 600px for today's tiles (the old table's measured figure). |
