# Resolution of review pl42-statemanager-redundant-tests

Date: 2026-12-10
Reviewer: rptc:code-review-agent
Model: opus
Scope: tests/core/state/stateManager-errorHandling.test.ts, tests/core/state/stateManager-processes.test.ts, tests/core/state/stateManager-dirtyTracking.test.ts, tests/core/state/stateManager.disposal.test.ts

3 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| F1 | low | Fit: after the change deleted 'Test 2' and 'Test 4', the remaining describe blocks are numbered 'Test 1' and 'Test 3', so the numbering points at tests that no longer exist. | PROPOSE FIX | Fixed: the two blocks are now 'Dispose cleans up the EventEmitter' and 'Multiple dispose calls are safe', with no numbers. |
| F2 | low | Fit: the new header says the kept tests pin only StateManager's own call, but the kept test still checks the fake emitter's listener list, which only the fake's own dispose() empties. | PROPOSE FIX | Fixed by removing the two listener-list assertions and the subscription from the kept test, so the header is now true: both tests assert only that StateManager disposed its emitter. Planted 'dispose() does nothing' still fails both. |
| F3 | low | Fit: _mockEmitterFireCount is incremented and reset but never read, which is dead code under the SOP rule. | DECLINE | Older than this change, recorded against PL-42 (the item this works). The unused counter was removed in this change anyway, in a file already touched. |
