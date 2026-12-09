---
id: DI-29
kind: fix
area: data-installer
needs: []
value: med
status: shipped
---

# A copy to the Data Installer where every data type fails names no reason

Filed 2026-12-01. Found in the PL-124 slice 5 step 1 review, and declined there as out of scope.

## The problem

When "Copy to the Data Installer" copies some data types, the SC sees each failed type and why
(`CopyToInstallerButton.tsx`, `notCopied`). When it copies none, the SC sees only "It was not
copied: No data type could be copied." and no reason for any type.

Two causes:

- The copy handler answers `success: false` with that one sentence when nothing was stored
  (`datapackLibraryHandlers.ts`, about line 435), though its `data` still carries `failed` with
  each reason.
- `useDataInstallerRequest` sets `value` only on success, so the button never sees `failed` then.

## Recommendation

Keep `success: false`, and let the button read the per-type reasons on a failed answer too: the
hook exposes the failed answer's `data`. The per-type lines already go through `storeRefusal`, so
one rule says why on both paths. The other way (the handler folds the lines into its `error`)
would decide the words in two places.

## Tests

- Every type fails: each type's line shows, through `storeRefusal`, and the button stays.
- Some types fail: unchanged.

## Shipped so far

- 2026-12-03  Built. The request hook keeps what a refusal carried (refused), and Copy to the Data Installer names every data type and why when none was copied. Add from File had the same gap (none could be stored) and now lists them too. Not seen live.
- 2026-12-09  Released in v1.0.0-beta.154
