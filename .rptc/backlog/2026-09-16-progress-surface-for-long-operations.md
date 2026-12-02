---
id: PL-59
kind: feature
area: platform
needs: []
value: high
status: shipped
plan: operation-progress
---

# A long operation should say what it is doing, not just spin

Adding an integration runs for minutes — subscribe the Adobe APIs, fetch and install the
app, deploy it, and for a bound pair do all of that twice, then install into Commerce. The
SC sees one VS Code progress notification with one line of text. Owner, 2026-09-16: that
gives us "no ability to tell them anything useful about what's happening".

The same is true of the other long operations: project creation, project edit, reset, and
component updates.

## We have already solved this once

Storefront setup does not use a notification. It renders a phase, the current message, a
sub-message, and a STATIC expectation line per phase — "how long it usually takes, or what
it is waiting on", from the 2026-08-22 loading-message audit (`StorefrontSetupStep.tsx`,
`getHelperText`). Integrations got the thin version instead, and the two surfaces drifted.

The plumbing for the richer version already exists: the runner emits progress at every step
through `deps.onProgress`, and the storefront pipeline already pushes phase payloads to a
webview. What is missing is the presentation and the phase vocabulary.

## Open: the shape (the owner wants to discuss this)

Options, with what each costs:

1. **Blocking modal reusing the loading spinner.** What the owner first suggested. Right when
   the surface has nothing else to offer and the wait is short; wrong for a multi-minute
   deploy, because it traps the dashboard while the SC waits.
2. **The card expands into a progress view** (recommended by the assistant): phases,
   current step, expectation line, terminal state with actions. Non-blocking, matches
   storefront setup, and the card is already where the SC is looking.
3. **A dedicated progress panel or drawer** shared by every long operation. Most room, most
   work, and it moves attention away from the thing being changed.

Whatever is chosen has to answer:

- **Phases.** Adding the ERP pair is: subscribing APIs → fetching the ERP → deploying the
  ERP → fetching the integration → deploying it → installing into Commerce. Each needs a
  name an SC understands and an honest expectation.
- **Failure.** A terminal state that stays put, names the reason, and offers Debug Logs and
  Retry — not a notification that fades.
- **The agent path.** The same operation can start from an MCP tool with no webview open, so
  a notification (or the existing progress channel) has to remain the fallback.
- **Reopening.** Closing and reopening the panel mid-run must re-render the current phase.
  There is an in-flight registry for card labels already (`progressRegister.ts`).
- **One component.** Storefront setup, integrations and long project edits share it, or the
  drift that produced this item happens again.

## Where

`appBuilderComponentHandlers.ts` (the current `withProgress` for add/remove/redeploy),
`StorefrontSetupStep.tsx` (the pattern to reuse), `progressRegister.ts`, and the webview
surfaces that host the cards.

## Merging develop into this branch: the wording rule (settled 2026-09-23)

A merge of develop into `feature/erp-integration` conflicts on 257 hunks, and 64 of
them differ ONLY inside string literals — the progress lines a person reads. Both
sides have tests pinning their own version, so it cannot be left to whichever file
git happens to favour.

**This branch's wording wins, every time.** Develop never rewrote those labels: its
only change to them was `8b36cf337 style: no text ends in an ellipsis`. This branch's
came from `8b1d6a82d feat(progress): say it in the SC's words, everywhere they watch`
— one deliberate pass over every progress line, reviewed with the owner, trading our
vocabulary for theirs. Develop's side is the OLD text minus its ellipsis.

Taking develop there would revert that pass while looking like a routine merge
resolution, which is exactly why it is written down rather than decided again at
the keyboard. The remaining 158 hunks differed in code structure and were read one
at a time; `adobeOrgServices.ts` was the one to be most careful with, because it
held the credential-APIs fix that develop did not have. The merge has since landed:
the ERP branch's merges (e.g. `f56809a9d`) are in develop's history.

## Shipped so far

- 2026-09-16  docs(backlog): PL-59 — a long operation should say what it is doing (`70a5e92de`)
- 2026-09-19  feat(integrations): an integration operation shows its progress in a modal (`2dc065487`)
- 2026-09-19  Merge feature/operation-progress: an integration operation shows its progress in a modal (`f2282ce25`)
- 2026-09-19  Merge develop into feature/erp-integration: the progress modal and Adobe project rename (`8202fe725`)
- 2026-09-19  feat(integrations): the progress modal hands over to a notification and holds still (`469df755e`)
- 2026-09-19  Merge feature/operation-progress into feature/erp-integration: the reviewed progress modal, to try on Bodea (`9b3797614`)
- 2026-09-19  Merge feature/operation-progress into feature/erp-integration: notifications show the short stage name (`e3ab4c8fa`)
- 2026-09-19  test(integrations): assert the stage-length list is empty strictly (`58148cec3`)
- 2026-09-19  fix(integrations): a background notification shows the short stage name (`4bfc567a8`)
- 2026-09-19  feat(integrations): a pair's progress says which of the two it is on (`85dcac596`)
- 2026-09-19  docs(plan): PL-59 phase 2, one progress model for the whole extension (`65140fa69`)
- 2026-09-19  docs(plan): record the owner's PL-59 decisions: start/stop are short, 10 seconds (`ae2ba1e23`)
- 2026-09-19  docs(plan): an agent's project delete is local only by design; the cloud question moves out (`7aba0fa2c`)
- 2026-09-19  feat(progress): one progress model any screen can use (PL-59 phase 2, slice 0) (`ffea18c69`)
- 2026-09-19  Merge feature/operation-progress into feature/erp-integration: the shared progress model (`16aa56557`)
- 2026-09-19  feat(mesh): deploy the API Mesh into the progress modal (`edcb05cc9`)
- 2026-09-19  Merge feature/operation-progress: the mesh deploy on the progress modal (`d6b501bb0`)
- 2026-09-19  feat(progress): keep a long operation visibly moving (`1cd8db837`)
- 2026-09-19  perf(app-builder): stop paying a minute for a question Adobe won't answer (`072095629`)
- 2026-09-19  feat(progress): say it in the SC's words, everywhere they watch (`8b1d6a82d`)
- 2026-09-19  feat(reset): a reset narrates into the progress modal (`9d10ab2da`)
- 2026-09-19  refactor(ui): put class names where the bundle scan can read them (`2d68b8e9a`)
- 2026-09-20  feat(dashboard): the storefront buttons narrate into the progress modal (`cf1e57b0b`)
- 2026-09-20  feat(destination): the move narrates, and says which integration it is on (`a6f78c845`)
- 2026-09-20  feat(progress): the modals that already show progress can be left running (`539cc6e37`)
- 2026-09-20  feat(ai): the agent paths that ran steps now say them (`3391bac33`)
- 2026-09-20  test(ai): the delete tool's phase test joins its own suite (`190f2e3ca`)
- 2026-09-20  feat(wizard): the creation screens read from the shared stage table (`15b0e7545`)
- 2026-09-20  feat(commands): the palette's notifications follow the wording rules (`14682f77e`)
- 2026-09-20  feat(lifecycle): start, stop and restart leave the tile to say it (`7d536f878`)
- 2026-09-20  docs(plan): PL-59 phase 2 — all ten slices built (`01f8981c3`)
- 2026-09-20  test(sop): pin which surface a long operation opens (`39b31e361`)
- 2026-09-20  fix(ui): results are messages, and the private-browser wait is written once (`00593ce38`)
- 2026-09-20  feat(ui): a question the work is paused on is asked in the modal (`cc117bf3d`)
- 2026-09-20  feat(ui): the modal owns the form, not just the question (`412644cd1`)
- 2026-09-20  feat(ui): a modal keeps the height of its tallest state (`c45cacfd9`)
- 2026-09-20  fix(dashboard): a status read asks nothing (`995d71c76`)
- 2026-09-20  feat(ui): an operation ends on its result, then the modal closes itself (`9a7ccac27`)
- 2026-09-20  feat(ui): the running clock is written out, and the success closes quicker (`485592d0a`)
- 2026-09-20  fix(ui): one clock per wait, and the ERP reset opens the modal (`f21927236`)
- 2026-09-20  fix(eds): the edit wizard derives the DA.live site, like every other reader (`fa3f8e009`)
- 2026-09-20  fix(eds): the DA.live org falls back to the repo owner, everywhere (`30bc6a865`)
- 2026-09-20  fix(eds): three more places the DA.live pair was read raw, and a check to hold it (`1999392ed`)
- 2026-09-20  fix(ui): Retry on a failed add re-runs the ADD (`ded858dda`)
- 2026-09-20  feat(auth): retry a transient Developer Console failure once (`a88a0b399`)
- 2026-09-23  docs(backlog): the wording rule for merging develop into the ERP branch (`48c6d01ab`)
- 2026-10-03  Reconciled 2026-10-03 (second pass): the 'Open: the shape' section is answered: the progress modal is built and phase 1 shipped in beta.148.
- 2026-10-09  fix(integrations): a card action's notes and its confirms stay in the progress modal (`51a4c81e5`)
- 2026-10-16  feat(progress): one clock for the whole run, and "Took ..." at the end (`6d5fc46ca`)
- 2026-10-16  fix(progress): steady lines, short by design, that read on their own (`dccfd2cfa`)
- 2026-10-16  feat(progress): deleting an Adobe project names its steps from the table (`89b8c0694`)
- 2026-10-16  feat(progress): a build check keeps every flow on the one step vocabulary (`557e5a11b`)
- 2026-10-16  feat(progress): counts off the step line, integration deploys folded, reset and updates in the table (`23e854b35`)
- 2026-10-16  feat(progress): project creation and storefront setup show numbered steps (`52f49b7b5`)
- 2026-10-16  feat(progress): Republish shows real steps on every surface it runs from (`b7c9966eb`)
- 2026-10-16  fix(progress): one notification for nested work, and the agent's Refresh Blocks names its steps (`f2027e719`)
- 2026-10-16  feat(progress): Sync Storefront, Refresh Blocks and Delete show real steps (`9fb91b5fb`)
- 2026-10-16  feat(progress): one name per storefront job, counts on the line under the step (`e9f2a4abb`)
- 2026-10-16  test(sop): the reset's two dialogs moved two and three lines (`0492d0d1a`)
- 2026-10-16  feat(reset): eleven steps an SC can name, each with what it is doing under it (`42ee02879`)
- 2026-10-31  fix(auth): a late Sign In still signs in, and DA.live asks in modals (`505b69c04`)
- 2026-10-31  fix(auth): "already signed in" asks in a modal, with no second Cancel (`e4ee529ed`)
- 2026-11-20  Released in v1.0.0-beta.153
