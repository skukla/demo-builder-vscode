# Resolution of review diagnostics-ledger-and-link

Date: 2026-12-08
Reviewer: rptc:code-review-agent
Model: opus
Scope: scripts/ledger.py, scripts/mutation-equivalents.ledger.json, scripts/mutationLedger.mjs, src/features/eds/services/github/githubCredentialProbe.ts, tests/features/eds/services/github/githubCredentialProbe.test.ts, tests/scripts/ledger.test.ts, tests/sop/mutation-equivalents-ledger.test.ts

5 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| F1 | medium | Request: PL-134 asked to fix every entry citing a line number, but entry 121 (installHandler.ts, anchor `if (overallInstalled) {`) still says 'Anchored at 463 and covering the else at 469 too', and CITED_LINE cannot catch a bare 'at N'. | PROPOSE FIX | Done: entry 121 now names the `if (overallInstalled) {` guard and its `} else {` arm; CITED_LINE (suite, ledger.py, mutationLedger.mjs) also refuses a bare `at N` (2-4 digits, not a date or `404.html`), which hits only that entry in the corpus, with a control. |
| F2 | low | Correctness: the other-inner-status verdict tells the SC to wait a minute and rerun, but the real check records that code.status 400 stayed 400 before and after the repo was added, so waiting changes nothing. | PROPOSE FIX | Done: the other-status verdict now stops after '(code.status N).' with no wait-and-retry advice. |
| F3 | low | Correctness: `set` does not check its index, so an index past the end crashes with a traceback, -1 silently edits the last entry, and a change file without `index` raises KeyError, all instead of a LedgerError refusal. | PROPOSE FIX | Done: set refuses any index that is not a digit string below the entry count, or missing from a change file, with a LedgerError before writing; test covers 5, -1 and a missing index. |
| F4 | low | Fit: the `ledger` toolbox description still lists only list/check/add/remove/move, so agents choosing a tool from it cannot see the new `set` and `pin` subcommands. | PROPOSE FIX | Done: the `ledger` tool's about text in .pipeline.yaml names set and pin; toolbox-tools.test.ts still passes. |
| F5 | low | Fit: `add` copies the near rule but not the line-number rule, so it accepts a --reason or --decision citing a line number (and stores a --near given without --line, unchecked) that the suite later refuses. | PROPOSE FIX | Done: mutationLedger.mjs add refuses a reason or decision citing a line number (same pattern) and a --near without --line; the refusal was run by hand and exits 2 before writing. |
