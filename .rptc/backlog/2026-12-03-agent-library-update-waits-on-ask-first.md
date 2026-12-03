---
id: EDS-112
kind: question
area: eds
needs: []
value: med
status: backlog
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
