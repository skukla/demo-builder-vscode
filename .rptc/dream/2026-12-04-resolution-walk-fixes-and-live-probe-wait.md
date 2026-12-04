# Resolution of review walk-fixes-and-live-probe-wait

Date: 2026-12-04
Reviewer: rptc:code-review-agent
Model: opus
Scope: .claude/skills/ai-coverage-scan/coverage.py, .claude/skills/ai-coverage-scan/triage.json, .claude/skills/mcp-live-probe/probe.mjs, .pipeline.yaml, scripts/convention-proofs.mjs, scripts/healthSnapshot.mjs, src/features/ai/server/viewTools.ts, src/features/project-creation/ui/styles/wizard-misc.css, tests/features/ai/server/viewTools.test.ts, tests/sop/toolboxTools.ts, tests/features/project-creation/ui/steps/reviewGridLayout.test.ts, tests/scripts/mcpLiveProbeWait.test.ts

2 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| F1 | medium | Request: straight after reload_window, `wait` without a build (or with an unchanged commit after rebuilding uncommitted code) reports the old, about-to-die server as ready. | PROPOSE FIX | Fixed: wait holds the connection for 4 seconds after the answer and starts again when it closes. A test restarts the server under the same commit. The second review round found nothing. |
| F2 | low | Correctness: `wait` retries the 'Ambiguous: N sockets' error until the timeout, although waiting does not fix it. | PROPOSE FIX | Fixed: that error ends the wait at once, with a test. After the second review the full checks refused that test's time limit (no-wall-clock-bounds), so it now checks that the message never says it waited. Two assertions changed, no product code. The reviewer did not see that edit; taking the fix out makes the test fail. |
