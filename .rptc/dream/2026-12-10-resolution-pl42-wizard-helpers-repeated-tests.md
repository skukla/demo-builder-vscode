# Resolution of review pl42-wizard-helpers-repeated-tests

Date: 2026-12-10
Reviewer: rptc:code-review-agent
Model: opus
Scope: tests/features/project-creation/ui/wizard/wizardHelpers-libraries.test.ts, tests/features/project-creation/ui/wizard/wizardHelpers-navigation.test.ts, src/features/project-creation/ui/wizard/wizardHelpers.ts, .rptc/backlog/2026-09-04-redundant-test-read.md

1 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| F1 | low | Request: the deleted 'handles edge cases correctly' test was a 'should NOT' regression pin (last step stays Continue, not Create) that no kept test repeats, and PL-42 says to keep such pins. | PROPOSE FIX | Fixed: the id-driven test in wizardHelpers-navigation.test.ts now also asserts the last step (10 of 11, no step id) stays Continue. A planted last-step index rule returning 'Create' is caught by it. |
