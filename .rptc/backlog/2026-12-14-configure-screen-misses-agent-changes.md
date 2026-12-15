---
id: AI-101
kind: fix
area: ai
needs: []
value: med
status: built
---

# An open Configure screen misses the agent's changes

Filed 2026-12-14, from the beta.155 walk (test 14.2 step 4). The owner had Configure open on a
throwaway storefront project while the agent's `remove_custom_block_library` took a custom block
library off it. The project file lost the library, but the open Configure screen still showed it,
ticked, until it was opened again. The owner asked: "Shouldn't the configure screen have updated when
the agent de-selected and/or removed the library?"

Checked 2026-12-14: Configure reads the project once when it opens. Nothing in `src/core/state/`
announces a saved project (no project-changed event was found by grep), so no open screen learns of a
change an agent makes. The dashboard has `ProjectDashboardWebviewCommand.refreshStatus()`, which the
Configure save calls; agent tools do not call anything equivalent for Configure.

Owner's decision 2026-12-14: file it now, fix it after the walk.

Scope to decide when picked up: one "project saved" signal that every open project screen (Configure,
dashboard, integrations, datapacks) re-reads on, rather than a call from each tool. A Configure screen
with unsaved edits must not have them thrown away by the re-read: say so, or merge.

## Design (2026-12-14)

**The signal already exists.** The 2026-12-14 check above was wrong: `StateManager.onProjectChanged`
(`src/core/state/stateManager.ts`) fires at the end of every `saveProject`, which is what every agent
tool calls. The dashboard already re-reads on it (`extension.ts`, `ProjectDashboardWebviewCommand.pushStatus`,
since 2026-10-17). So no new event and no call from any tool: the screens that miss changes subscribe.

Its one gap, left as it is: `saveProjectConfigOnly` (a save to a project that is not the open one) fires
nothing, so a screen open on a project that is no longer current still misses a change made to it.
Agent tools act on the current project, so they are not affected.

**Configure.**
- Extension: `BundledPanelCommand.onOwnProjectSaved` filters the signal to the project the screen is
  for (AI-15 keeps a screen on its project after the current one moves). Configure subscribes for the
  panel's life and pushes `projectSaved` with no payload, except while its own Save is running, which
  would only redraw what the SC just saved. A `configure-reload` request returns the screen's data
  read fresh (`getInitialData`, the same read opening the screen does).
- Webview: `ConfigureRoot` marks the screen out of date on `projectSaved`. While the screen is
  settled (no unsaved edits, no save, deploy, republish window or question open), it asks for
  `configure-reload` and redraws from it, as re-opening Configure does (`initKey.ts`). The screen
  says whether it is settled. Unsaved edits are any field value that differs from the last save,
  an authoring or Admin choice not yet saved, or the block library picker touched since the last
  save (the picker now forgets its touch on Save, as the field values already did).

**With unsaved edits (owner's decision).** As built: the edits are kept, nothing is said, and the
screen redraws from the project once they are saved or undone. The risk: a block library ticked on
the stale screen, then saved, puts back one an agent removed. Recommended: also one note line over
the footer while the screen is out of date and has edits: "This project was changed outside
Configure. Your edits are kept; Save to see the changes." Integrations and Datapacks screens: not
subscribed yet; the same `onOwnProjectSaved` serves them.
