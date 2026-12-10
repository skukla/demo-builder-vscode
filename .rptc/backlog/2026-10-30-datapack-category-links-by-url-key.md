---
id: DI-9
kind: fix
area: data-installer
needs: []
value: med
status: built
---

# A pack links products to categories by url key, which two categories can share

Filed 2026-10-30, from comparing the Data Installer service's category handling with Demo
Builder's engine (owner: "fix now", for the part in reach; this is the part that is not).

## What is wrong

A pack names a product's categories by url key alone. The service's export turns each category id
into its url key (`dsc-data-installer-api` `config/data_processors_export.json`, products:
`category_ids` / `category_id` → `replaceCategoryIdsWithUrls()`), and our own capture does the
same (`productLookups.ts` `categoryUrlKey`, used by `capture.ts`). But a url key is unique only
among one parent's children: Commerce lets a child reuse its parent's key, because the storefront
url is the whole path (`servers-and-racks/racks`).

Measured 2026-10-30 on the shared library's packs (saved as zips through `save_datapack_zip`, read
locally, then deleted): of the 8 that could be read, two have a key used twice.

- **Bodea**: "Bodea/Products/Servers and Racks" and its child ".../Servers and Racks/Racks" are
  both `racks`. **22 products** link `racks`.
- **We.Cafe**: "we-cafe/Food" and its child ".../Food/Hot Dog" are both `food`. 1 product links
  `food`.

On install, both the service and our engine resolve the key to one category: the service takes the
first match anywhere in the store (`actions/utils/lookups.js` `performLookupForValue`,
`response.data.items[0]`); ours prefers a match under the target's root, then takes the first
(`productLookups.ts` `categoryLookups`). Either way all 22 Bodea products land in one of the two,
most likely the one made first, "Servers and Racks", and the Racks page would be empty. **Not seen
on a live store**; inferred from the pack's data and both lookups.

The pack cannot say which category each product was really in: the information was dropped at
export. So no installer can fix Bodea as it is.

## The way through (recommended)

1. **Our saves write a key that is unique**: the category's url path (`custom_attributes`
   `url_path`, which the export strips as derived, `packForm.ts` `DERIVED_CATEGORY_FIELDS` and the
   service's `field_mappings`), or the pack's category path. The install resolves that first, and
   falls back to the url key for packs made before. Packs keep working either way (rule 3).
2. **Bodea is re-exported** with it, once 1 ships, or its product links are fixed by hand in the
   pack. The owner's call which; Bodea is CoreTech's pack in the shared library.
3. Until then, an install could say when a key is ambiguous under the pack's root ("22 products
   link `racks`, which two of the pack's categories use; they went into Servers and Racks"), so it
   is not silent.

### Looked at again, 3 December 2026: not a small fix, so not built

Still true. Parts 1 and 2 are left. Part 1 changes what a saved datapack holds, so it needs a design and a
yes from the owner first. What it touches, read from the code:

- **Products are not alone in naming a category by its url key**, and all of these would have to change together, on the save
  and on the install: a product's two lists of categories (`packForm.ts`, `productsKind.ts`,
  `productImportRows.ts`), a price rule's condition (`ruleConditions.ts`), and a shared catalog's categories
  (`captureB2b.ts`, `sharedCatalogKinds.ts`, `b2bStoreCopies.ts`).
- **The Data Installer's own install cannot read a new kind of key.** It looks the value up as a url key
  (`actions/utils/lookups.js` `replaceCategoryIdsByUrlKeys`, at `3ced647`), finds nothing and drops the
  category with a warning. So a datapack going there would have to be put back to plain url keys first
  (`installerForm.ts`).
- **A reinstall must still find what it installed.** An engine change is done only after the live cycle in
  `src/features/data-installer/CLAUDE.md`, and live runs are paused.

**Recommended design, smaller than the one above:** write the path only for a key that two categories of the
same save share, and leave every other key as it is. A url key never holds a slash, so `servers-and-racks/racks`
can't be mistaken for one, and a datapack with no shared key comes out exactly as today. About two days with
the live cycle.

**The owner's answer, 3 December 2026.** Asked "When a datapack is saved and two of its categories share an
address name, may the save write the category's full path for those?", the owner chose "Yes, built after
beta.154 (Recommended)". Bodea is saved again after that, from a store where its 22 products are in the right
category. So nothing here waits on a decision: the design above is the one to build, once beta.154 is out, and
Bodea's new save follows it.

Until then an install says when a key names two categories, and where the products went (part 3).

Check before building: read the real Bodea store (if one exists) for where those 22 products sit,
to confirm which category was meant.

## Shipped so far

- 2026-10-31  fix(data-installer): an install says when a category key names two categories (`dcf3b85a1`)
- 2026-11-21  Reconciled 2026-11-21: only part 3 shipped (dcf3b85a1). Left: saves write a unique category key (url_path is still stripped in packForm.ts DERIVED_CATEGORY_FIELDS; links still go by categoryUrlKey), and fixing or re-exporting Bodea, the owner's call.
- 2026-11-22  Paused 2026-11-22: back to backlog, last work 2026-10-31. Where it stopped is the 2026-11-21 reconcile line above.
- 2026-12-09  Re-checked 2026-12-09: still true. Not in v1.0.0-beta.154 (only part 3, dcf3b85a1, shipped). packForm.ts still strips url_path as derived and links still go by categoryUrlKey. Waited on beta.154, which is out, so the owner's agreed design is built now.
- 2026-12-09  Fixed on branch fix/di-9-category-url-path (eab8ab19d), pushed, not merged. Two reviews filed; full checks passed. Owed: the live cycle (install, reinstall that sends nothing, uninstall) on the test store, a cloud write left to the owner.
- 2026-12-09  chore(backlog): mark the 9 December fixes built, and the two released ERP fixes shipped (`5d883a95b`)
