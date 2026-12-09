---
id: DI-30
kind: fix
area: data-installer
needs: []
value: low
status: shipped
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

**Owner, 2026-12-03:** asked "May Demo Builder delete a datapack from the Data Installer when this same copy
created it and nothing landed in it?", the answer was "Yes, in that case only". It never deletes a datapack
that was there before or that holds any data.

Loading a file into the Data Installer (Add from File, also switched off there) can leave an empty datapack
the same way. The answer names the copy, so that door is as it was (DI-31).

**Known gap:** the Data Installer has no "delete only if empty". If a colleague adds data to the new, empty
datapack between the last question and the delete, their data goes with it. The owner was told of it before
saying yes to putting this on develop (2026-12-03).

## Shipped so far

- 2026-12-03  Built. A copy where nothing landed deletes the empty datapack it created, so it can be copied again (emptyInstallerCopy.ts). Only when this copy created it, the Data Installer itself refused every data type, and the Data Installer, asked again, says it holds nothing. Otherwise it stays, and the SC reads that it may still be there. Tests only: no live call was made.
- 2026-12-09  Released in v1.0.0-beta.154
