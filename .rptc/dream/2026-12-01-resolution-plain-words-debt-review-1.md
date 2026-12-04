# Resolution of review plain-words-debt-review-1

Date: 2026-12-01
Reviewer: rptc:code-review-agent
Model: opus
Scope: .claude/hooks/rules/22-toolbox-scripts.rule, scripts/lib/plainSentences.d.ts, scripts/lib/plainSentences.js, scripts/lib/plainWordsCommands.js, scripts/lib/plainWordsWork.d.ts, scripts/lib/plainWordsWork.js, scripts/plainWords.mjs, tests/scripts/plainWords.test.ts, tests/scripts/plainWordsCommands.test.ts, tests/sop/plain-text-debt.test.ts

4 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| F1 | low | Request: gaps --debt filters by --area but does not group or label its output by area, though the request says 'grouped by area'; the existing gaps behaves the same, so the intent may be the filter. | PROPOSE FIX | Debt entries carry their area and sort by area then file; gaps --debt prints a '## area (N file(s), M use(s))' heading per area. Commands test asserts the exact output with the heading. Live: 18 areas, dashboard 37 files / 132 uses, total 355. |
| F2 | low | Correctness: debtSites sorts by line only, so on one line every call is listed before every hand-on, which contradicts the 'in source order' contract in its declaration. | PROPOSE FIX | debtSites sorts by match position, then maps to lines; planted test with a hand-on before a call on one line. |
| F3 | low | Correctness: the test named 'the plain_words tool lists exactly the uses this ceiling counts' rebuilds the tool's file list itself instead of calling worklist(), so drift in the tool's own DEBT_DEFINED_IN filter would not turn it red. | PROPOSE FIX | The tool's debt file list is one exported function, debtSources(root), used by worklist() and by the debt test, so a drift in the tool's filter turns the ceiling test red. |
| F4 | low | Fit: the tool registry entry (and the generated .pipeline.yaml about text) and handbook.md:544 still describe gaps as listing unmarked sentences only, with no mention of --debt. | PROPOSE FIX | Registry 'what' and handbook line now name --debt; the generated .pipeline.yaml about text is unchanged because it is cut before that clause (toolbox-tools.test.ts passes). |
