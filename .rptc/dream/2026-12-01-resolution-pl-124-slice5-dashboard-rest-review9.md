# Resolution of review pl-124-slice5-dashboard-rest-review9

Date: 2026-12-01
Reviewer: rptc:code-review-agent
Model: opus
Scope: tests/features/dashboard/handlers/destinationHandlers.testUtils.ts, tests/features/dashboard/handlers/destinationHandlers-leavingAdobeProject.test.ts

3 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| F1 | low | Correctness: the SC-facing rollback sentence uses 'were' after a single name ('Demo ERP did reach it and were left in place.'), and the new test at tests/features/dashboard/handlers/destinationHandlers-leavingAdobeProject.test.ts:131 now pins that grammar; the defect was there before the change. | PROPOSE FIX | Done: the sentence now reads '<names> reached the new destination and stayed there.', right for one name or several; both tests updated. |
| F2 | low | Correctness: in the rollback sentence, 'it' directly follows 'the previous destination, which is unchanged', so it reads as the previous destination when it means the new one; the new test pins this wording, and the defect was there before the change. | PROPOSE FIX | Done by the same rewording: 'the new destination' replaces the ambiguous 'it'. |
| F3 | low | Fit: the change adds `name` to a hand-written component type instead of the real AppBuilderComponentState, and the fixture reaches the handler through an untyped mock, so renaming the real field would not show up as a compile error. | DECLINE | Out of scope for a plain-words step: the helper's callers build components from loose maps (destinationHandlers-payload.test.ts withComponentIds gives kind a plain string), so typing it to AppBuilderComponentState means retyping those fixtures too; the exact-text tests already fail if the name field stops being read. |
