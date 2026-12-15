# Custom block libraries

An EDS storefront can install blocks from repositories beyond the built-in
collection, so a demo can carry blocks a team already maintains.

## How a library is declared

Built-in libraries live in `src/features/components/config/block-libraries.json`.
Custom ones are configured by the user in VS Code settings, and both appear as
cards in the wizard's Storefront area and on Configure's Storefront tab. The
picker also shows, locked and ticked, the libraries the storefront gets anyway:
every storefront's (`alwaysIncluded`) and the package's own (`nativeForPackages`).
Its Custom Libraries group shows even when there are none, with the link to add
one in Settings. Both screens follow the setting while open: a custom library
added or removed in Settings appears or disappears without reopening the screen.
Configure also lists one the project has that the setting no longer names, so it can
be unticked (EDS-85).

The shape is in `src/types/blockLibraries.ts` and the schema beside the registry.

## What installation does

The blocks are copied into the storefront repository — they become part of the
project's code, not a runtime dependency. That is deliberate: an EDS storefront
serves its blocks from GitHub, so a block that is not committed does not exist as far
as the edge is concerned.

The consequence is that a newer version of a library reaches an existing project only
when somebody applies its update there (next section). Until then the project keeps its
own copy, which is the SC's to change.

Installing copies block folders and nothing else. The DA.live block list is built
from the storefront's block folders and pages
(`.rptc/plans/block-library-without-universal-editor/step-02.md`), so an install or
update no longer adds entries to the storefront's Universal Editor files
(`component-definition.json`, `component-filters.json`, `component-models.json`).
Adobe deleted those files from its Commerce templates, and nothing reads them (EDS-71).
An install from Configure, the Updates window or `apply_updates` then rebuilds and
publishes the DA.live block list, so the new blocks reach the picker without Refresh
Blocks (EDS-116).

- **A deleted block folder stays deleted.** `installedBlockLibraries[].blockIds` lists
  the block folders the library copied (at install, and the new ones an update
  copies). A block in that list whose folder is gone was removed by hand: an update
  does not copy its files back, and says so (a "Left out" note in the Updates modal's
  report, and `categories.addon.leftOut` in `apply_updates`: "hero-cta (block folder
  blocks/hero-cta)"). A reset passes no record: it starts from the template, so every
  block comes back, and it then records the blocks it copied in place of the old record.
- **A block already there can be the library's (EDS-136).** A creation that stopped after
  the block copy and ran again found every block already in the repository. Creation now
  counts a block folder already there as the library's when its files are byte-identical
  to the library's copy (same paths, same git blob shas: the proof removal needs), the
  template does not ship that block (the template is read at its default branch), and no
  earlier library in the run lists it. When the template cannot be read, nothing already
  there is counted. A project whose record was left empty by such a retry is corrected
  by its next reset.
- **What an older install added is still recorded.** Installs before EDS-71 merged
  entries into the three files and recorded them per library
  (`installedBlockLibraries[].addedEntries`). An update keeps that record unchanged,
  so removing the library still takes those entries out of a storefront that has the
  files (below).

**Which project gets the record.** Storefront setup installs the libraries but saves
no project: in the wizard it runs before the project exists. It hands the records
back on its result, and project creation saves them onto the project it creates or
edits (an edit that installed nothing keeps the records it had). Until 2026-10-09
setup saved them onto whichever project was open, so a project created before then
can lack its record: its next update check offers each selected library once, and
applying it records it (EDS-37).

**One that can't be read holds up only its own blocks** (EDS-85). Creation, a reset and an
update leave a library out when its repository can't be read, and install the rest. It is not
recorded as installed (a reset forgets the record it had), so Check for Updates offers it. Where an install or update of it fails
because the repository or its branch can't be found, the line names the repository and the two ways
out: remove the library in Configure, or get access.

## What an update does

Until EDS-91 (beta.154) an update only added blocks the storefront did not have, so a fixed
block never reached an existing project. It now also replaces the blocks the SC has not touched.

- **A block is replaced only with proof it is the library's own.** Its files must be exactly the
  library's files at some commit: the newest, the recorded one, or one of the last 30 that changed
  that block, compared by git blob sha. A file Demo Builder's own code fixes changed after the copy
  counts as the library's, and the new version gets the same fixes in the same commit. Files the new
  version dropped are deleted.
- **A block the SC changed stays, and so does one that can't be judged.** One edited, added or
  deleted file makes the whole block theirs. The Updates window and `apply_updates`
  (`categories.addon.leftOut`) name each one and why ("quote (changed since it was added)").
- **The setting** (`demoBuilder.blockLibraries.syncBehavior`). Ask First asks in the Updates window; an
  agent's `apply_updates` needs no second question, because the SC has confirmed that call in VS Code
  (EDS-112). With those confirmations off (`demoBuilder.ai.requireAgentConsent`) nobody was asked, so
  the blocks stay. Automatic asks nothing. Off changes no block, and both surfaces say the library was left.
- **Only the blocks in the record.** A block folder of the SC's own that shares a name with one in
  the library is not touched.
- **One commit on `main` for the replaced blocks and files** ("chore: update Bodea Blocks (2 blocks and 1 file)"), and
  after it one for any new blocks ("chore: add ..."). The replaced blocks are checked again in the
  very commit theirs is built on, and the update stops if one changed in the meantime. To undo a
  replacement, revert its commit on GitHub; Demo Builder has no button for it yet
  (`.rptc/backlog/2026-10-21-undo-a-storefront-update.md`).
- **A brand's own files come with its library** (EDS-113). Bodea's theme, scripts and data
  (`brandAssets` in `demo-packages.json`) are in the same repository as Bodea Blocks, so that library's
  update brings them, each judged like a block of one file. One the storefront never had is added;
  one the SC took out stays out, told apart by the storefront's own git history. A link in
  `head.html` goes in with the file the update adds, and all of them when they never came (creation and a
  reset go on when that one write fails); a link the SC took out stays out. Under the library's
  row the update counts the blocks and files it brought, and names each one it left; an agent's
  `apply_updates` names the files brought too (`agentDetail`). An imported project's code is the sender's, so its update, like its
  reset, brings none. `tests/templates/brand-assets-library.test.ts` holds every brand to having its
  files in the repository of its own library.
- **Images and fonts are copied as they are.** Until EDS-91 a copy was written as text, which broke
  them. A block whose only difference is such a broken copy is offered the update, which mends it.
- **A project wrongly recorded as up to date is offered the update.** Older updates moved
  `commitSha` on and replaced nothing. `installedBlockLibraries[].blocksCommit` is the commit the
  block files were last brought to; while it differs from `commitSha`, the check compares the blocks,
  and offers the library only when it would replace one.

The plan is `blockLibraryReplace.ts` (reads only); `updateCore.ts` commits it.

## Removing a library from a storefront

Unticking a library on Configure's Block Libraries tab and saving records the choice.
The notification that follows names the library, and its action removes what that
library added (EDS-39). A library ticked there is installed by the same action. An agent
removes a custom library with `remove_custom_block_library`, which runs the same two steps
for that one library. An agent removes a catalog library by leaving it out of
`configure_project`'s `blockLibraries` (which records the choice, as Save does) and then
calling `apply_updates`, which runs the same removal for every library the project no
longer selects, before its updates (EDS-118). Edit and the Updates window do not remove
anything.

Removal takes out only what the library's record says it added, and only what is
still as the library added it:

- **A block folder goes only when it is unedited.** Its files must be exactly the
  library's files at the recorded `commitSha`, compared by git blob sha. A block with a
  changed, added or deleted file stays, and the result names it ("hero (changed since
  it was added)"). So does a block whose library cannot be read at that commit.
- **A block another selected library provides stays.** It is named with that library.
- **An authoring entry goes only when it is unchanged.** For a library an older
  install recorded entries for, each entry in `addedEntries` is compared with the
  library's own entry at that commit. One the SC changed stays and is named. An entry
  belonging to a block left in place is not touched, and an entry nothing recorded is
  never touched. An HTML example the install filled into an entry the storefront
  already had stays.
- **One commit.** The deleted files, and any of the three Universal Editor files that
  lost an entry, change in a single commit on `main` ("chore: remove <library> (N blocks)").
- **DA.live.** Each block folder the removal deleted is taken off the DA.live block
  list (its doc page and its sheet row). Then, whenever the action added or
  removed at least one block, it runs Refresh Blocks: the block list is rebuilt from
  the storefront's code and pages (one entry per `blocks/<id>/` folder, each with an
  example page; `.rptc/plans/block-library-without-universal-editor/step-02.md`) and
  published, so the DA.live picker matches. If that fails the result says so; the file changes stay.
- **A block left in place is named once.** A block left because the SC changed it, or
  because another library provides it, is the SC's own (or that library's) from then
  on. The library's record is dropped from `installedBlockLibraries`, so no later save
  offers the removal again. The same goes for an authoring entry the SC changed.
- **Only a failed check is retried.** When the library could not be read at its commit,
  the record is kept for just those blocks and their entries, and the next Configure
  save offers the removal again.
- **A record that names no blocks removes no block, and says so.** No folder can be proven
  the library's, so every one stays, and the result is a warning: "No blocks were removed:
  there is no record of which blocks <library> added, so any still in the storefront were
  left in place. Reset the storefront to take them out." A reset rebuilds the code from the
  template and the libraries still selected, so it takes out this library's own blocks and
  keeps any the template or a selected library ships.
- **Native libraries are never removed.** Their card is locked, and a record for one
  is never treated as unselected.

A library last updated before beta.154 can have a newer `commitSha` than its block files.
Blocks the library has changed since no longer match, so removal leaves them in place.
Applying the library's update first brings them to the recorded commit.

## A block in DA.live's authoring picker

The picker follows the storefront's code: every `blocks/<id>/` folder in the repository
whose name is a block name (lowercase words joined by hyphens) is listed after the next
Refresh Blocks, and one of Adobe's blocks only when its folder is there (`metadata` and
`section-metadata`, which EDS handles with no folder, excepted). There is no separate registration and no way to
hide a block whose code stays (owner, 2026-11-23). In a generated project, the
[`register-custom-block`](../../.claude/skills/) skill gives a block its example page and
title (`promote_block_to_library`), and the `remove-custom-block` skill removes a block by
taking out its page and row, then deleting its code (`remove_block_from_library`). Restoring the code
and running Refresh Blocks undoes a removal.

Demo Builder ships an example for the blocks it ships (`src/features/eds/config/block-examples/`,
one file per block library id plus `template.json`). The build uses it when the storefront's own
content pages have no use of the block, before the library's site, giving its image cells photos
from those pages (the order is the handbook's block-example convention). A library adding blocks
writes its examples into its own file there; `npm run block-examples:render` shows each one with
the block's real code.

The block list leaves out the blocks an author never places, though their code stays
(`src/features/eds/config/commerce-pages.json`, EDS-71 step 4d): the blocks that make up each
Commerce account, cart, checkout, order, returns, company and purchase-order page, which the
starter content already has in place, and plumbing such as header, footer and modal, each with
its reason. They get no row, no page and no shipped example; `list_blocks_needing_examples`
skips them and `promote_block_to_library` refuses them, naming the page or the reason.

A block whose page is still the placeholder shaped by its code has no example yet. Each build
records those blocks on the project (`metadata.blocksNeedingExamples`); the dashboard's **Draft
Examples** tile wears an amber dot while there are any and opens the SC's AI, which follows the
`draft-block-examples` skill: `list_blocks_needing_examples`, a draft per block shown to the SC,
then `promote_block_to_library` with the whole example page and a one-line description (EDS-71
step 4c).

## Conventions that bind this

The rules are in [the handbook](../development/handbook.md). The registry loads
through `ConfigurationLoader` and its schema is validated by
`tests/templates/config-contracts.test.ts`.

## Related

- [`src/features/eds/README.md`](../../src/features/eds/README.md) — the storefront feature
