---
id: DI-25
kind: fix
area: data-installer
needs: []
value: high
status: active
---

# Uninstall leaves the datapack's containers behind for what the SC linked to them

## Held (owner, 2026-11-30)

The work is done on `fix/di-25-uninstall-additions` and is **not merged**. It is held until the owner
confirms the new test Commerce instance and the live cycle below has run on it.

Why: this is an engine change, and `src/features/data-installer/CLAUDE.md` requires the live cycle
before an engine change is done. The shared-catalog unassign and the put-back assign this change sends
during an uninstall have never been sent to Commerce from an uninstall, and the old test instance may
be retired, so nothing has been run live.

The live cycle that releases it, on the new test store, through the MCP tools, with the owner's go:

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
5. Repeat step 3 through Reset with Uninstall Datapack ticked (`reset_project` with `removeData`): the
   same result, and the reset's row says "Its datapack was uninstalled. Took … out of the shared
   catalog <name>; …".

Questions the live cycle must also answer (re-review, 2026-11-30):

- Do Commerce B2B's `assignCategories` and `unassignCategories` also assign or unassign the categories'
  products? If so, a put-back could add products to the catalog that were not in it before.
- Is assigning a member a catalog already holds harmless? The put-back assumes so: it assigns back the
  batch that failed too, since a failure with no answer (a timeout) may come after Commerce applied it.
- How is a 400 "does not exist" from an unassign counted? `removeAssignmentPairs` treats a 404, a 410
  and a 400 whose words say gone (`isAlreadyGone`) as done, so the detach counts those members as taken
  out and says they stay in the store.
- **For the owner:** an install that replaces the pack (Switch, a newer version) removes the old pack
  through the same removal, so it now detaches too. If the new pack makes a catalog of the same name,
  the SC's product taken out of the old one is not in the new one. Is that what the owner wants?
- A reinstall's own removals (`repeatInstall.applyRemovals`) do not detach: a catalog the pack no
  longer has that holds the SC's things is kept there, as before (its comments now say so).

Walk section 11 of `.rptc/plans/beta-154-release-tests/overview.md` is not walkable until this merges.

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
  Clear Demo Data's result. Edit and Configure have no line for a clean removal, so they do not say it
  yet (open, below). Review Records decides the same way, writing nothing.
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

Live testing is paused: the test Commerce instance may be retired. Each case below waits on a probe on
the new test store once the owner confirms it. Nothing here has been run live.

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

- Edit (changing the datapack) and Configure (Uninstall First before a connection change) do not show
  "Took … out of the shared catalog …" after a clean removal: neither has a place for a line when the
  datapack all came out (final review F5, left as is for now).
- The keep-or-delete decision (`decideRemovals`) now runs twice when a pack catalog holds something to
  take out: once to learn whether the catalog would go once emptied (reading only), and again on the
  store as it is after the unassign (final review F3, left as is for now). Watch the time on the live
  run: asked one at a time, Luma's 39 categories and 8 sets once took 134.8 s of a 3 min 5 s removal
  (`removers.ts`, 2026-11-09), so a second decision over a large pack is a real cost. A record with no
  catalog the pack made, or a catalog holding nothing to take out, decides once, as before.

- **Fix before merge** (closing review, 2026-11-30; the branch was committed for backup with these
  open):
  - Clear Commerce Instance's result drops the catalog line of a clean removal: `sentenceOf` passes
    only removals that kept part (`demoDataInstanceClear.ts` ~273). Send clean removals' lines too.
  - No test carries the `detached` field through the engine (`engine.ts`), `importJobRunner.ts`,
    `projectDatapackInstallDeps.ts` and `projectDatapackInstall.ts`; door tests mock it in. Add one
    test per layer so a dropped copy can't silence Reset, Delete and Clear.
  - Both Clear screens' per-datapack rows omit the line after a clean removal (decide: row note, or the
    result sentence is enough).
  - `saved` on Delete's removal (`datapackDataRemoval.ts`, `projectDeletionService.ts`) now also
    carries the catalog line: rename it `note`.
  - `engine.ts` ~288 and ~372: one assignment per line, like the code around them.
  - `docs/systems/mcp-server.md` delete_project paragraph: a `removed: true` answer can carry a `note`.
  - `catalogDetach.test.ts`: cover a refused put-back of the batch that failed (today it can say
    nothing though the unassign may have applied); assert a half-done detach keeps the catalog and puts
    the batch back; pair the "no reads" test with a positive control; build the category-products URL
    with `page()`; type the holds literal as `CatalogHolds` instead of a cast.
- Live cycle for what shipped, also waiting on the new test store (engine rule, with the owner's go):
  install a B2B pack, assign a product
  the store already had to its shared catalog, uninstall, check the catalog is gone, the product is still
  there and the note says it was taken out.
