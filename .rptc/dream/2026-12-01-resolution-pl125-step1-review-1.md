# Resolution of review pl125-step1-review-1

Date: 2026-12-01
Reviewer: rptc:code-review-agent
Model: opus
Scope: .claude/hooks/rules/31-registry-dir.rule, tests/sop/claude-md-handbook-agreement.test.ts, tests/sop/doc-module-refs.test.ts, tests/sop/handbook-links.test.ts, tests/sop/tooling-registry.test.ts, tests/templates/sharing-a-demo-doc.test.ts, CLAUDE.md, CONTRIBUTING.md, docs/development/handbook.md, docs/systems/sharing-a-demo.md, src/features/projects-dashboard/CLAUDE.md, src/features/sidebar/CLAUDE.md, .claude/skills/ai-context-authoring/SKILL.md, .claude/hooks/rules/36-ai-bundle.rule

7 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| F1 | medium | Correctness: the handbook still says its numbers are checked by handbook-links.test.ts, but this change deleted that check, so the sentence is now false. | PROPOSE FIX | The sentence now says those numbers are dated history and the current totals are written only by the generated conventions index. |
| F2 | low | Correctness: two handbook sentences contradict the new text: line 2135 says the unenforced count is stated, and line 2172 says the page states no count at all while line 2137 still says 'Four layers do'. | PROPOSE FIX | Line 2135 now says an unenforced rule says so in its callout; line 2172 says 'states no convention count'. |
| F3 | low | Correctness: two new comments say typed counts are now banned, but no ban exists until plan step 3 adds no-hand-counts.test.ts. | PROPOSE FIX | Both comments now say the ban is added by PL-125 step 3 (plan path named). |
| F4 | low | Correctness: with the counts gone, the bundle and drop-in name checks only work in one direction, so a deleted bundle or drop-in that is still named in the doc passes. | PROPOSE FIX | Bundles: the comma list after '`WEBVIEW_ENTRIES` in `esbuild.config.js`:' in CLAUDE.md must equal the build config's entries exactly. Drop-ins: the backticked @dropins names in the doc's bullet must equal B2B_DROPINS exactly. Both pass. |
| F5 | low | Correctness: the hook rule quotes CLAUDE.md text that this change removed. | PROPOSE FIX | 36-ai-bundle.rule now quotes the current CLAUDE.md wording; the handbook convention (and the regenerated conventions index) say 'lives in several seams' too, so CLAUDE.md and the handbook agree. |
| F6 | low | Fit: the sidebar guide points at 'the number in the sentence above', but the sentence directly above is the 524px example, and that typed 524 is not checked in the doc. | PROPOSE FIX | The typed 524px example is dropped (the test keeps it as its own control); the guide now names the 'The …px threshold is DERIVED' sentence, which the same test holds to the stylesheet. |
| F7 | low | Fit: a doc-module-refs group title and its sidebar check label still talk about counts, but the group no longer checks any count. | PROPOSE FIX | Group retitled 'what a directory guide derives still holds against its own source'; the CONTROL now reads 'both sidebar zones parse and each has a tile'. |
