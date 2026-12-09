# Resolution of review sweep-done-rule-and-sandbox

Date: 2026-12-05
Reviewer: rptc:code-review-agent
Model: opus
Scope: scripts/mutationSweep.mjs, tests/sop/vsix-contents.test.ts, scripts/lib/staleSweepDone.js, scripts/lib/staleSweepDone.d.ts, tests/scripts/staleSweepDone.test.ts

4 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| F1 | medium | Request: the periodic check's date is still recorded when queued modules failed or timed out and remain stale. | PROPOSE FIX | Rule moved to scripts/lib/staleSweepDone.js: all reached, none failed or timed out, something measured unless the queue was empty. |
| F2 | low | Correctness: the widened second Stryker run's sandbox is not removed after its module. | PROPOSE FIX | The sweep removes the sandbox at the top of every loop pass, as well as after the main run and on exit. |
| F3 | low | Correctness: no test pins the changed done rule. | PROPOSE FIX | tests/scripts/staleSweepDone.test.ts pins each condition on both sides (6 tests). |
| F4 | low | Correctness: the rule's comment says a skipped module is not left stale by this run, but a skip never rewrites its baseline row. | PROPOSE FIX | Comment reworded: the row stays stale but this run cannot measure it, so it does not hold back the date; the log names every skip. |
