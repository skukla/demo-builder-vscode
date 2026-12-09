---
id: EDS-118
kind: fix
area: eds
needs: []
value: med
status: shipped
---

# An agent cannot remove a catalog block library

Filed 2026-12-07, seen in the beta.154 live tests. For beta.155.

An agent unticked a catalog block library through `configure_project`. The choice was recorded and
the blocks stayed in the repository. They come out only when a person presses Save on the Configure
screen.

## Why, checked in the code

- `configure_project` only records the list: `project.selectedBlockLibraries = input.blockLibraries`
  (`src/features/ai/server/configureProjectTool.ts:152-155`), then saves. Its own schema text says
  "This records the choice; on an existing storefront, apply_updates then installs the blocks".
- `apply_updates` only installs (`src/features/updates/services/updateApplyService.ts:277-298`).
  `blockLibraryUninstall.ts:18-19` says so: Check for Updates does not offer removals.
- `remove_custom_block_library` leaves catalog libraries out on purpose:
  `!isCatalogBlockLibrary(lib.source)` (`src/features/ai/server/blockLibraryTools.ts:87-89`).
- The removal itself lives behind Configure: `findUnselectedInstalledBlockLibraries` and
  `applyBlockLibraryUninstall` (`src/features/dashboard/services/configureBlockLibraryWork.ts:75-79`,
  `:137-150`), reached through `runPendingBlockLibraryWork`
  (`src/features/dashboard/commands/configureBlockLibraryExecutor.ts:122-156`).

So the agent surface has no door to the removal the human surface has. The only agent route is
`remove_block_from_library`, one block at a time, which leaves the library record as it was.

## Fix direction

Give the agent the same door: let an unticked catalog library reach `runPendingBlockLibraryWork`
(from `configure_project`, or by letting `remove_custom_block_library` take catalog libraries). One
path, per `call-path-audit`: reuse Configure's executor, do not add a second removal.

## Shipped so far

- 2026-12-07  docs(backlog): mark the beta.154 fixes merged to develop as built (`9fa0f8844`)
- 2026-12-09  Released in v1.0.0-beta.154
