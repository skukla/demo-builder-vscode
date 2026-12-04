# Resolution of review plain-words-split-debt-review2

Date: 2026-12-01
Reviewer: rptc:code-review-agent
Model: opus
Scope: scripts/lib/plainWordsWork.js, scripts/lib/plainWordsWork.d.ts, scripts/lib/plainWordsCommands.js, scripts/lib/plainSentences.js, scripts/lib/plainSentences.d.ts, scripts/plainWords.mjs, tests/scripts/plainWords.test.ts, tests/scripts/plainWordsCommands.test.ts, tests/sop/plain-text-debt.test.ts, .claude/hooks/rules/22-toolbox-scripts.rule

5 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| F1 | low | Request: besides counting notYetPlain uses (what was approved), the change adds a new grouping rule that keeps each feature-and-first-name-word family whole even when that unbalances the groups, which the owner did not ask for and the plan describes as 'split by handler file'. | CONTEST (source tests/scripts/plainWords.test.ts:239, INCONCLUSIVE) | Same point as review 1 F0. The problem the owner approved fixing was that the split 'scatters the ERP files across all three groups'; counting uses alone still places files one by one and spreads the erp* files. The family rule fixes that half. Put to the owner as its own decision in the report, so they can turn it down. |
| F2 | low | Correctness: no command-level test runs split on a file whose only work is notYetPlain uses, which is the behaviour requested; it is covered only indirectly through the withDebt unit test and the gaps command test. | PROPOSE FIX | Fixed: a PLANTED split command test on a debt-only file checks the group file's header, its 'notYetPlain at lines 2, 3' line and the printed family. |
| F3 | low | Correctness: the empty-split message still says 'no sentence is waiting' though the worklist now also holds notYetPlain uses, so it no longer describes all of what is empty. | PROPOSE FIX | Fixed: 'Nothing to split: no sentence and no notYetPlain use is waiting.', with its test. |
| F4 | low | Fit: the hook rule's copy of the plain_words help still describes gaps and split without notYetPlain uses or families, so it now disagrees with the updated plainWords.mjs header. | PROPOSE FIX | Fixed: the rule's help lines now match the script header; the rule's proof and router tests pass. |
| F5 | low | Fit: debtByFile reads every source file from disk again although scan() has already parsed them into tree.parsed, which the report in plainWords.mjs uses for the same debt count, so the debt is now worked out two ways. | PROPOSE FIX | Fixed: debtByFile reads tree.parsed, as the report does; no second read from disk. |
