# Resolution of review loop-pl100

Date: 2026-12-09
Reviewer: rptc:code-review-agent
Model: opus
Scope: src/features/project-creation/ui/steps/editLocks.ts, tests/features/project-creation/ui/steps/editLocks.test.ts, src/features/project-creation/ui/steps/WelcomeStep.tsx, src/core/validation/normalizers.ts

2 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| F1 | low | Request: a name made only of digits (e.g. "1028") normalizes to an empty slug, so the explanation is never shown in exactly the case where the whole name was left out. | PROPOSE FIX | New projectNameError: an empty folder name from a digit-led title gives the 'Names start with a letter' sentence as the field error. Tested. |
| F2 | low | Correctness: leadingCharactersLeftOut joins separate digit groups, so "1028-2 Scratch" reports "10282 was left out", a number the SC never typed. | PROPOSE FIX | The left-out part runs from the first digit to the last, as typed. Tested. |
