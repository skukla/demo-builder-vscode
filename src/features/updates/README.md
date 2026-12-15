# Updates

Pulls extension and Headless storefront updates from GitHub Releases. A mesh, ERP or integration in a repository the
builder owns updates to its newest release, by the integration update check.

## Check for Updates: the notification checks, the modal replaces the picker (PL-80)

Run by the SC, `demoBuilder.checkForUpdates` checks the extension's own release and every
project in a "Checking for updates" notification (`commands/checkUpdates.ts`), through
`services/allUpdates.ts` and the same `computeUpdateSelections` the agent's `apply_updates`
uses. Nothing waiting says "Demo Builder is up to date". Anything waiting is handed to the
Updates modal (`presentUpdates`, `handlers/updatesModalHandlers.ts`), which opens on Your
Projects (`projects-dashboard/ui/components/UpdatesModal.tsx`) with every update grouped
under Demo Builder, each project and the template repositories, all ticked except what
cannot be applied from here and an integration pair, which starts unticked because
applying it redeploys to Adobe with nothing asking first. Each group starts closed, saying
how many of its rows are ticked and how many wait for the SC; its name opens it, and the
checkbox beside it ticks or unticks the whole group. The modal never checks itself.

Apply (`applyUpdates`) runs the ticked rows, against the check they came from, through the
same `applyUpdatesHeadless` the agent uses, told in the screen's progress modal, with its
questions asked there: stop a running demo, reset a template that conflicts with the SC's
edits, replace a library's blocks under the `ask` sync setting
(`handlers/updateQuestionsInModal.ts`). The extension's own update runs last, because it
ends by offering a reload.

A run that leaves rows the SC unticked runs the same check once more before it ends, and
its answer says how many of those rows are still waiting (`remaining`; a locked row, and a
ticked row that failed or was skipped, are never counted). The finished window then says
"N updates still waiting" and offers Back to updates (`recheckUpdates`), which runs Check
for Updates again: the run changed storefronts, so the old list is stale. That check
presents a fresh list, ticked by the same rules, or says "up to date" in its notification
and the window closes (owner, 2026-10-22). The agent's `apply_updates` answers `remaining`
too: what the same check still finds for the project after it applies.

The background check (the sidebar opening, then every four hours) runs the same check
quietly and only notifies, "N Demo Builder updates available", with Review opening the
modal on that check. Nothing opens by itself. Until 2026-10-20 the notification led to VS
Code's picker, the picker had its own copy of the check and the apply, and a second updater
(the old auto-updater in the legacy utils folder) showed its own "Update Now" every four
hours; the modal replaces the picker, and the other two are gone (owner, 2026-10-20: the
notification still checks).

A projects list that is not open yet cannot be pushed to, so the request is held
(`handlers/updatesModalRequest.ts`) until the new screen takes it once mounted, with the
rows; one already open is pushed `showUpdates` with them.

## Every component update is snapshotted first

`componentUpdater.ts` copies the component directory before touching it and restores
that copy if anything fails. Not conditionally — always. A half-updated component is
a broken demo, and the user has no way back on their own.

`node_modules` is excluded from the snapshot for speed; it is reinstalled rather than
preserved.

## `.env` files are merged, not replaced

A component update ships a new `.env` template, and the user's file holds their
credentials. Overwriting it would destroy their configuration; skipping it would
miss new variables. So the two are merged, with the user's values winning.

**Renames are the case it cannot handle.** If a component renames a variable, the
merge keeps the old key with the user's value AND adds the new one empty — the
component then reads the new name, finds nothing, and fails at runtime. That gap is
documented in `envMerge.ts`'s own header and asserted in its tests; closing it is
backlog item PL-24.

## Programmatic writes are suppressed

The extension watches project files, so its own update writes would fire change
notifications and tell the user their project drifted the moment it finished
updating. The updater suppresses its own writes for that window.

## The updaters

| | |
|---|---|
| `updateManager` | checks GitHub Releases, compares versions |
| `componentUpdater` | a component in a project — snapshot, update, rollback |
| `extensionUpdater` | the VSIX itself |

Releases are **prereleases**, and `releases/latest` ignores those — a detail that has
bitten this repo before. See
[cut-release](../../../.claude/skills/cut-release/SKILL.md).

## The template update also runs outside VS Code, for the patch canary

`TemplateSyncService` (the storefront's template merge) receives its GitHub access as a
constructor argument (`GitHubAccess` in `templateSyncTypes.ts`); callers pass
`getGitHubServices(secrets)`. Nothing on that path needs VS Code at run time, so the patch
canary in `skukla/eds-demo-patches` runs the SAME update on its canary storefront in CI,
rather than a copy of it that would drift (EDS-49).

`canary/` is that program: `canaryUpdate.ts` builds the canary's project record from the
bundled demo-package catalog and runs the merge; `canaryUpdateCli.ts` is its command
(inputs from the environment, documented in its header). `npm run build:canary-update`
bundles it to `dist/canary-update.js`, with `vscode` replaced by `vscodeAbsent.ts`, which
throws by name if a change ever makes this path reach for VS Code. Change the update path
and the canary runs your change, from whatever branch the patches repo's `EXTENSION_REF`
variable names.

## A template change never touches `.github`

Every template update (and the Adobe boilerplate update below) leaves the template's
`.github` out of the change (`templateMergeBase.ts`). A repository generated from the B2B
template has none of Adobe's CI workflows, because the template's own `cleanup-on-create`
workflow deletes them, so an edit to one stops the update on a file the storefront does
not have. Measured 2026-10-20: Adobe's change from 71a67e0 to the tested 48bed04 edits 14
of them, and our own storefront repositories keep only `sync-from-upstream.yml`.

## A sign-in that cannot write to the storefront (EDS-129)

Before it clones anything, every template update (merge, reset, the Adobe boilerplate update,
and a reset run by storefront setup) asks GitHub whether the signed-in account can push to the
storefront (`writeAccessRefusal` in `githubWriteAccess.ts`, over `checkRepositoryAccess`). A
clear no stops it with the account, the repository and the two ways out: sign in to GitHub in
VS Code as an account that can write to it, or give this account write access on github.com.
An organization's own rule (single sign-on, or its approval of the app VS Code signs in
through) stops it with that organization's own explanation. Any other
answer lets it go on: a repository not found fails at the clone in its own words, and a 403 on
the question leaves it to the push. A push still refused with git's `Permission to … denied to
…` says the same words, on the Updates screen, in `apply_updates`, and in the Fix with AI
finish (`pendingClashFinish.ts`).

## A file the template deletes (EDS-71)

Adobe deleted its Universal Editor files (`component-definition.json`,
`component-models.json`, `component-filters.json`) from its Commerce templates, and nothing in
Demo Builder reads them any more. Before applying anything, the update sorts each file the
template deletes (`planDeletions` in `templateMergeBase.ts`):

| The storefront's copy | What happens |
|---|---|
| Already gone | Left out of the change |
| As the template had it | Deleted |
| A Universal Editor file that differs only by block library entries, each still exactly as its library ships it, or only in its formatting | Put back as the template had it, then deleted (`authoringFileDeletion.ts`). The entries an older install recorded (`installedBlockLibraries[].addedEntries`) are checked first. Since EDS-135, any entry still beyond the template's is checked against the files of every library the storefront may have used (`authoringFileEvidence.ts`): the project's installed libraries at their recorded commit, then each other library in `block-libraries.json` at its branch. That covers storefronts made before the record existed, like the patch canary, whose project records no libraries. Both checks use the uninstall's comparison (`blockLibraryRemovalEntries.ts`: deep-equal JSON). The rest is compared by JSON content, since an install rewrote the file in its own indentation (also when nothing is recorded any more) |
| Anything else changed: the SC's edit, an entry no library ships as it stands, a library that cannot be read | The update stops before anything is applied, names the file and says to delete it on GitHub or put it back. Nothing is pushed (rule 2) |

The local copy used by Fix with AI (`pendingClash.ts`) sorts them the same way, from the same
proof (`entryAuthorship`). Libraries are read from GitHub only when a deleted file still holds
entries beyond the template's, and at most once per update. After a
successful update or reset, and when a kept clash is finished, the record forgets the entries of every
Universal Editor file the storefront no longer has, so a later uninstall has nothing left to
edit there.

## An update never clashes with Demo Builder's own additions (2026-10-30)

Tailspin's two updates both stopped. Of the five clashing files, four were Demo Builder's
own: the `aem-assets-sku-sanitization` patch and the Quick Edit Sidekick listener (Adobe's
boilerplate update), and the catalog-menu block the storefront's block library had already
updated (the colleague's update). Only `blocks/header/header.js` was somebody's edit, and it
still stops the update (rule 2).

| | |
|---|---|
| Set aside | before Adobe's tested boilerplate change (the thin-layer template track and the Adobe boilerplate track), every live ledger patch whose replacement is in its file verbatim, once, and Quick Edit's three marked blocks (`setAsidePieces.ts`, `withoutQuickEditWiring`). A piece comes out only when putting it back gives the same file again; anything else stays and may clash honestly |
| Put back | after the apply, in the same commit, by the same apply creation uses. A piece whose lines Adobe removed is reported, never forced |
| Left to the library | each installed block library's `blocks/<id>` folders are left out of every template change; the library's own update keeps them current |
| Prepared in the clone | Demo Builder's repairs (head.html, 404.html, the old scripts out of delayed.js, Quick Edit) are written into the update's clone (`checkoutFiles.ts`, `adobeChangePrep.ts`), not GitHub. A stopped update pushes nothing; a finished one pushes once. Until 2026-10-30 they were pushed before the merge ran, so a stopped update had already changed the repository |
| Kept for fixing | the local copy is prepared the same way, so it clashes where the clone did. The pieces go back into every other file at once, and into the clashing files when the fix is finished (`pendingClash.aside`) |
| Said plainly | a stop names each file and whose edit it holds, made in this storefront or brought along by the colleague's demo (`clashAttribution.ts`), and says nothing changed. `apply_updates` lists it first, as top-level `stopped` and `message` |

## A colleague's storefront follows two tracks (EDS-56)

A storefront added from a colleague's demo follows the colleague's repository: the
template row, worded "Changes from org-e/tailspin". When the Adobe commit its code
started from is known, it also follows our tested boilerplate: the "Adobe boilerplate"
row, which applies Adobe's change from that commit to the patches repo's last-known-good,
3-way, keeping the SC's and the colleague's edits. The two are independent; one Apply
runs the colleague's first, each its own commit.

| | |
|---|---|
| The base | `boilerplateBase` in the storefront's metadata, its own field: never `lastSyncedCommit` (the colleague's track) or `lkgSource` (which would make the project thin-layer) |
| Found by | `boilerplateBase.ts`: a saved package's `builtWith.lkg`; else GitHub says the colleague's repository was made from one of our templates and its first commit has the same files as one of that template's commits (`.github` aside). Tailspin: 71a67e0, the 39th commit back |
| Recorded | by the check (`boilerplateCheck.ts`), the one path, so new and existing projects get it alike |
| Kept true | reset forgets it; after the colleague's update, their `demo.demo-builder.json` moves it forward when it is ahead (`boilerplateBaseRefresh.ts`); Share Demo's link save writes it as `builtWith.lkg`; changing the demo source keeps it (the code did not change) |
| Fixes | Demo Builder's repairs run in the update's clone before the change, and they apply every known patch that fits (EDS-64), so D6's "no fixes re-applied" no longer holds. A fix the storefront already had is set aside around the change and put back (see above) |
| Never | a reset on a conflict, or a move backwards |
| A reset source | when the colleague's new commits include Demo Builder's reset commit (`RESET_TO_TEMPLATE_MESSAGE`), the source was rebuilt, not edited: the row starts unticked and says so, and `apply_updates` leaves it out unless `includeSourceReset` (owner, 2026-11-03: a colleague reset their demo three times in a day, and Tailspin was offered it ticked) |

## A clash is fixed with AI (EDS-57)

A template or Adobe boilerplate update that clashes with edits in the storefront asks one
question: Fix with AI, Leave it as it is, or (the colleague's row only) Use the update
(`updateClash.ts`). No choice involves reading code (owner, 2026-10-20).

| | |
|---|---|
| Kept | the same change, applied 3-way in the project's local storefront copy after bringing it up to GitHub (`localStorefrontRefresh.ts`, `pendingClash.ts`); the clashing files carry markers, the rest is staged; `pendingClash` on the storefront, and a mark inside the copy's `.git` holding what the update changed |
| Opened | the SC's chosen engine, by the Chat command, with the files and both sides' diffs (`fixWithAi.ts`, `clashPrompt.ts`) |
| Offered | a "Finish" row in place of its track's own row, until finished or dropped (`updateSelections.ts` `finish`, `updateApplyFinish.ts`); a fix not ready asks Fix with AI, Keep it for later, or Drop the fix |
| Finished | `finish_storefront_update` and the Finish row (`pendingClashFinish.ts`), the one place it is pushed: still the current update, only the clashing files changed, no markers, JavaScript and JSON parse; then commit, push with the SC's token, record the version |
| Told | when the AI's `finish_storefront_update` finishes or drops the fix, a notification (a finished one offers the live storefront), and the Updates window's row flipped when that run is still on screen (`fixEndedNotice.ts`, EDS-56) |
| Guarded | Sync Storefront refuses while the mark is there (`keptClashMark.ts`), for the button and `sync_storefront` alike |
| Never | the AI committing or pushing; a stale fix going out (the update moved on: dropped, copy put back) |

Every update that writes a storefront also brings the local copy up to GitHub afterwards,
losing nothing: a local change GitHub already has is dropped, anything else leaves the copy
as it is.

## An older storefront is told to reset

A fix Demo Builder makes to the storefronts it builds reaches new storefronts, and a reset's.
An update repairs only what `bringStorefrontUpToDate` covers (the known patches that fit, the
404 and Quick Edit pieces); it does not rebuild a storefront. Instead every storefront change an
existing storefront does not pick up by itself is listed in `STOREFRONT_CHANGES`
(`features/eds/services/storefront/storefrontChanges.ts`), and a storefront built before any of
them shows **Needs reset** on its project card, its dashboard (the Reset tile), its Storefront
Report, Diagnostics, and `get_project_status`.

| | |
|---|---|
| The stamp | `storefrontBuiltThrough` on the storefront's metadata: the newest change the building version knew, written at creation and reset. A storefront whose build step could not finish (`bringStorefrontUpToDate` not current) also gets `storefrontBuildIncomplete` |
| No stamp | the project's creation date; neither means older than every change |
| The build step | `bringStorefrontUpToDate` (`storefrontUpToDate.ts`): creation, reset and a tested-boilerplate update run the storefront repairs (`storefrontRepairs.ts`: the 404 import map, the retired patches) after the smart 404 handler, so every path ends the same |
| Labels inside an update | every template and Adobe boilerplate update, and finishing a kept clash, puts the template's checkout labels back over Demo Builder's stub in its own commit (`labelStubRepair.ts`) |
| Never | a file that is not Demo Builder's text (the SC's, a colleague's) |

## A selected block library is installed here, not only at creation

Ticking a block library on a project that already exists only records the id in
`selectedBlockLibraries`. The update check turns that into an **install** item
("Demo Builder Blocks: install") whenever a selected library has no record in
`installedBlockLibraries` (`services/blockLibraryInstall.ts`). Applying it — a row left
ticked in the Updates modal, or `apply_updates` with `confirm:true` — makes
one commit to the storefront repository through the same installer updates and
creation use, and writes the same record creation writes.

The installer only adds block folders: one the storefront already has is left as
it is, and one it copied before that the SC has since deleted is not put back
(`installedBlockLibraries[].blockIds`). It adds nothing to the storefront's
Universal Editor files (EDS-71); the entries an older install added there stay
recorded in `.addedEntries` for removal. See
[custom block libraries](../../../docs/systems/custom-block-libraries.md)). It does not rebuild the DA.live authoring library — run "Refresh Block
Library" (`refresh_block_library`) for that.

Configure offers the same install without the update check. After a Configure
save, the notification that offers to republish the storefront also names any
selected library the storefront lacks, and its action runs this installer
(`dashboard/services/configureBlockLibraryWork.ts`). Unlike the update check, that
action then runs Refresh Block Library itself when a block was added or removed.

**Un-selecting a library removes nothing here.** Check for Updates and
`apply_updates` never remove a library. Removal is offered only by that Configure
notification, for a library the storefront has and the project no longer selects
(`services/blockLibraryUninstall.ts`; the rules are in
[custom block libraries](../../../docs/systems/custom-block-libraries.md)).

## Integration pairs are checked here too, for every project

A deployed integration and its ERPs are one more category of the startup check and
Check for Updates (AB-73), with the Integrations screen's own rule
(`checkIntegrationUpdates`: a newer release than the clone for a repository the builder
owns, or the branch ahead of it for anyone else's; a release that cannot be read is a
check that could not run, never "up to date"; a fetched commit
was never deployed, or the clone's app version differs from the one installed in
Commerce). It runs for ALL projects, one row per pair ("Tailspin: ERP Integration and
Tailspin ERP"), alongside the other project checks so the extension's own update notice
does not wait on it; a project with no deployed integration costs nothing, and each
pair costs one `git fetch` per clone.

Applying the row is the confirmation. It runs the same pair update the card's Update
button runs (`updateIntegrationPairFor`, dashboard/handlers/integrationUpdateHandlers;
the order and loop in app-builder's `integrationPairUpdate.ts`): guards, then the ERPs
with newer code, then the integration. A project other than the open one is saved in
place, never made current. A pair whose project uses a different Adobe organization is
listed unticked and locked, and not deployed from this org: its row says to open that
project.
That is decided by the guard chain's own org step (`orgGuard`, which `runGuards` runs),
handed to the updates services as a probe bound at the boundary (`integrationUpdateProbe`),
so nothing under `updates/services` reaches into the dashboard's handlers.
`apply_updates` reports the same pairs (`summary.integration`) and applies them with
`confirm:true`; an other-org pair comes back under `categories.integration.deferred`.

## Related

- [component-version-management.md](../../../docs/architecture/component-version-management.md)
  — how each component ships by release, independently of extension releases

## Conventions that bind this

The rules are in [the handbook](../../../docs/development/handbook.md). Generated files are written through the hash-and-skip seam ([ADR-013](../../../docs/architecture/adr/013-generated-file-edit-survival.md)) — a user-edited file is skipped, never overwritten.
