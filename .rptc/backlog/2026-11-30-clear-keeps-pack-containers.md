---
id: DI-24
kind: fix
area: data-installer
needs: []
value: high
status: shipped
---

# Clear Demo Data leaves a datapack's company, and the SC's buyer in it

## The problem (owner, 2026-11-30)

Clear Demo Data uninstalls the project's datapack first, then wipes the rest of the demo's websites.
It told the uninstall only which products the wipe deletes next. So a container the datapack made
(a B2B company, shared catalog, customer group or category) holding something the SC added, such as
their own buyer in the pack's company, was kept by the uninstall as "it holds 1 customer you added".
Kept, it stayed on the install record, and the wipe leaves alone whatever a record lists. The company
and the SC's buyer both survived the Clear, whose job is to delete them, and the window called it
"left in Commerce on purpose: the project still names it".

## The fix

- Clear hands the uninstall everything its plan deletes (`alsoLeavingOf` in `wipePlan.ts`): products,
  customers, companies, shared catalogs, customer groups, categories and cart rules. A container
  holding only those counts as going. Clear Commerce Instance does the same. Plain Uninstall passes
  nothing and is unchanged.
- What a removal still keeps (another demo uses it, or Commerce refused) is named in the removal's own
  line on the result and on the uninstall row, never "on purpose" or "the project still names it".

## Decided against, for now

Making a plain Uninstall delete what the SC added too. Its save question does not count additions
(`readChanges(..., withAdded = false)` in `handlers/removalChanges.ts`, step-07 E1: an uninstall leaves
additions in Commerce), so the SC is never asked about them. The owner decides whether that changes.

## Open

- Clear shows all of a removal's plain lines (`scLines`). When Commerce refused part of the uninstall,
  those include the Uninstall screen's "Uninstalling the datapack again tries again.", which is the
  wrong advice inside Clear (it should be Clear Again). Rare: only on a refusal. Fix: carry the kept
  line apart from the retry lines, or word the retry in Clear's terms (review 2026-11-30, F1). The
  same cause shows "Left N … your store had before the datapack. Clear Demo Data can remove them."
  and the "Put back …" settings line inside Clear's own result (review 3 F2).
- Clear Commerce Instance with several packs: each removal is not told about anything another listed
  pack's record lists, since that pack's removal may keep it. The cost: if pack A's company holds a
  buyer pack B made, A keeps the company ("holds 1 customer you added"), B then deletes the buyer, and
  the wipe skips A's company because A's record lists it. Cautious by design; a full fix tells A only
  about what B's removal could actually keep (review 4 F2).
- Reset and Delete still show the removal's raw `note` (Commerce's own refusal words) on their row
  and stop (`resetDatapackStep.ts` `datapackStepLine`, `datapackDataRemoval.ts` `stopOf`). There before
  this change; `scLines` now sits on the same object, so the fix is in reach (review F5).

- The uninstall now trusts the shown plan for more kinds: if the wipe's re-plan then keeps one of
  those contents (a read fails, or the store changed), it could be left behind without its container.
  The products case already relied on this.
- Live cycle on the test store (engine rule): install a B2B pack, add a buyer to its company, Clear
  Demo Data, check the company and buyer are gone.

## Shipped so far

- 2026-11-30  fix(datapacks): Clear finishes what other datapacks freed; every removal screen shows plain words (`0fcf2da05`)
- 2026-11-30  fix(datapacks): Clear takes a datapack's container that holds only what Clear deletes (`e6e943531`)
- 2026-12-08  docs(backlog): mark the datapack fixes seen live as built (`5910331b1`)
- 2026-12-09  Released in v1.0.0-beta.154
