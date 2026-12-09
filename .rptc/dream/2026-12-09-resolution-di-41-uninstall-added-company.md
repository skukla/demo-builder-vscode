# Resolution of review di-41-uninstall-added-company

Date: 2026-12-09
Reviewer: rptc:code-review-agent
Model: opus
Scope: src/features/data-installer/services/commerceReadWindow.ts, tests/features/data-installer/services/commerceReadWindow.test.ts

2 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| F1 | low | Correctness: the remember branch now also restarts the check's window when a write is counted mid-check, discarding the check's earlier reads, and no test covers that new path. | PROPOSE FIX | Added a test: a check read, a write, a second check read, then reuse of both; the first path is read again, the second reused. The module comment now says a write mid-check starts the check a new window. Done. |
| F2 | low | Fit: the new comment says the window ends on writes sent to Commerce, but storeWriteCount also counts every non-GET App Builder action call, so the comment under-describes another module's behaviour. | PROPOSE FIX | The comment now says writes to Commerce or to an App Builder action, both counted by storeWrites.ts. Done. |
