# Resolution of review pl124-slice6-dup

Date: 2026-12-01
Reviewer: rptc:code-review-agent
Model: opus
Scope: tests/features/data-installer/services/oldRecordsReadSafely.test.ts

1 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| F1 | low | Fit: both cases repeat existing installFailedOf tests on the same branch (an old record translated with its raw words kept for agents, and a newer record's shown used), so the same behaviour is pinned in two files that can drift apart. | PROPOSE FIX | Done: the duplicate file is deleted and its one stronger assertion (the exact sentence for a known meaning) joins installFailure.test.ts; the plan points there. |
