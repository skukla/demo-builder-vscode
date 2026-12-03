# Resolution of review ai-91-second-call-and-refusal-words

Date: 2026-12-03
Reviewer: rptc:code-review-agent
Model: opus
Scope: src/core/utils/executionLock.ts, src/features/ai/server/siteTools.ts, src/features/eds/services/siteAccess/siteAccessReport.ts, src/features/lifecycle/commands/startDemo.ts, src/features/lifecycle/commands/stopDemo.ts, tests/features/ai/server/siteTools-contentAccess.test.ts, tests/features/ai/server/siteTools.test.ts, tests/features/lifecycle/commands/startDemo.startup.test.ts, tests/features/lifecycle/commands/stopDemo.decisions.test.ts

2 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| F1 | medium | Correctness: a second start or stop now waits with no time limit for a lock that the first run holds while an unanswered notification is open, so start_demo, restart_demo, stop_demo and callers awaiting stopDemo can hang where they used to return at once. | PROPOSE FIX | The plain notices are no longer awaited, so a run ends when its work does, and the wait for a run in progress has a limit. (The reviewer left out this finding's kind; defect was filled in to record it.) |
| F2 | low | Fit: this test says it tests the exact guard StartDemoCommand uses, but the change replaced that guard, so the test now describes and asserts a pattern the command no longer has. | PROPOSE FIX | Deleted: it tested its own copies of the pattern. The real command is covered in startDemo.startup.test.ts, the lock in executionLock.test.ts. |
