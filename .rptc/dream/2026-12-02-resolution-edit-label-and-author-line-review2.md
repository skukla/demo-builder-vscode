# Resolution of review edit-label-and-author-line-review2

Date: 2026-12-02
Reviewer: rptc:code-review-agent
Model: opus
Scope: .rptc/plans/evaluation-mode/battery/run.mjs, src/features/dashboard/ui/integrationsSurface/useIntegrationsScreenActions.ts, tests/features/dashboard/ui/integrationsSurface/useIntegrationsScreenActions.test.ts

2 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| F1 | low | Correctness: restoreMemory compares only top-level file names, so a run that edits an existing note such as MEMORY.md is restored without being reported; this was there before the change. | PROPOSE FIX | Done: names and texts are compared. Run against a throwaway home folder: no notes, a new note and an edited note each answer right. |
| F2 | low | Correctness: memoryDirOf replaces only '/' and '.', but Claude Code replaces every character that is not a letter or digit, so a home path with an underscore or space makes the guard look at a folder that does not exist and silently protect nothing. | PROPOSE FIX | Done: every character that is not a letter or digit becomes '-'. |
