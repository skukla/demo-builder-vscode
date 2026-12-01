# Resolution of review pl125-batch-i-third-review

Date: 2026-12-01
Reviewer: rptc:code-review-agent
Model: opus
Scope: tests/features/eds/handlers/edsHandlers-githubAuth.test.ts, tests/features/eds/ui/hooks/useGitHubAuth.test.tsx, tests/features/data-installer/integrationPoints.test.ts, tests/features/project-creation/services/aiBundle/skillsWriter.toolGating.test.ts, tests/features/components/services/componentManager.testUtils.ts, tests/sop/toolboxTools.ts

3 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| F1 | low | Request: the header still types the family's suite count three more times. | PROPOSE FIX | All reworded ("every suite", "every test", "a declaration per suite", "the fakes"). |
| F2 | low | Request: a test title still carries a count. | PROPOSE FIX | Now "unsubscribes from every push on unmount". The in-body comments ("The three pushes" and similar) are left: the scanner does not flag them and batch (i) is titles and headers. |
| F3 | low | Correctness: the new Covers list omits the OAuth-flow and OAuth-error tests. | PROPOSE FIX | Added "The sign-in flow and its error". |
