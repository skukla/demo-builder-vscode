# Resolution of review pl-124-slice-1-backup

Date: 2026-11-30
Reviewer: rptc:code-review-agent
Model: opus
Scope: .pipeline.yaml, .rptc/plans/plain-words-completion/overview.md, CLAUDE.md, docs/development/conventions.md, docs/development/handbook.md, package.json, scripts/lib/ownSentenceGaps.js, scripts/lib/ownSentenceImports.js, scripts/lib/ownSentenceProgram.js, scripts/lib/ownSentenceWords.js, scripts/lib/ownSentences.d.ts, scripts/lib/ownSentences.js, scripts/lib/plainSentences.d.ts, scripts/lib/plainSentences.js, scripts/plainWords.mjs, tests/sop/fixtures/ownSentences.fixture.ts, tests/sop/own-sentences.invariants.ts, tests/sop/own-sentences.ledger.json, tests/sop/own-sentences.test.ts, tests/sop/plain-text-debt.test.ts, tests/sop/toolingRegistry.ts

4 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| F1 | high | Request: about 68 error and warning pop-ups are neither ledger rows nor counted gaps: the 46 this.showError/this.showWarning calls through BaseCommand and 22 direct pop-up calls with a non-literal argument. | DECLINE | Committed to its feature branch for backup only, not merged: recorded in the plan's slice 1 'Open after review 3' list as the first job of the next slice-1 round, which must close or count it before the branch merges. |
| F2 | medium | Request: a wording function's non-literal return values are neither rows nor counted gaps. | DECLINE | Same: branch backup only; recorded in the plan's 'Open after review 3' list, to be fixed before merge. |
| F3 | low | Request: the plan's 'By sink' and 'Largest areas' figures and the tool's 'Own sentences by area' table count all rows, not own sentences. | DECLINE | Same: recorded in the plan's 'Open after review 3' list, to be fixed before merge. |
| F4 | low | Correctness: one sentence is counted twice, as a const reason site and at the error: reason field. | DECLINE | Same: recorded in the plan's 'Open after review 3' list, to be fixed before merge. |
