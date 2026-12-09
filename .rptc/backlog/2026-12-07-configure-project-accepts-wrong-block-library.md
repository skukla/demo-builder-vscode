---
id: EDS-116
kind: fix
area: eds
needs: []
value: med
status: shipped
---

# configure_project accepts a block library the storefront cannot take, and says nothing

Filed 2026-12-07, seen in the beta.154 live tests. For beta.155.

On a Starter storefront, `configure_project` accepted the Isle5 block library without a word, and the
update check then said "up to date". Separately, a newly added Demo Team library's blocks reached the
repository but not the palette until Refresh Blocks.

## Why, checked in the code

- The catalog says who can take a library: Isle5 has `onlyForPackages: ["isle5"]`
  (`src/features/components/config/block-libraries.json:33`; Bodea and BuildRight likewise).
- `configure_project` stores the ids as given, with no catalog or package check, unknown ids included
  (`src/features/ai/server/configureProjectTool.ts:152-155`).
- The install skips it silently: `if (!isBlockLibraryAvailableForPackage(libraryId, packageId)) continue;`
  (`src/features/updates/services/blockLibraryInstall.ts:60-61`, rule in
  `src/features/components/services/blockLibraryLoader.ts:159-163`). With nothing else pending,
  `apply_updates` answers `{ upToDate: true, available: 0 }` (`src/features/ai/server/applyUpdatesTool.ts:168`).
- The palette: the `apply_updates` install (`blockLibraryInstall.ts:143-170`) commits the blocks and
  saves the record but never calls `refreshBlockLibraryHeadless`. Only Configure
  (`configureBlockLibraryExecutor.ts:85`), the Refresh Blocks command and its handler call it.

## Fix direction

Refuse (or name) a library the project's package cannot take, at `configure_project`, with the
package that can. Have the install path rebuild the palette sheet the way Configure does.

## Shipped so far

- 2026-12-07  docs(backlog): mark the beta.154 fixes merged to develop as built (`9fa0f8844`)
- 2026-12-09  Released in v1.0.0-beta.154
