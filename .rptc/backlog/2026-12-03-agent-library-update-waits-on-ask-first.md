---
id: EDS-112
kind: fix
area: eds
needs: []
value: med
status: shipped
---

# Should an agent's confirmed update replace library blocks when the setting is Ask First?

Filed 2026-12-03, from EDS-91. It needs the owner's decision.

`demoBuilder.blockLibraries.syncBehavior` is **Ask First** unless an SC changes it. In the Updates window
that asks the SC. An agent's `apply_updates` with `confirm: true` has nobody to ask, so it changes no
block and lists the library under `categories.addon.deferred` (`updateApplyService.ts`, `applyAddons`).
So with the setting as shipped, an agent can never apply a library's update.

The reason was that an update might write over blocks the SC had edited. Since EDS-91 it cannot: a block
is replaced only when its files are exactly the library's. And VS Code already asks the SC before an
agent's confirmed call runs.

**Recommended:** under Ask First, let the agent's confirmed call apply it, as the SC's yes is already in
hand. **Off** still changes nothing.

## Shipped so far

- 2026-12-03  Built (owner: "Yes, that confirmation is enough"). With the setting on Ask First, an agent's confirmed apply_updates replaces the blocks nobody changed, with no second question; VS Code's confirmation now says so. Off still changes nothing, and is no longer counted as applied. The generated AI files said nothing about this. Live test 16.2.
- 2026-12-09  Released in v1.0.0-beta.154
