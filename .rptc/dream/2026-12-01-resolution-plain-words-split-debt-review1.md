# Resolution of review plain-words-split-debt-review1

Date: 2026-12-01
Reviewer: rptc:code-review-agent
Model: opus
Scope: scripts/lib/plainWordsWork.js, scripts/lib/plainWordsWork.d.ts, scripts/lib/plainWordsCommands.js, scripts/plainWords.mjs, tests/scripts/plainWords.test.ts, tests/scripts/plainWordsCommands.test.ts

6 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| F0 | low | Request: the change adds a family rule (feature plus first file-name word, kept whole in one group) that the owner did not ask for; the approved fix was counting the notYetPlain uses. | CONTEST (source tests/scripts/plainWords.test.ts:239, INCONCLUSIVE) | The problem the owner approved fixing named two things: the split ignores the notYetPlain uses, and 'so it scatters the ERP files across all three groups'. Counting alone does not stop the scattering: weighted by uses, a per-file balance still spreads the erp* files over every group. The family rule is what fixes the half the owner was told about. The planted test records that measurement. Reported to the owner in plain words so they can turn it down. |
| F1 | medium | Correctness: debtByFile counts src/core/utils/plainText.ts (the definition and a doc comment), which the debt test and the scan report leave out, so gaps reports 294 against a ceiling of 292 and hands a helper 2 uses that cannot be removed. | PROPOSE FIX | Fixed: one shared DEBT_DEFINED_IN in scripts/lib/plainSentences.js, used by the debt test, the report and debtByFile. gaps now totals 292, the same as CEILING. |
| F2 | low | Correctness: no test covers the defining file, so the gaps count disagreeing with the debt test is unprotected. | PROPOSE FIX | Fixed: a CONTROL test plants src/core/utils/plainText.ts and gaps lists nothing. |
| F3 | low | Correctness: group files give a debt-only file's notYetPlain count but no line numbers, so a helper has nothing to act on from the brief. | PROPOSE FIX | Fixed: debtLines (next to debtUses, which now counts through it) gives the line of each use; entries carry debtLines and the lists and group files print 'notYetPlain at lines ...'. |
| F4 | low | Correctness: familyOf's word pattern skips a run of capitals and treats generic names as families, so 'APIHandler.ts' joins family 'handler' and every 'index.ts' in a feature shares one family. | PROPOSE FIX | Fixed: a run of capitals is one word (APIHandler -> api), and an index file takes its folder's name; both are in the familyOf test. |
| F5 | low | Fit: the two new header-comment lines exceed the 100-character line limit. | PROPOSE FIX | Fixed: the header lines are rewrapped under 100 characters, and the other new lines over 100 too. |
