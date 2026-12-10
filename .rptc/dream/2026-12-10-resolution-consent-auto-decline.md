# Resolution of review consent-auto-decline

Date: 2026-12-10
Reviewer: rptc:code-review-agent
Model: opus
Scope: src/features/ai/server/consentViaChat.ts, tests/features/ai/server/consentViaChat.test.ts, tests/features/ai/server/inExtensionMcpServer-consentFlow.test.ts, docs/systems/agent-alerts.md, docs/systems/mcp-server.md, src/features/ai/server/inExtensionMcpServer.ts

5 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| F1 | medium | Correctness: headless claude -p and copilot -p destructive calls, which used to be refused at once, now wait up to TIMEOUTS.LONG (180 s) on a modal nobody sees before being refused, and the request only covered the T3 Code case. | PROPOSE FIX | Accepted and documented: the outcome with nobody there is the same refusal, only later; no automated run keeps consent on. |
| F2 | low | Correctness: an automatic chat decline no longer leaves any line in Debug Logs. | PROPOSE FIX | New 'declined-unasked' value, logged by the server before the modal. |
| F3 | low | Fit: the module header and agent-alerts.md still state that anything but an explicit accept is a refusal. | PROPOSE FIX | Both statements carry the exception. |
| F4 | low | Fit: one edited line in mcp-server.md was left unwrapped. | PROPOSE FIX | Rewrapped. |
| F5 | low | Fit: the new afterEach jest.restoreAllMocks() repeats what the Jest config already does. | PROPOSE FIX | Removed. |
