---
id: DI-25
kind: fix
area: data-installer
needs: []
value: high
status: shipped
---

# Uninstall leaves the datapack's containers behind for what the SC linked to them

## Shipped so far

On develop since 2026-12-04, for beta.154 (owner: in the release once it has passed live). It was held on
`fix/di-25-uninstall-additions` from 2026-11-30 until then.

- **An uninstall, Reset, Delete and both Clears** take the SC's own products and categories out of the
  datapack's shared catalog, so the catalog goes and their things stay in the store.
- **A switch to a different datapack** does the same. **Another version of the same one** leaves the catalog
  and their things in it alone, and owns it from then on.

**Proved live by the agent, 2026-12-04**, through the tools, on builds `ba944e5ed` and `014227a68`:

- All five steps of the cycle below. Step 5 was the agent's reset, and its storefront reset went through too.
- Another version (test 11.7): the same catalog, the SC's product in it, all of the datapack's own things
  back. Installing again sent nothing, and the uninstall removed the catalog and its group in 43 seconds.
- A switch (test 11.8): the old catalogs gone, the product still there, and the line in the result.
- The catalog kept for the SC's company, then uninstalled again with no question (with DI-39).

**The owner's walk:** the Reset window (11.4), Delete (11.5), what still stays (11.6) and one's own copy
and back (11.9) were moved by the owner on 2026-12-08 from the beta.154 test plan to section 11 of
`.rptc/plans/beta-155-release-tests/overview.md`, which carries them now.
- 2026-12-09  Released in v1.0.0-beta.154

## The live cycle

`src/features/data-installer/CLAUDE.md` asks for it after any engine change. It ran through the MCP tools,
with the owner's go:

1. `install_datapack` a B2B datapack that makes a shared catalog. The note's check says all match.
2. `preview_datapack_changes`, then `install_datapack` again with the same pack: nothing to update, add
   or remove; no "Took out" line and no `leftOut` in the check.
3. In Commerce Admin, assign to the datapack's shared catalog one product and one category the store
   already had. `uninstall_datapack`: the catalog is gone, the product and the category are both still
   in the store, and the note says "Took 1 product and 1 category out of the shared catalog <name>;
   they stay in the store."
4. Install again; assign a store product AND a company the store already had to the catalog.
   `uninstall_datapack`: the catalog is kept (the note names it), the product is still assigned to it,
   exactly as it was, and there is no "Took … out" line.
5. Repeat step 3 through a reset that uninstalls the datapack (`reset_project` with `removeData`): the
   same result, and the answer's `datapack` says "Its datapack was uninstalled. Took … out of the shared
   catalog <name>; …". In the Reset window, with Uninstall Datapack ticked, the row says only "Took …".

What the live cycle answered (2026-12-04):

- `assignCategories` brings none of the categories' products into the catalog, and `unassignCategories`
  takes none out.
- Assigning or unassigning twice answers `true` and changes nothing, so a put-back of something still
  there is harmless. Unassigning a product that is not in the catalog answers `true` too.
- The uninstall took 55 seconds for 56 products.

## A replaced datapack (owner, 2026-12-04)

"A different datapack clears the old catalog away and keeps your products in the store. A newer version
of the same datapack leaves the catalog and your products in it alone." Same datapack means the same
name, whatever the version. Reset, Delete, Uninstall and both Clears are as they were.

- **A different datapack:** uninstalled as any uninstall is, and the result after the switch has the
  "Took …" line.
- **Another version of the same one:** nothing is taken out of its shared catalogs. One holding the SC's
  things stays, with them in it, and the new version's own things go in beside them.
- **Who owns the catalog then:** the new version. What stayed moves from the old version's install record
  to the new one's (`carryWhatStayed`). Left on the old one, no project named that record any more, and no
  uninstall would ever have taken the catalog. It goes for everything that stays, not only catalogs: a
  company kept for the SC's buyer was lost the same way.
- **What the SC reads:** nothing about what stayed, since it is in use and not left over. The Debug Logs
  say it.
- **A version that names the catalog differently** for the same customer group is given the catalog that
  is there, since Commerce holds one per group. It used to be read as the store's own, and the old name as
  one the datapack no longer has, so Update could take it out with what it had just put in. The record now
  says the new name (`catalogNames.ts`). The catalog keeps its old name in Commerce.
- **Changes saved as a new datapack on the way** to a newer version: still the same datapack. It goes by
  the one the project had, not by the name the save gave what is removed (`sameDatapack`).
- **What stays and is not as the datapack left it** (the SC renamed a category that also holds their
  product, then dropped their changes) is brought to the next version's own row. Read as unedited, it would
  have kept the SC's name for good, with nothing to say so.
- **The wizard's Edit** uninstalls and installs in two jobs, so it tells the uninstall what comes next.
  Before, a catalog that stayed stopped the Edit. It now says the "Took …" line too, as an information
  message once the Edit is done, and so does Configure's Uninstall First.
- **The preview** before another version counts a catalog that will stay as there already, not as new.
- **Save As, and back:** the SC's saved copy is a different datapack in which their product and its place
  in the catalog are rows. Going to it, back, and to it again puts the product in the catalog each time
  (`engine-replaceCatalog.test.ts`).
- **Another website or store view:** the new version takes nothing over. A record spans one place. The
  kept catalog is said and stays on the old version's record, as before.
- **Not changed:** when a different datapack comes next and the old catalog must stay (the SC's company is
  in it), it is kept and said, and stays on the old datapack's record, which no project names.
- A reinstall's own removals (`repeatInstall.applyRemovals`) do not detach: a catalog the pack no
  longer has that holds the SC's things is kept, and said.

## The problem (owner, 2026-11-30)

When the SC adds something to a container the datapack made, such as their own buyer in the pack's
company or a product of theirs in its shared catalog, an uninstall keeps the container ("Kept the
company Acme: it holds 1 customer you added."), and the store is not back to how it was before the
datapack.

## What was tried, and why it changed

1. **Delete the additions with the pack** (first design): count "N added" in the uninstall question, and
   put the additions on the install record so the removal deletes them. Rejected: "added since install"
   is this demo's rows the pack does not hold, which can include what the store had before the pack.
2. **Delete only additions inside a pack container** (option B): rejected after review. "Inside" includes
   things only LINKED to a container (an existing product assigned to the pack's catalog or category, an
   existing customer moved onto its group), so it could still delete what predates the pack. Commerce
   cannot prove what the SC created.

## The design (owner-approved 2026-11-30): detach, never delete

**No removal deletes anything the pack did not make.** Before the pack's removal decides, it unlinks
what the pack did not make from a pack container that would then go, while those things stay.

- **Shared catalogs:** for a catalog of the pack's that the removal's own decision says would go once
  emptied (`planDetach`, asking `decideRemovals` with those members counted as gone, reading only),
  products and categories the pack did not make are unassigned through the catalog's own unassign
  route (the one the removal already sends for the pack's own assignments), up to 100 a call. The note
  says "Took 1 product out of the shared catalog Gold; it stays in the store." (`catalogDetach.ts`,
  which reads what a catalog holds through `catalogBeyond`, the reads and rule that keep it.)
- **A catalog kept for any other reason is left exactly as it was** (review F1): a company the store had
  assigned to it, its customer group staying, kept with the pack's company.
- **All or nothing:** if Commerce refuses part of the unassign, what was taken out is assigned back.
  Only if that is refused too does the note say plainly what is no longer in the kept catalog.
- **Every door says it:** the Datapacks screen's result, the agent's note, Reset's row, Delete's row and
  the results of Clear Demo Data and Clear Commerce Instance. Edit and Configure say it as an information message (since 2026-12-04). Review Records decides the same way, writing nothing.
- **The question is unchanged:** it asks about changes only, as before DI-25. Detaching needs no answer,
  since nothing is lost, so an additions count would only add noise.
- **Save is unchanged:** it saves everything the SC added into their datapack, and puts none of it on the
  install record, so uninstalling the saved version detaches the same way and deletes none of it.
- A clearing (Clear Demo Data, Clear Commerce Instance) detaches nothing its wipe deletes next.
- A record with no shared catalog the pack made reads nothing new. A read or an unassign that fails
  detaches nothing more from that catalog, which is then kept as before: no uninstall that worked before
  DI-25 is refused because of it.

## Shipped scope (owner, 2026-11-30)

The shared-catalog detach only. Everything below stays kept, as before DI-25, and is parked.

## Parked: waiting on a test-store probe

Since 2026-12-04 the SC is asked about each of these and can have them deleted with the datapack (DI-40,
`2026-12-04-uninstall-offers-to-remove-everything.md`). What stays parked is taking them out and leaving
them in the store.

Each case below waits on a probe on the test store, with the owner's go. Nothing here has been run live.

- **A company holding a customer the pack did not make** (the owner's buyer case). Adobe's B2B docs show
  `company_attributes.company_id: 0` as "not in a company" and `PUT /V1/customers/{id}` changing it, but
  nothing in this repo has sent that, the PUT replaces the whole customer, and it has never been probed
  live. Needs a live probe on the test store before it ships.
- **A customer group used by customers, companies or cart rules the pack did not make.** Moving them to
  the default group is what the wipe deliberately refuses ("nobody may land in General",
  `removeEmptyGroup`), and changing a cart rule's groups means a full rule PUT this repo has never sent.
- **A company assigned to the pack's shared catalog that the pack did not make.** Unassigning it moves
  the company and every customer in it to General (live, 2026-10-30).
- **A category holding a product or child category the pack did not make.** Taking a product out of a
  category (`DELETE categories/{id}/products/{sku}`) and moving a category are routes this repo has
  never sent.

## Open

- **A switch to a different datapack when the old catalog must stay**, because the SC's company is in it:
  it is kept and said. Since DI-40 the SC is asked first, and the project's next uninstall takes it.
- **Another version on a different website or store view** takes nothing over. The kept catalog is said.
- **An uninstall that stops partway**, after the catalog was emptied, says why it stopped and not what it
  took out. Uninstalling again finishes the job. The things stay in the store, and the Debug Logs have the
  line ("Out of shared catalog Gold, still in the store: …").
- **What to keep is decided twice** when a catalog holds something to take out: once reading only, to learn
  whether it would go, and again after. A whole uninstall of 56 products took 43 to 55 seconds live. A large
  datapack with a catalog has not been timed.

## Brought up to date (2026-12-03)

The owner said yes on 2026-12-03 to bringing this up to date on its own branch, so the live cycle can
run. Develop was merged in, and the closing review's "Fix before merge" list is done:

- Clear Commerce Instance says the catalog line after a clean removal too: "Of nb-pack, took 1 product
  out of the shared catalog Gold." Both Clears leave out "it stays in the store": the rest of the
  clearing may delete it (review, 2026-12-03).
- Found beside it: when Clear Commerce Instance uninstalls a datapack a second time, the line from the
  first time was lost. It is kept and said (`demoDataInstanceRounds.ts`).
- The Clear screens' rows stay plain "Done" after a clean removal. Decided: the result's sentence is
  enough. A row's only way to say more there turns it amber, and nothing went wrong.
- Each layer that carries `detached` has its own test: the engine, `importJobRunner`,
  `projectDatapackInstallDeps`, `projectDatapackInstall`.
- Delete's removal calls its line `note`, no longer `saved`.
- An unassign that fails with no answer, and whose put-back is refused, is now judged by what the
  catalog holds (`outNow`): it used to say nothing though the things may have been out.
- The removal moved out of `runPack.ts` into `packRemoval.ts`, since the two jobs together passed the
  size limit.
- The rest of the list (one assignment per line, the `delete_project` doc, the `catalogDetach` tests).
