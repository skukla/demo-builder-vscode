---
id: DI-30
kind: fix
area: data-installer
needs: []
value: low
status: backlog
---

# A copy to the Data Installer where nothing landed leaves an empty datapack behind

Filed 2026-12-03, from the review of DI-29. Read from the code, not seen live. No one can meet it today:
the Copy button is switched off (`INSTALLER_WRITES_SHOWN` in
`src/features/data-installer/installerWrites.ts`). Settle it before that switch is turned on.

`writePackToStore` (`src/features/data-installer/services/datapackTransfer.ts`) creates the datapack in the
Data Installer first and sends its data types after. When every type is refused, the empty datapack stays.
The button stays too, but a second press is refused, because a datapack with that name is already there.

Add from File removes the empty one (`removeIfEmpty` in `handlers/datapackZipHandlers.ts`), but only in My
Datapacks: Demo Builder never deletes from the Data Installer, which other teams share.

**Question for the owner:** may Demo Builder delete a datapack from the Data Installer when this same copy
created it and nothing landed in it? **Recommendation:** yes, in that one case only. The other way is to let
a second press send into the empty datapack.
