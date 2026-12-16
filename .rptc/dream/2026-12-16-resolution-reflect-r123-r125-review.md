# Resolution of review reflect-r123-r125-review

Date: 2026-12-16
Reviewer: rptc:code-review-agent
Model: opus
Scope: scripts/quickCheck.mjs, scripts/lib/quickCheck.js, scripts/lib/quickCheckWait.js, scripts/lib/quickCheckWait.d.ts, scripts/lib/quickCheckInstall.js, scripts/lib/quickCheckInstall.d.ts, scripts/lib/quickCheckPaths.js, scripts/lib/quickCheckPaths.d.ts, tests/scripts/quickCheck.test.ts, tests/scripts/quickCheckWait.test.ts, tests/scripts/quickCheckInstall.test.ts, tests/scripts/quickCheckPaths.test.ts

6 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| F1 | medium | Correctness: mutate's second runTests call now waits up to 10 minutes for another jest run with the planted bug already written into the source file, where the old instant refusal held it there only while jest ran. | PROPOSE FIX | Fixed: mutate waits only before its first run (clean file); the run on the planted bug refuses at once (refuseOtherJest). Command test 'never waits with a bug planted' proves it, and quick_check mutate showed the test catches a wait there. |
| F2 | medium | Correctness: the install limit (5 min) plus the wait limit (10 min) already equal the 15 minutes the toolbox gives a tool, and mutate waits twice, so the toolbox can stop the tool before the message naming the run that held jest is printed. | PROPOSE FIX | Fixed: JEST_WAIT_LIMIT_MS lowered to 5 minutes, so an install (5) plus the one wait (5) leave 5 of the toolbox's 15 for the jest runs; with F1, mutate waits once. Comment and plan updated. |
| F3 | low | Correctness: two waiting quick_check calls can both see jest free and start together, and waiting lines callers up on the same moment the other run ends, making the overlap the rule prevents more likely. | DECLINE | There before the change and low: the gap between asking the rule and starting jest existed with the instant refusal too. Filed with a proposed claim-file fix. |
| F4 | low | Correctness: a non-numeric DBV_QUICK_CHECK_JEST_WAIT_MS gives a NaN limit, so the wait never ends and polls about every 1 ms, starting a bash process each time. | PROPOSE FIX | Fixed: jestWaitLimit() refuses a value that is not a finite, non-negative number of milliseconds (COULD NOT RUN), with a command test. |
| F5 | low | Fit: the waiting message passes on the rule's full refusal text ('Blocked: ... Do not work around this', 'then re-run') under 'Waiting up to ...', so the tool says it is waiting while the text says it refused. | PROPOSE FIX | Fixed: jestHolder takes only the rule's JEST_CONCURRENT_HOLDERS naming (with a fallback when it cannot name the run), not its refusal message; the wait test asserts no 'Blocked' text. |
| F6 | low | Fit: the quick-check piece in the process map does not list the six new scripts/lib/quickCheck{Wait,Install,Paths} .js and .d.ts files, though nearby pieces list each of their lib and .d.ts files. | PROPOSE FIX | Fixed: the six new files added to the quick-check piece in docs/map/pieces.json; process_map.py check says the rendered README is current (it lists no paths). |
