# Resolution of review pl-124-slice5-dashboard-rest-review7

Date: 2026-12-01
Reviewer: rptc:code-review-agent
Model: opus
Scope: tests/sop/own-sentences.test.ts

3 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| F1 | medium | Correctness: the callsNotFollowed 39 -> 40 note says the scan does not follow into knownCause where it read the two hand-written handler lines, but the scan does follow into knownCause and the one new count is its unresolvable `known(error)` parameter call in failureSentence.ts; the two data-installer handlers' gap counts did not change. | PROPOSE FIX | The note now names the `known(error)` call inside knownCause, through a parameter the scan cannot resolve. Done. |
| F2 | medium | Correctness: the handedOn 333 -> 332 note credits Configure's republish notification (configureRepublishRun.ts), but the drop is in configureBlockLibraryExecutor.ts, whose block-list warning no longer hands on `reason`. | PROPOSE FIX | The note now names the block list warning in configureBlockLibraryExecutor.ts. Done. |
| F3 | low | Fit: the callsNotFollowed rise is not labelled as a numbered rise, unlike the four earlier ones in the same comment. | PROPOSE FIX | Labelled 'A fifth rise'. Done. |
