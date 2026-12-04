---
id: PL-80
kind: feature
area: platform
parent: PL-81
needs: []
value: med
status: shipped
plan: pl-80-updates-modal
---

# Check for Updates in a modal, with the updates already ticked

Filed 2026-10-16 from the release-candidate walk. The owner's concern: the update picker
is hard to use. Two questions to answer:

1. Would a modal be easier than VS Code's picker?
2. Should the updates that need applying start ticked, so the SC only has to confirm?

## What it does today (read 2026-10-16)

- `checkUpdates.ts` `showMultiProjectUpdatePicker` opens VS Code's multi-select list
  (`showQuickPick`, `canPickMany`) over EVERY project with a pending update, one row per
  update: extension, components, EDS template, block library installs, add-ons, fork syncs.
- Only the OPEN project's rows start ticked (`picked: isCurrent` in `updateTypes.ts` and
  `checkUpdates.ts`); fork syncs always start ticked. Every other project's rows start
  unticked, so an SC updating more than one project ticks each row by hand.
- Rows name the project by its folder name (`project.name`), not its title; the same fix
  `getProjectDisplayName` made elsewhere on 2026-10-15/16 applies here.
- The results arrive as separate notifications afterwards; the progress modal pattern
  (PL-59) is not used.

## Direction to decide

- A modal on the dashboard (or projects list) that groups updates by project, every
  needed update ticked, with one Apply, told in the shared progress modal
  (`OperationProgressModal`), as Configure's Republish now is.
- Or keep the picker and change only the pre-ticking and the names. Cheaper; does not
  address "hard to use" if the list itself is the problem.

Recommendation: the modal, with everything pending ticked by default. The picker cannot
group by project or show what each update does, and its results land as notifications.
The agent's `apply_updates` keeps working against the same apply service either way.

## Shipped so far

- 2026-10-20  docs(updates): Check for Updates is the Updates modal (`2fb36aeb3`)
- 2026-10-20  feat(updates): Check for Updates opens the Updates modal; the picker goes (`733184753`)
- 2026-10-20  feat(projects-dashboard): the Updates modal (`07383bd19`)
- 2026-10-20  refactor(ui): CheckboxRow, the API picker's row as a shared component (`1d5c72388`)
- 2026-10-20  feat(updates): the projects list checks and applies updates for the modal (`5abbdcd96`)
- 2026-10-20  feat(updates): the shared apply asks a person when there is one (`a7ebe9754`)
- 2026-10-20  feat(updates): the Updates modal's rows, and the ticked ids back as a selection (`af1c18934`)
- 2026-10-20  refactor(updates): one update check for one project or many (`631a5141d`)
- 2026-10-20  chore(updates): lock in the cast the auto-updater took with it; name it in words (`e6414cfed`)
- 2026-10-20  fix(projects-dashboard): the Updates window keeps one height from checking to result (`426f8b74c`)
- 2026-10-20  feat(updates): the notification checks again; the modal only replaces the picker (`47e5fa3de`)
- 2026-10-20  feat(projects-dashboard): the Updates window reads like the other modals (`4e24547f0`)
- 2026-10-20  refactor(ui): SectionLabel and LeadText, the modal text styles five modals share (`970f0e118`)
- 2026-10-20  fix(updates): the Adobe MCP update check reads npm, which publishes it (`0c45f6952`)
- 2026-10-20  test(visual-baseline): the harness answers the projects list's updates request (`b6549c87b`)
- 2026-10-20  feat(projects-dashboard): Updates groups are closed project panels; a redeploy waits for a tick (`e176539cd`)
- 2026-10-20  feat(projects-dashboard): Updates rows say what they change, and the list stays one size (`1ae2daded`)
- 2026-10-21  fix(updates): drop the "1 of 2" count beside each group (`1a47d8d78`)
- 2026-10-21  fix(updates): a click during the background check joins it (`92ca64e5a`)
- 2026-10-21  feat(updates): show the apply run row by row in the Updates modal (`a1030f6db`)
- 2026-10-21  refactor(ui): move the Prerequisites status icon to core as StepStatusIcon (`f86175b12`)
- 2026-10-21  feat(updates): ask under the row, run project by project, keep the local copy step (`8b38508b5`)
- 2026-10-23  feat(eds): every known fix reaches every storefront; the report is a window (`9a83d0c7e`)
- 2026-10-24  feat(updates): open every group when 3 updates or fewer are waiting (`f9a716576`)
- 2026-10-24  fix(updates): ask about a clash in plain words, one choice per line (`327b161d0`)
- 2026-10-24  fix(updates): ask about a clash the way an SC would say it (`3754bdf18`)
- 2026-10-24  fix(updates): say what happens next at the end of a run, not why (`61458169b`)
- 2026-10-24  fix(updates): compare full file ids when finishing a fixed clash (`bf437958d`)
- 2026-10-24  fix(updates): Apply checks again when the list it was shown is gone (`7c831e0aa`)
- 2026-10-30  fix(updates): Review opens the Updates window when a dashboard is open (`18c6cf9a1`)
- 2026-10-30  fix(projects-list): a second open during the page load joins it (`79d8ea5cd`)
- 2026-10-30  Merge parity/g7-review-opens-updates: Review opens the Updates window; one projects-list load at a time (`57e721304`)
- 2026-11-20  Released in v1.0.0-beta.153
