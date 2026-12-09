# Resolution of review plain-words-split-debt-review3

Date: 2026-12-01
Reviewer: rptc:code-review-agent
Model: opus
Scope: scripts/lib/plainWordsWork.js, scripts/lib/plainWordsWork.d.ts, scripts/lib/plainWordsCommands.js, scripts/lib/plainSentences.js, scripts/lib/plainSentences.d.ts, scripts/plainWords.mjs, tests/scripts/plainWords.test.ts, tests/scripts/plainWordsCommands.test.ts, tests/sop/plain-text-debt.test.ts, .claude/hooks/rules/22-toolbox-scripts.rule

1 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| F1 | low | Request: the change adds family grouping (feature plus first name word, kept whole even when that unbalances the groups) on top of the approved fix, which was only to count notYetPlain uses; it is what actually stops the ERP files scattering, but it changes how split balances and was not put to the owner. | CONTEST (source tests/scripts/plainWords.test.ts:239, INCONCLUSIVE) | Same point as reviews 1 and 2. The reviewer agrees the family rule is what stops the ERP scattering the owner was told about; counting alone does not. Put to the owner as its own decision in the report, before any commit, so they can turn it down. |
