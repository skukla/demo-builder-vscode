---
id: AI-84
kind: fix
area: ai
needs: []
value: high
status: shipped
---

# Copilot chat in VS Code finds Demo Builder's tools in any window, with nothing to register

## The field report (2026-11-24, beta.153)

An SC opened Copilot's chat in VS Code and Demo Builder's tools were not there. Their agent
investigated and found:

- The MCP server was running and answered a direct handshake with its full tool list.
- The chat's window was homed at a scratch folder, not the Demo Builder projects root, so no
  `.mcp.json` was in reach.
- The extension contributes no `mcpServerDefinitionProviders`, so VS Code's own MCP list never
  shows it.

The agent's advice was to run **Demo Builder: Register Global MCP** and start a new chat.

## That advice works, so the gap is that nobody tells the SC

After running the command and starting a new Copilot chat, the SC had the tools (owner,
2026-11-24).

The command writes `~/.claude.json` and `~/.copilot/mcp-config.json` (`GLOBAL_MCP_CONFIGS`,
`src/features/ai/engine/agentEngine.ts`). VS Code's chat now reads the second file: VS Code 1.147's
workbench has an MCP discovery source with `discoverySource="copilot"` whose file path is
`$COPILOT_HOME/mcp-config.json`, or `~/.copilot/mcp-config.json` when that is unset (read from
the installed build's `workbench.desktop.main.js`, 2026-11-24). It is the one discovery source
that is ON by default (the defaults map reads `copilot:!0`, the others `!1`), and
`chat.mcp.discovery.enabled` can turn it off, per source or entirely. Which VS Code version added
it is not yet checked.

A first draft of this item said the opposite. It trusted the comment beside
`GLOBAL_MCP_CONFIGS` ("VS Code's chat keeps no such file"), which was true when written and went
stale when VS Code added the source. Both copies of that claim (`agentEngine.ts` and
`globalMcpRegistration.ts`), ADR-025's engine table and `src/commands/CLAUDE.md` are corrected in
the same change as this item.

So the fix already exists, but it is an opt-in command an SC has to know about. The SC found it
only because their agent dug through the extension's bundled code.

## Why the gap exists

ADR-025 fact 2 says "the panel finds our tools with nothing installed", but only because the
window is homed at the projects root. Any other window (a scratch folder, a repo the SC opened
by hand, a second window) has no route to the server unless the SC ran Register Global MCP.

## Three ways to close it (pick one; the owner decides)

1. **Register automatically for Copilot.** Write `~/.copilot/mcp-config.json` on activation (or
   on first run), undone on uninstall. Cheapest. It reverses the deliberate "explicit opt-in
   only" choice in `globalMcpRegistration.ts`, which was made to keep the tools out of unrelated
   Claude sessions. That reason applies to `~/.claude.json`, less clearly to Copilot.
2. **Guide the SC.** A first-run prompt or a dashboard/sidebar notice: "Use Demo Builder from
   Copilot chat in any window?" with one button that runs the command. Keeps opt-in.
3. **Register the server with VS Code itself.** Already designed and parked: [[AI-12]] step 05,
`.rptc/plans/copilot-first-agent-support/step-05-vscode-registration.md`. The extension
registers itself with `vscode.lm.registerMcpServerDefinitionProvider`, so the tools are there
because the extension is there. Step 05 was parked as "not needed while the window is homed at
the projects root". This report is the evidence that SCs are not always there. Most work of the
three, and the only one that does not depend on a file another product chooses to read.

Recommendation: 2 now (small, keeps the owner's opt-in rule), 3 when AI-12's admin question is
answered.

## If option 3 is chosen, settle first (from step 05)

- `engines.vscode` rises from `^1.84.0` to at least `^1.101.0`.
- The org's Copilot admin question in AI-12 is still open: an MCP allowlist, or a policy that
  disables extension-provided tools, would make the provider useless. If it is not answered,
  build anyway: a provider costs nothing where the policy is off, and the `.mcp.json` route
  stays.
- The provider and the file writer must name the same command and env (step 05's unit check),
  and a two-window live check must resolve the right project.
- Remove-and-reinstall must leave no stale registration behind (reversibility).

## Cheaper pieces worth doing either way

- Diagnostics (`verify_ai_setup`, the AI Ready badge) should say when the current window cannot
  reach the server, and what to do, rather than looking healthy.
- The Register Global MCP command's title should say what it is for ("use Demo Builder from
  Copilot or Claude Code in any folder"). Today's name means nothing to an SC.

Filed 2026-11-24 from a colleague's bug report.

## Shipped so far

- 2026-12-03  The owner chose option 2: ask once, with a button. In a window whose AI chats can't reach Demo Builder, an SC who has a project is asked once whether to turn the tools on in every window. Turn On runs the command that was Register Global MCP. The command is now called Turn On AI Tools in Every Window, and a new one, Turn Off AI Tools in Every Window, undoes it and counts as a no. Diagnostics says which windows' chats have the tools. Agents get no tool for this: it writes into the agents' own settings, which is the SC's choice, and an agent that can't reach us could not call it. Not seen live: release test 14.6. Option 3, registering with VS Code itself, stays with AI-12.
- 2026-12-08  Owner decision 2026-12-08: always on, not an option ("This should not be an option. This should be the way the extension works."). Every start-up keeps the demo-builder entry in each agent's own MCP settings with no question; the one-time offer and the Turn On / Turn Off AI Tools in Every Window commands are removed. Uninstalling takes the entry out through a vscode:uninstall script (dist/uninstall.js) that reuses the same removal code. Diagnostics names the agents that have it. Branch fix/tools-every-window-always-on; release test 14.6 rewritten.
- 2026-12-08  fix(ai): Demo Builder's tools are in every window's AI chat, always (`5c94b8073`)
- 2026-12-09  Released in v1.0.0-beta.154
