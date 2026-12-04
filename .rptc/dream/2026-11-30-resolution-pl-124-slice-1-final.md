# Resolution of review pl-124-slice-1-final

Date: 2026-11-30
Reviewer: rptc:code-review-agent
Model: opus
Scope: scripts/lib/ownSentences.js, scripts/lib/ownSentenceGaps.js, scripts/lib/ownSentenceImports.js, scripts/lib/ownSentenceProgram.js, scripts/lib/ownSentenceWords.js, scripts/plainWords.mjs, tests/sop/own-sentences.test.ts, tests/sop/own-sentences.ledger.json, tests/sop/fixtures/ownSentences.fixture.ts, .rptc/plans/plain-words-completion/overview.md

8 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| F1 | low | Request: the plan says two of the three this.show* non-rows pass a caught error counted as handed on, but they pass a const error that is its own row. | PROPOSE FIX | Fixed in the plan's 'Review 3 results': two pass a const error that is its own row. |
| F2 | low | Request: the plan explains 358 to 362 as new sinks only, hiding 24 added and 20 removed. | PROPOSE FIX | Fixed in the plan: 24 added by the new sinks, 20 false gaps removed. |
| F3 | low | Correctness: a modal question with options in a variable counts as a handed-on gap. | DECLINE | Only over-counts a gap; recorded in the plan's 'Known tool imperfections', first job when slice 2 starts on the tool. |
| F4 | low | Correctness: plain-text helpers count as wording functions, adding three gaps slice 2 can't lower. | DECLINE | Only over-counts three gaps; recorded in 'Known tool imperfections'. |
| F5 | low | Correctness: isHelperParameter excuses any name inside a helper (there before the change). | DECLINE | There before the change; reviewer found no wrongly excused name today; recorded in 'Known tool imperfections'. |
| F6 | low | Correctness: isSiteConst skips uses of a const named error/reason even when it yields no row. | DECLINE | Uses stay counted as gaps, nothing silent; recorded in 'Known tool imperfections'. |
| F7 | low | Correctness: the fixture has no pop-up handed an unresolved call. | DECLINE | Recorded in 'Known tool imperfections'. |
| F8 | low | Fit: an orphaned doc comment and a stale header line. | DECLINE | Stale comments in a measurement script; recorded in 'Known tool imperfections'. |
