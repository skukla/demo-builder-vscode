---
id: DI-31
kind: fix
area: data-installer
needs: []
value: low
status: backlog
---

# Add from File can leave an empty datapack in the Data Installer

Filed 2026-12-03, from DI-30. Read from the code, not seen live. No one can meet it today: a file can go into
the Data Installer only when `INSTALLER_WRITES_SHOWN` (`src/features/data-installer/installerWrites.ts`) is
on, and it is off.

Loading a file there creates the datapack first and sends its data types after, as a copy does. When every
type is refused, the empty datapack stays, and loading the file again is refused because a datapack with that
name is there. `removeIfEmpty` (`handlers/datapackZipHandlers.ts`) takes an empty one away only in My
Datapacks.

DI-30 fixed this for the copy, with `removeEmptyInstallerCopy` (`services/emptyInstallerCopy.ts`). The owner's
yes of 2026-12-03 names the copy only.

**Question for the owner:** may a file load delete its own empty datapack from the Data Installer, under the
same rules as the copy? **Recommendation:** yes, through the same function. Settle it before the switch is
turned on.
