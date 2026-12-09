---
id: AI-91
kind: fix
area: ai
needs: []
value: low
status: shipped
---

# Many more agent answers still flash "done" when nothing was done

Filed 2026-12-03, from AI-90 and its review. Read from the code, not seen live. AI-88, AI-89 and AI-90 each
fixed the few answers they named. The same false "done" is left in three shapes:

- **An `error` and nothing that says what was not done.** Most tool files in `src/features/ai/server` have
  one or more (`cloudResourceTools.ts`, `siteTools.ts`, `contentAuthoringTools.ts`, `addedDemoTools.ts` and
  others). To list them: `grep -rnE "asText\(\{ ?error|asText\(\{$" -A1 src/features/ai/server`. A read-only
  tool among them shows nothing in the window, so only the ones that write count.
- **A call that has not confirmed yet**, where the words are not "requires confirm:true"
  (`delete_project`, `delete_github_repo`, `cleanup_dalive_site`). `outcomeOf` (`agentOutcome.ts`) reads it as
  done. It should show nothing, as the other unconfirmed calls do.
- **`apply_updates` where every update failed, or the only one stopped on a clash.** It answers `applied: 0`
  with `failed` or `stopped`, and no `success` (`applyUpdatesTool.ts`).

What to do: turn the rule round in one place instead of tool by tool. `isFailedAnswer` (`mcpToolResult.ts`)
asks for an `error` beside a field that says `false`, because some good answers carry an `error` of their own.
List those first. Then read an `error` at the top of a write tool's answer as failed unless the answer says
something was done, give the unconfirmed ones the `askedAgent` reading, and pin it with a test over every
write tool's refusals.

## Shipped so far

- 2026-12-03  Turned round in one place. An answer with an error reads as failed unless it says it did something (isFailedAnswer), and a call that is not confirmed yet shows nothing, however the tool words it. A test asks all 114 write tools, with no project open and nobody signed in, and fails when one reads as done; a new tool is asked on the day it is registered. It found more than this item named: starting, stopping and restarting a demo always said done, and now answer from whether the demo's terminal is open and its port is in use. Also fixed: an apply_updates that applied nothing, a storefront update that could not be finished, a creation that was not there to stop, and a refused change to site admins or readers. A question about a datapack (a Commerce change that would leave it behind, a restore with no point named) shows nothing. Read and tested, not seen live: release test 14.7.
- 2026-12-09  Released in v1.0.0-beta.154
