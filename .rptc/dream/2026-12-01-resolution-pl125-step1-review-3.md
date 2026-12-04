# Resolution of review pl125-step1-review-3

Date: 2026-12-01
Reviewer: rptc:code-review-agent
Model: opus
Scope: .claude/hooks/rules/31-registry-dir.rule, .claude/hooks/rules/36-ai-bundle.rule, tests/sop/claude-md-handbook-agreement.test.ts, tests/sop/doc-module-refs.test.ts, tests/sop/handbook-links.test.ts, tests/sop/tooling-registry.test.ts, tests/templates/sharing-a-demo-doc.test.ts, CLAUDE.md, CONTRIBUTING.md, docs/development/handbook.md, docs/development/conventions.md, docs/systems/sharing-a-demo.md, src/features/projects-dashboard/CLAUDE.md, src/features/sidebar/CLAUDE.md, .claude/skills/ai-context-authoring/SKILL.md

3 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| F1 | low | Correctness: the new header says the area list is checked against its source in both directions, but the doc side only checks that CLAUDE.md contains each id, so a doc naming an extra area passes. | PROPOSE FIX | Header now states it exactly: bundles both ways; area ids pinned exactly at the source with the doc required to name each (one way); seam names one way. |
| F2 | low | Correctness: CLAUDE.md still describes a 'Sample Data' area, which contradicts the glossary, and the area check cannot catch it; this was there before the change. | PROPOSE FIX | '/Sample Data' dropped from the area rail sentence in CLAUDE.md. |
| F3 | low | Fit: the sidebar guide types the 640px breakpoint a second time, nothing checks it, and the new update instructions leave it out, so raising the breakpoint as told leaves this line wrong. | PROPOSE FIX | Line 100 no longer types the pixel figure: 'Below the breakpoint (the @media (max-height: …) rule in sidebar.css) they wrap two per row.' |
