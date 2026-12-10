---
id: DI-43
kind: fix
area: data-installer
needs: []
value: med
status: built
rechecked: 2026-12-09 pass
---

# Uninstall keeps what the SC saved into their pack, as if the store had it before

Filed 2026-12-09, from the agent's live run of beta.155 test 19.2 (again) on the empty test website,
build `develop@d4902e72c`. The earlier 19.2 run saw the same thing and did not file it.

## What happens

An SC installs a datapack, adds a category and a product by hand, and saves (Save into their own pack).
The project now names the save. Installing that save again says "1 category and 1 product were already in
your store, so they were left as they are. Uninstall leaves them there." The uninstall that follows then
leaves both, and the datapack category that holds them, without asking:

> Took 1 category out of the shared catalog ZT Platinum Buyer; it stays in the store. Kept the category
> ZT Products: it holds 1 category you added. Left 1 category and 1 product your store had before the
> datapack. Clear Demo Data can remove them.

Test 19.2 step 3 expects the website back to empty. The SC put those two things into their own pack on
purpose, so "your store had before the datapack" is not what happened from their side, and the
uninstall neither removes them nor offers to (DI-40's question is not asked, because DI-40 never offers
what the store had before the install).

A smaller second symptom: after deleting the two by hand, the next uninstall asked about them as
"changed since install" (fair, the save held them), and with `changes: "drop"` it ended with "Left 1
category and 1 product your store had before the datapack" although both were already gone. The website
was empty; the note was stale.

## Reproduction (through the tools)

1. Make a private copy of the B2B datapack with every name renamed, add it to My Datapacks, and
   `install_datapack` it on the empty test website.
2. With `write_commerce_rest`: a category `ZT Racks Too` under `ZT Products` (url key `zt-racks`), a
   product on the test website in that category only, and the category in the shared catalog
   `ZT Platinum Buyer`.
3. `save_store_changes_to_pack` (no saveAs; the copy is the SC's own). The save holds the category and the
   product.
4. `install_datapack` the new save. Expect the "already in your store … Uninstall leaves them there" line.
5. `uninstall_datapack` the save. Expect the note above; the category, the product and `ZT Products`
   stay; `get_datapack_import_target` still names the save.

Expected at step 4: the save's own items are the pack's, so nothing is "already in your store". At step 5:
the website back to empty, as 19.2 step 3 says.

## Where to look (not verified)

The reinstall of the same save adopts nothing it finds already present, so the install record never lists
the two items. Either the save should move what it took in onto the project's install record, or the
reinstall should count items the save itself recorded as the pack's. Not read in the code.

## What it means for the SC

Save, then install again, then uninstall leaves their own saved items and a datapack category behind,
told only afterwards, and Clear Demo Data is the only way out.

## Shipped so far

- 2026-12-09  Owner 2026-12-09 chose option B: a reinstall of a save no longer marks the SC's saved additions as 'store had it before'; they stay the SC's additions, and uninstall asks about them when they keep part of the datapack in the store (DI-40 question). Also fix the 'Left N' line to count only items that still exist.
- 2026-12-09  docs(plans): DI-43 re-tested live on the new build (`f0d53323a`)
- 2026-12-09  fix(data-installer): keep what the store had on older and Create-made records (DI-43) (`5570ae9a1`)
- 2026-12-09  fix(data-installer): uninstall asks about what a save took in (DI-43) (`5375afd5d`)
- 2026-12-09  docs(backlog): DI-43 owner decision (saved additions stay the SC's, uninstall asks) (`d6ff8d09a`)
- 2026-12-09  docs(plans): DI-41 and DI-42 re-tested live on the new build; DI-43 filed (`b9a83871a`)
