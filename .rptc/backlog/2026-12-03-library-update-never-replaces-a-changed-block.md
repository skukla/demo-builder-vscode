---
id: EDS-91
kind: fix
area: eds
needs: []
value: high
status: shipped
---

# A block library update never replaces a block the storefront already has

Filed 2026-12-03, found while working out how a Bodea block fix (EDS-80, EDS-81) reaches storefronts
that exist today. It does not.

Check for Updates offers a library's new release when a file under `blocks/` changed
(`addonUpdateChecker.ts`, `changesNothingInstalled`). Applying it runs the same installer as creation
(`updateCore.ts`, `applyBlockLibraryUpdateResolved`), and that installer skips every block folder the
storefront already has (`blockCollectionHelpers.ts`, `installBlockCollections`: "only ADDS new
blocks"). Nothing is copied, yet the library's `commitSha` and `version` are saved as the new ones.
So the SC sees an update, applies it, and still has the old block. The next check says the library is
up to date. Only a new project or a reset gets the fix.

EDS-28 noted this on 2026-10-05 and did not fix it.

**Fix (recommended).** Replace a block's files when they are still exactly the library's files at the
recorded commit, and leave and name a block the SC changed. `blockLibraryRemoval.ts` already makes
that comparison (git blob sha at the recorded commit); use the same one. One trap: projects updated
before this fix have a recorded commit newer than their files, so every changed block would look
edited by the SC. Compare those with the library's earlier releases too, or they stay stuck.

## Shipped so far

- 2026-12-03  Applying a library's update replaces, in one commit, every block whose files are exactly the library's at the newest, the recorded or one of the last 30 commits of that block, Demo Builder's own fixes allowed for. A block the SC changed, or one that can't be judged, stays and is named in the window and to an agent. A project an earlier update wrongly recorded as current is offered the update. Read-only check on the owner's projects: the one with Bodea Blocks would get exactly five blocks, every other project nothing. Undo is reverting the one commit on GitHub. Live test 16 in the beta.154 plan.
- 2026-12-03  Found beside it and fixed: Check for Updates saved a project from a copy it had read before its GitHub calls, when it first found which Adobe code a colleague's demo is built on. Anything saved meanwhile was undone, and Check Again could make that project the open one. It now writes only that fact, on the project as it is at that moment.
- 2026-12-09  Released in v1.0.0-beta.154
