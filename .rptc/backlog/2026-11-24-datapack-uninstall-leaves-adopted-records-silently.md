---
id: DI-20
kind: fix
area: data-installer
needs: []
value: high
status: shipped
---

# Uninstall says "took everything back" while most of the pack's data stays in the store

## The field report (2026-11-24, beta.153)

An SC's Commerce already held most of the Bodea data. They installed the Bodea datapack, then
used **Uninstall** because they wanted the Bodea website cleared. Uninstall reported success.
A Check Demo Data afterwards still found 92 items on the website (56 products, 11 categories,
customers, companies, shared catalogs, attribute sets and attributes, B2B settings). Clear Demo
Data then removed them all.

What the logs showed:

- Install: "left ... alone: the store already has it" for most products, customers and
  companies. It created only 6 products and set 6 stock quantities.
- Uninstall: "decided what to take back: 159 objects, 0 kept", deleted the 6 products and 153
  shared-catalog links, then "took everything back".

## What the code does (read 2026-11-24)

Engine is `src/features/data-installer/services/demoBuilderEngine/`.

- Uninstall removes only what the install record lists. Correct by design: the store's own data
  is not ours to delete (reversibility means undo what we did, not more).
- Records the install found already there go on the record as `adopted` (`productsKind.ts`).
  Uninstall's first step, `leaveAdopted` (`runPack.ts`, about line 354; `adoptedObjects.ts`),
  drops them and leaves them in the store. So "159" already excludes them, and nothing says so.
- "took everything back" is logged after `takeBackAll` **unconditionally**, even when some
  removals were refused (`runPack.ts`, about line 371). Only deleting the record checks
  `kept`/`refused`.

## The defects

1. **The SC is never told that reused records stay.** Not at install ("left alone" is a log line)
   and not at uninstall. The success message reads as "the pack's data is gone".
2. **"took everything back" is said even when removals were refused.**
3. **No pointer from Uninstall to Clear Demo Data.** When the website still holds pack-shaped data
   after an uninstall, the SC needs to know Clear Demo Data is the tool for that.

## What done looks like

- The install result says how many records were already in the store and will stay on uninstall.
- The uninstall result says what it removed, what it left because the store had it first, and
  points to Clear Demo Data when the SC wants the website emptied.
- The success line is true: refused removals are reported, not covered by "everything".
- Same words on the agent surface (`uninstall_datapack`, `install_datapack`).
- Regression test: an uninstall with adopted records does not report "everything"; one with a
  refused removal does not either.

## Checked and ruled out

- **SKU decimal points.** The store had `bodea-vr-rack-2.4GHz` and the install logged creating
  `bodea-vr-rack-24ghz`. The engine changes no SKUs: existing-product matching only lowercases
  (`bulkProducts.ts`, `productsKind.ts`), and log lines print the pack's SKU as given. So the pack
  itself very likely carries the `24ghz` SKUs, and the store's `2.4GHz` products came from
  somewhere else (an older pack or a hand-made set). Result: the store held **both**, two products
  for each item. Uninstall deleted the 6 it made, which is right. Open: which SKU form is correct,
  and should the pack be fixed. Small inconsistency found: the on-record check
  (`productsKind.ts`, about 247) compares case-sensitively while the store check lowercases.
- **The 93-second-old read.** Install reused the changes check's read from Commerce
  (`services/commerceReadWindow.ts`: 5-minute window, cleared by any write through the same
  client). By design. It would miss an edit made in the Commerce Admin within those five minutes.
  Low risk; noted, not filed.

Filed 2026-11-24 from a colleague's bug report. Related: [[DI-21]], [[DI-19]].

## Shipped so far

- 2026-11-30  fix(datapacks) 92f476656 on fix/di-22-bodea-install (pushed, not merged): uninstall says how many records it left because the store had them first and that Clear Demo Data can remove them; install says so up front; replacing a pack does not; log no longer says 'took everything back' over a refusal. Four Opus reviews, all findings fixed; full checks green. Left: live check (install over existing Bodea data, then Uninstall).
- 2026-11-29  docs(backlog): DI-19, DI-20, DI-21 built; DI-22 records the pack fix and what is left (`8ef157225`)
- 2026-12-09  Released in v1.0.0-beta.154
