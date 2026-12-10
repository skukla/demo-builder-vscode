---
id: AI-99
kind: fix
area: ai
needs: []
value: high
status: built
rechecked: 2026-12-10 pass
---

# A chat that auto-declines approval blocks every agent write

Filed 2026-12-10.

With "Require Agent Consent" on, the extension asks for approval in the chat first
(`askChatForConsent`, `src/features/ai/server/consentViaChat.ts`) and treats anything but an
explicit `accept` as a refusal. Some chat clients declare the elicitation capability and then
decline every request without showing it. Measured 2026-12-10 from a T3 Code session: two
`write_page` calls were "refused in the chat" 1 ms and 8 ms after the call arrived (Debug Logs,
`[MCP #72]` and `[MCP #73]`), and the owner saw no prompt anywhere. The same pattern was
measured for headless `claude -p` on 2026-08-28 (12 ms), and the only workaround then was to
switch consent off.

So with consent on, an agent in such a client can make no write at all, and the refusal reads
as the owner's own "no".

Fix (owner chose it, 2026-12-10): a non-accept answer that arrives faster than a person could
read the prompt and answer counts as "could not ask", and the VS Code dialog asks instead.
An explicit accept is never downgraded, and nothing runs without an explicit yes from somewhere.

## Shipped so far

- 2026-12-10  Checked live 2026-12-10 on fix/consent-auto-decline@01dab609d: the chat declined write_page in 15 ms, the log said 'declined by the chat client without asking', and the VS Code dialog opened and waited 3 minutes (unanswered). Not yet merged to develop.
- 2026-12-10  docs(backlog): AI-99 built (`e9e8559d9`)
