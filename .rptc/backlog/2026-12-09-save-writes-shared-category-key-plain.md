---
id: DI-42
kind: fix
area: data-installer
needs: []
value: med
status: built
---

# A save still writes a shared category url key as the plain key (DI-9 not taking effect)

Filed 2026-12-09, from the agent's live run of beta.155 test 19.2 on the empty test website (develop build
with `eab8ab19d`, DI-9).

## What happens

DI-9 says a save writes a url key that two categories under one root share as the category's url path
(for example `products/racks/racks`), so an install can tell them apart. In the live run the save wrote the
plain key, and the next install into an empty website had to guess.

## Reproduction (through the tools)

1. Install a private copy of the B2B datapack. Its category tree has `ZT Products > ZT Servers and Racks >
   ZT Racks` with url key `zt-racks`.
2. With `write_commerce_rest`: make a category `ZT Racks Too` straight under `ZT Products` with url key
   `zt-racks` (Commerce gives it url path `zt-products/zt-racks`). Make a product on the test website and
   link it to that category only.
3. `run_commerce_rest categories/list` filtered on `url_key = zt-racks` answers both categories, both under
   the store's root.
4. `save_store_changes_to_pack` with `saveAs`. Then `save_datapack_zip` of the new save and read
   `data/products.json`: the product's `category_links[].category_id` and `category_ids` are `"zt-racks"`,
   not a path. `data/categories.json` lists both categories with url key `zt-racks`;
   `b2b_shared_catalog_categories.json` names `zt-racks` twice.
5. Remove the copy, the product and the category, so the website is empty, then `install_datapack` the save.
   The note says: "The url key zt-racks names 2 categories (ZT Racks Too, ZT Racks), so everything linking
   it went into ZT Racks Too." It went to the right one here only because that category happened to be
   found first.

Expected at step 4: `zt-products/zt-racks` for the product (and a path for each catalog category entry
with that key), and no "names 2 categories" line at step 5.

## Where to look (not verified)

`productLookups.ts` `categoryUrlKey` reads `categories/list` by url key and compares the level-1 root of
each hit; on this store both hits are under root 2, so by reading it should return the path. Whether the
save reaches `packForm.ts` (which calls it) for a product the store had before the install, or builds that
product's category links some other way, was not established.

## What it means for the SC

A datapack saved from a store with two same-named categories under one top category can put products in
the wrong one when installed on another store, which is the bug DI-9 was meant to end.

## Cause (2026-12-09)

The live run did not test the DI-9 code. The MCP server answering it reports `develop@4c101e230`,
built 8 December at 21:48, and `eab8ab19d` is not an ancestor of that commit; the main checkout's
`dist/extension.js` also lacks DI-9's own installer-form line. The save path itself is right:
`saveStore-sharedUrlKey.test.ts` replays these steps on `memoryStore` through `saveStoreChanges` and
gets `products/racks` for the SC's product.

One pack-writing path did bypass DI-9: a pack built from an export over a base pack
(`exportCategories.ts` `categoryUrlKeys`) linked products by the plain key even when the base pack's
tree shares it. It now writes the url path, as a save does. Branch `fix/di-42-save-shared-category-key`.
Release test 19.5 repeats 19.2 on a build that holds DI-9.

## Shipped so far

- 2026-12-09  Built on fix/di-42-save-shared-category-key (5adb26baf), pushed, not merged. Live failure was a build without DI-9; export-over-base-pack path fixed.
- 2026-12-09  docs(plans): DI-41 and DI-42 re-tested live on the new build; DI-43 filed (`b9a83871a`)
- 2026-12-09  docs(backlog): note where DI-42 was built (`122302968`)
- 2026-12-09  docs(plans): beta.155 datapack tests run through the tools; DI-41 and DI-42 filed (`f3262463d`)
