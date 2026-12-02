# Resolution of review plain-words-debt-review-2

Date: 2026-12-01
Reviewer: rptc:code-review-agent
Model: opus
Scope: .claude/hooks/rules/22-toolbox-scripts.rule, scripts/lib/plainSentences.d.ts, scripts/lib/plainSentences.js, scripts/lib/plainWordsCommands.d.ts, scripts/lib/plainWordsCommands.js, scripts/lib/plainWordsWork.d.ts, scripts/lib/plainWordsWork.js, scripts/plainWords.mjs, tests/scripts/plainWords.test.ts, tests/scripts/plainWordsCommands.test.ts, tests/sop/plain-text-debt.test.ts, tests/sop/toolingRegistry.ts, docs/development/handbook.md

2 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| F1 | low | Fit: the change leaves tests/scripts/plainWords.test.ts failing Prettier, though the file passed Prettier at HEAD. | PROPOSE FIX | Prettier run on the three changed test files; prettier --check passes on them. tests/sop/toolingRegistry.ts already failed Prettier at HEAD (checked against git show HEAD) and is left as it was. |
| F2 | low | Correctness: the new parity test checks the tool's total against a fresh copy of the ceiling test's count, not against CEILING, which the request named as the control; the check holds only through the first test. | PROPOSE FIX | The copied count is gone; the test asserts the tool's listed total equals CEILING. 51 tests pass across the three suites. |
