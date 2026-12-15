---
id: EDS-139
kind: fix
area: eds
needs: [EDS-133]
value: med
status: backlog
---

# Other GitHub API writes still leave the local copy behind

<!-- Do NOT template this body. Items vary because the work varies; the
     provenance, the measurements and the caveats are what make an item useful
     months later. The frontmatter carries the structure so the prose need not. -->

Filed 2026-12-15, the gap left open by EDS-133.

## The gap

EDS-133 brings the project's local storefront copy level with GitHub after config sync (creation
and republish) and after a reset, through `levelLocalCopy`
(`src/features/updates/services/localCopyLevel.ts`). It covered only those because only those were
measured. Every other place the extension commits to the storefront repository through GitHub's
contents API still leaves the copy behind, so the next local push (an agent's block tools, the push
hook, Sync Storefront) starts from a stale copy.

Writers found by `grep createOrUpdateFile|pushFiles` over `src/` on 2026-12-15 (not yet sorted by
which run after the local copy exists):

- `src/features/eds/services/brandAssetPublisher.ts` (brand assets)
- `src/features/eds/services/quickEditPublisher.ts` (quick edits)
- `src/features/eds/services/storefront/storefrontUpToDate.ts` (storefront repair commits)
- `src/features/eds/services/storefront/storefrontCodeBlocks.ts` (`head.html`, `delayed.js`)
- `src/features/eds/services/demoPackage/sharedDemoFile.ts`
- `src/features/eds/services/patches/codePatchPipelineHelpers.ts` (code patches)
- `src/features/eds/services/storefront/zipStorefrontImport.ts`
- `src/features/eds/handlers/storefrontSetup/storefrontSetupPhase2.ts` and `adoptEmptyRepo.ts`
  (creation, likely before the local copy is cloned: check)

The push door now recovers on its own (EDS-133 taught `bringCopyUpToGitHub` that a file identical
to GitHub's is no conflict, and EDS-134 rebases a refused push once), so this is a stale-copy
problem for the SC and their agent reading old files, not a hard failure.

## Recommendation

Level once at the end of each SC action that wrote through the API, not inside each writer: the
leveller is safe to call twice and does nothing without a token or a git copy. Use
`call-path-audit` to find each action's single door and put the call there, the way config sync and
reset do. Skip the creation-time writers if the copy is cloned after them. One real-git test per
door: run the action, then a local push succeeds.
