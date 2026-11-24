# Resolution of review copilot-discovery-comments

Date: 2026-11-24
Reviewer: rptc:code-review-agent
Model: opus
Scope: src/features/ai/engine/agentEngine.ts, src/features/project-creation/services/aiBundle/globalMcpRegistration.ts, docs/architecture/adr/025-demo-builder-serves-the-scs-agent.md, src/commands/CLAUDE.md

2 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| F1 | medium | Correctness: the same false claim the change corrected in agentEngine.ts survives in the registerGlobalMcp doc comment and now contradicts it, so the request to double-check and correct the claim is only half done. | PROPOSE FIX | Rewrote globalMcpRegistration.ts:74-76 to say VS Code's chat reads the Copilot file, pointing at GLOBAL_MCP_CONFIGS. Done in this change. |
| F2 | low | Fit: ADR-025's engine table and src/commands/CLAUDE.md:133-135 still describe Copilot in VS Code as reading only the workspace .mcp.json and the Copilot registration as only for the copilot CLI; this was there before the change, but the change now makes it stale against the corrected comment. | PROPOSE FIX | Added the global Copilot file to ADR-025's copilot-vscode row and one clause to src/commands/CLAUDE.md. Done in this change. |
