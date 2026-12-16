# Resolution of review reflect-r287-r289-review-1

Date: 2026-12-16
Reviewer: rptc:code-review-agent
Model: opus
Scope: .claude/hooks/router.sh, .claude/hooks/rules/22-toolbox-scripts.rule, .claude/hooks/rules/22-toolbox-scripts.proof.sh, .claude/skills/agent-gap-scan/scan.mjs, src/features/ai/server/viewTools.ts, tests/features/ai/server/viewTools.test.ts, tests/hooks/router.test.ts, tests/sop/toolbox-tools.test.ts, .rptc/loop-rules.md

5 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| F1 | medium | Correctness: the mcp_probe refusal misses the most common real form of a hand-typed probe run (`P=<probe path>; node $P ...`), and also `timeout N node <probe>` and `cd <dir> && node probe.mjs`; none is listed or pinned as a known miss. | PROPOSE FIX | Fixed: the rule also refuses the probe through a variable set in the same command (P=...; node $P, "$P", ${P}), under timeout (with its flags and values), and from inside the probe's or the scan's own folder (cd ... && node probe.mjs, bash scan.sh). 13 proof cases pin these and their negatives; router.test.ts pins the variable form. |
| F2 | low | Correctness: toolboxProbeCall does not skip the value of probe.mjs's `--timeout <secs>` flag, so a run_tool call with --timeout before `call` is not counted and one after the tool name records the number as the input. | PROPOSE FIX | Fixed: --timeout added to PROBE_VALUE_FLAGS. |
| F3 | low | Correctness: the new run_tool parsing in toolboxProbeCall has no test. | PROPOSE FIX | Fixed: tests/scripts/agentGapScanProbeCalls.test.ts runs the scan over a made-up transcript: the run_tool form with flags, the Bash form, and a control. Two planted bugs (no run_tool branch, no --timeout) were both caught. |
| F4 | medium | Fit: the unattended loop's done-scan instructions still tell the agent to type `bash .claude/skills/dead-code-scan/scan.sh src`, which the new rule now refuses on every item that touched src/. | PROPOSE FIX | Fixed: .rptc/loop-rules.md done scans now say run_tool ["dead_code_scan"]; the battery README line that named the hand-typed probe was changed too. |
| F5 | low | Fit: the mcp_probe refusal message lists the probe's flags but omits `--timeout <secs>`, which long-running calls need. | PROPOSE FIX | Fixed: the mcp_probe refusal lists --timeout <secs> (default 60). |
