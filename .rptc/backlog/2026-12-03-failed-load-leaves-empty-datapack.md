---
id: DI-31
kind: fix
area: data-installer
needs: []
value: low
status: shipped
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

**Owner, 2026-12-03:** asked "May a file load delete its own empty datapack from the Data Installer, under the
same rules as the copy?", the answer was "Yes, same rules". The question said: "Only one this same load
created, where nothing landed and the Data Installer says it is empty."

## Shipped so far

- 2026-12-03  Built. A file load into the Data Installer where nothing landed deletes the empty datapack it created, through the copy's own function and rules (emptyInstallerCopy.ts). When that can't be told, the datapack stays and the SC reads that it may still be there. A load or a copy that the Data Installer refuses to start no longer says one may be left. Tests only: no live call was made, and nobody meets it until the switch is on.
- 2026-12-09  Released in v1.0.0-beta.154
