# Reflect R-287, R-288, R-289 (accepted 2026-12-16)

## R-287: refuse a hand-typed dead-code scan and live MCP probe

Both scripts are declared toolbox tools. Read from `.pipeline.yaml` (generated from
`tests/sop/toolingRegistry.ts` and the runners in `tests/sop/toolboxTools.ts`):

| Script | Tool | `run` |
|---|---|---|
| `.claude/skills/dead-code-scan/scan.sh` | `dead_code_scan` | `bash .claude/skills/dead-code-scan/scan.sh src` |
| `.claude/skills/mcp-live-probe/probe.mjs` | `mcp_probe` | `node .claude/skills/mcp-live-probe/probe.mjs` |

Both are `listed: false`, so they are reached through `run_tool`.

Build it inside the existing `22-toolbox-scripts.rule` (R-277), which already does this job for
`plainWords.mjs` and `ledger.py`: one rule, one reader of the command, two more scripts.

Test first:
1. `22-toolbox-scripts.proof.sh`: cases that must be refused (`bash …/scan.sh`, `sh …`,
   `./…/scan.sh`, `node …/probe.mjs call x`, inside `bash -c`, after `cd &&`, a quoted path) and
   cases that must pass (reading either file, grep, a commit message naming them, `node
   scripts/probe.mjs` which is a different script).
2. `tests/hooks/router.test.ts`: the dead-code payload reaches the rule through the router's
   pre-filter (`scan.sh` carries neither `.mjs` nor `scripts/`, so it needs a gate token), and
   each message names its tool and the `run_tool` call.

Then everything that tells an agent to type the scripts by hand, or every such instruction would
now be refused:
- `src/features/ai/server/viewTools.ts`: `reload_window`'s note says to run `probe.mjs wait`
  (and its test).
- skills: `mcp-live-probe`, `dead-code-scan`, `codebase-sweep`.
- `agent-gap-scan/scan.mjs` counts `probe.mjs call` Bash commands as Demo Builder calls; a call
  through `run_tool ["mcp_probe","call",…]` must count the same, or the scan reads development
  sessions as never calling the server again.
- handbook convention and the generated conventions index.

Not changed: `gate/SKILL.md` (it lists what `npm run gate` runs, not a command to type) and
`docs/development/toolchain.md` (a table for people; the owner may run anything by hand).

## R-288 and R-289: unlist tools no session called

Measured 2026-12-16 on develop at 23224a3b4: every tool generated from the registry is already
`listed: false` (`yamlLine` in `toolboxTools.ts` writes it for every entry). The only listed tools
are the three declared by hand, `compile`, `ledger` and `quick_check`, and none of them is in
either proposal's list. So no tool's listing changes. The commit records this measurement and pins
it with a test, so a generated tool cannot become listed without a failing test.
