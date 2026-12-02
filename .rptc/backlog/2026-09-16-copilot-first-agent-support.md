---
id: AI-12
kind: feature
area: ai
needs: []
value: high
status: gated
plan: copilot-first-agent-support
waiting-on: the owner's live check: one destructive call from the Copilot panel (or waive it)
---

# Demo Builder works with GitHub Copilot, and with Claude Code while it lasts

The team's tooling policy (told to the owner 2026-09-15) makes GitHub Copilot the primary
coding agent and retires Claude Code and Codex; Claude remains available for chat. Everything
this extension does for an agent today assumes Claude Code: the terminal it launches, the
config files it writes, the hooks it installs, and the checks that say "AI Ready".

The research (`.rptc/research/copilot-first-development/research.md`) found the split is smaller than it looks. The MCP
server and its 110 tools are standard MCP and already agent-neutral, and Copilot reads
`AGENTS.md`, `CLAUDE.md` and `.claude/skills/` directly. What is Claude-only sits at the edges:
where config is written, how hooks are shaped, how a chat is launched, and which paths the
readiness checks read.

Two things break rather than degrade:

- **Hooks.** Copilot reads Claude-format hooks on some surfaces but runs them under a different
  contract (different tool names, different input fields, a failing pre-tool hook denies the
  call). The `aio` guard we generate would block EVERY tool call in VS Code if a user enables
  Claude hooks, because that surface ignores matchers.
- **Tool count.** VS Code allows 128 tools per request. Our 110 plus dropins (21), Playwright
  and commerce-extensibility (11) goes past it on a storefront project.

## Decided (2026-09-16, owner)

- **Build for both.** One neutral core, a thin per-engine adapter. The expensive parts (tools,
  consent, skills) are already shared.
- **Target GitHub's own agent.** VS Code's Claude session target runs Anthropic's SDK and can
  bill through Copilot, which would keep our `.claude/` files working — but the policy line does
  not mention it, so nothing may depend on it being permitted.

## Open with the Copilot admin (blocks nothing, decides two steps)

- Does the org restrict MCP servers to an allowlist, and can an extension-provided server be
  allowed? (Decides how the server reaches VS Code.)
- Is VS Code's Claude session target permitted under the retirement? (Decides whether the
  `.claude/` bundle is a live path or only a legacy one.)

## Plan

`.rptc/plans/copilot-first-agent-support/` — ten steps, hook safety first.

## Shipped so far

- 2026-09-16  feat(ai): one place names the agent (`dac46a2f3`)
- 2026-09-16  refactor(ai): the generated bundle stops naming one agent (`800a790f3`)
- 2026-09-16  fix(ai): a guard hook decides for itself instead of trusting its matcher (`619e2464b`)
- 2026-09-16  docs(rptc): Copilot-first research, and the plan to serve both agents (`3cf1173b7`)
- 2026-09-16  feat(ai): global MCP registration serves every agent that keeps a config file (`35063965a`)
- 2026-09-16  chore(backlog): record the first three steps on AI-9 (`72096e829`)
- 2026-09-16  fix(ai): the readiness checks look where the SC's agent looks (`c22e4e03c`)
- 2026-09-16  chore(backlog): record step 04 on AI-9 (`bd0c42e4a`)
- 2026-10-06  Merge feature/copilot-agent-support into the release candidate (`7afc4e933`)
- 2026-10-06  feat(ai): the Chat launch serves the SC's agent — Claude Code, Copilot CLI or Copilot in VS Code (`36aa57ca7`)
- 2026-10-06  feat(ai): Copilot in VS Code is the default agent; a permissions level for terminal agents (`52cce3c2e`)
- 2026-10-06  docs(rptc): AI-12 step 06 measured — Copilot defers all 158 tools behind tool_search, no cap to build for (`e3d27a7ae`)
- 2026-10-06  docs(ai): ADR-025 — Demo Builder serves the SC's agent, Copilot in VS Code by default (`fcc5e369f`)
- 2026-10-06  feat(sidebar): Chat is a plain button for Copilot in VS Code (`b430f2c49`)
- 2026-10-06  feat(ai): Copilot CLI is no longer a Chat engine — Copilot in VS Code or Claude Code (`39d9bd449`)
- 2026-10-06  feat(ai): no Claude Code install help — the missing-CLI message points at Copilot (`4e765fb89`)
- 2026-10-06  feat(ai): warn as soon as Claude Code is chosen without the claude CLI (`246af09f3`)
- 2026-11-21  Reconciled 2026-11-21: plan steps 01-04 and 08-10 built, 05-07 closed by measurement; 246af09f3 is in v1.0.0-beta.153. Left: one live check, a destructive call from the Copilot panel. Ship once the owner runs or waives it.
