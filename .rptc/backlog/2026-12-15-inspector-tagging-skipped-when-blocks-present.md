---
id: EDS-138
kind: fix
area: eds
needs: []
value: med
status: backlog
---

# Inspector tagging is logged as applied but never committed when every block is already there

Filed 2026-12-15, noticed while working EDS-136. It was there before that change.

## What happens

Storefront setup hands the inspector tagging files to `installBlockCollections` as
`additionalTreeEntries`, so they land in the same commit as the library blocks
(`storefrontSetupPhase2.ts`, the `installBlockCollections(...)` call).

When every library block is already in the storefront (the template ships them all, or a
creation retry finds the blocks an earlier attempt copied), `installBlockCollections`
returns early with success, before the step that appends `additionalTreeEntries` and makes
the commit (`blockCollectionHelpers.ts`, the "All N blocks already present" branch). So the
inspector files are never written.

Setup then logs `All blocks already present in destination — skipped copy, applied
inspector tagging`, which is not true. The standalone path that installs tagging with no
libraries (`applyStandaloneInspectorTagging`) is not reached either, because that `else if`
runs only when no libraries are selected.

Read from the code only. Not checked on a live storefront: on a retry the earlier attempt
may already have committed the inspector files, so the visible effect may be limited to
storefronts whose template already ships every selected library block.

## Recommendation

Commit the inspector entries in the installer's all-present branch: when
`additionalTreeEntries` is non-empty, make the same single commit with only those entries
instead of returning before the commit. That keeps one commit path for the files the
caller asked for, and leaves setup's log line true. Add a test in
`tests/features/eds/services/` that runs the all-present case with extra entries and
asserts the commit carries them.
