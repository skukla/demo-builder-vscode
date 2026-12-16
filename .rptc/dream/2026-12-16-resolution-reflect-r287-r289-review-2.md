# Resolution of review reflect-r287-r289-review-2

Date: 2026-12-16
Reviewer: rptc:code-review-agent
Model: opus
Scope: .claude/hooks/router.sh, .claude/hooks/rules/22-toolbox-scripts.rule, .claude/hooks/rules/22-toolbox-scripts.proof.sh, .claude/skills/agent-gap-scan/scan.mjs, tests/hooks/router.test.ts, tests/scripts/agentGapScanProbeCalls.test.ts

3 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| F1 | low | Correctness: the timeout unwrapping skips only numeric flag values, so `timeout -s KILL 10 node <probe> info` is not refused, although the comment says a flag's value is skipped and no proof case pins it as a miss. | PROPOSE FIX | Fixed: timeout's -s/-k/--signal/--kill-after are skipped with their value, whatever it is; proof case `timeout -s KILL 10 node <probe> info` refused. |
| F2 | low | Correctness: the header says the probe and the scan are both caught when the path is held in a variable, but only probe variables are collected, so `S=<scan.sh>; bash $S src` is let through, unlisted among the pinned misses. | PROPOSE FIX | Fixed: the scan through a variable is caught the same way as the probe (bash $S, "$S" as a program), with proof cases and a read-only negative; the two forms still let through (a variable holding only the folder, a run under env) are named in the header and pinned as misses. |
| F3 | low | Correctness: a quoted cd target is not recognized as the probe's folder, so `cd ".claude/skills/mcp-live-probe" && node probe.mjs info` is let through, and it is not a pinned known miss. | PROPOSE FIX | Fixed: the cd pattern accepts a quoted folder; proof case `cd ".claude/skills/mcp-live-probe" && node probe.mjs info` refused. |
