---
id: EDS-130
kind: fix
area: eds
needs: []
value: med
status: built
---

# An update that worked shows green; the local copy gets a quiet note

Filed 2026-12-09 from an SC's update run (beta.154), screenshots seen by the owner.

## What the SC saw

After applying block and template updates, each project showed an orange warning on its
last update row: "4 files brought up to date. Left as it is: it has a local change GitHub
does not have." on a block library row, and "Left as it is: it has a local change GitHub
does not have." on the template row. The updates had reached GitHub. Only the project's
local storefront copy (the clone on the SC's Mac, refreshed by
`src/features/updates/services/localStorefrontRefresh.ts`) was skipped, because one file
there differed from GitHub. The log named `scripts/__dropins__/tools/lib/aem/assets.js`
in both projects.

So a successful update read as a partial failure: the local-copy outcome is drawn on the
update item's row, in the warning colour, without saying it is only the copy on this Mac.

## Likely cause of the local change (unverified)

That file is the one Demo Builder's `aem-assets-sku-sanitization` code patch edits on
GitHub. The storefront's `postinstall` (`npm run install:dropins`) copies Adobe's unpatched
file from `node_modules/@dropins` over it, so any `npm install` in the local copy undoes
the patch there. Demo Builder never runs `npm install` in the storefront. Falsifying check
on the SC's Mac: `git diff` on that file; if it only removes the patch, this is the cause.

## Owner decision (2026-12-09)

"Green + quiet note": an update that worked shows green. Underneath, a plain note, not a
warning, says the copy on this Mac was not refreshed because a file there was changed, and
that the storefront itself is updated. A button offers to replace the changed file with
GitHub's version, asking first and naming the file. Never discards silently (a user's own
edits are never overwritten).

## Surfaces

- The Updates window's result rows (every row kind that can carry the local-copy outcome).
- The agent surface: the update tools say the same thing in words, and the agent can do
  what the button does (with confirmation).

## Shipped so far

- 2026-12-09  docs(plans): beta.155 tests for EDS-129 and EDS-130; both built (`51cd14d2f`)
- 2026-12-09  Merge branch 'fix/eds-130-local-copy-note' into develop (`a02e89078`)
- 2026-12-09  fix(updates): an update that reached GitHub stays green; the local copy gets a quiet note (`899ae14b8`)
- 2026-12-09  docs(backlog): EDS-130 update local-copy outcome as a quiet note (`1e7a308a5`)
