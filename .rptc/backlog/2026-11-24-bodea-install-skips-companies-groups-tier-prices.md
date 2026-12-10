---
id: DI-22
kind: fix
area: data-installer
needs: []
value: high
status: shipped
---

# Bodea install stops at B2B Companies, and skips rows while still saying "Installed"

## The field report (2026-11-24, beta.153)

Installing `bodea@main` from the library into an SC's project stopped at **B2B Companies**:
"Commerce did not make the company admin ...". The three shared-catalog steps after it never ran.
The SC's agent repaired Commerce by hand and retried; the source pack is unchanged. It found three
problems:

1. **Company admin has no customer group.** Commerce refused the admin customer:
   `Please make sure attribute "group_id" is not empty`. The pack's company rows give no group
   for the admin.
2. **A customer names a group the pack does not define.** One customer row references a
   customer group the pack's customer-group rows do not include.
3. **Tier price for "ALL GROUPS".** One product's tier price names `ALL GROUPS`. The importer looked
   it up as a named group and rejected the row; its configurable parent was skipped too. Those two
   missing products then caused 163 shared-catalog product assignment skips.

It also noted: data types report success despite skipped rows, and Verify checked 54 recorded
products and said they matched while the two skipped products were missing ([[DI-19]]).

## What the code does (read 2026-11-24)

Engine is `src/features/data-installer/services/demoBuilderEngine/`.

- **1, confirmed.** `adminId` (`companiesKind.ts`, about lines 155-163) makes the admin through
  `customerImportRows({ email, firstname, lastname })`. No `group_id`, though `group_id` is a
  supported column (`customerImport.ts`). Only the company gets a group. A failure skips the
  company.
- **2, confirmed.** An unknown group throws `MissingNameError` in `groupId`
  (`productLookups.ts`, about 281-298). The row is skipped and the rest go on. Only
  General/Default (General) and NOT LOGGED IN/Guest have aliases.
- **3, confirmed.** Tier prices resolve through `lk.groupId(String(tier.customer_group_id))`
  (`productsKind.ts`, about 187-191). A number like `32000` (Commerce's all-groups id) passes; the
  text `ALL GROUPS` has no alias and fails. The ACO export already handles 32000
  (`services/acoExport/acoPriceRows.ts`), the install does not.
- **Skipped rows.** A data type with skipped rows gets an amber `warning` row
  (`installNote.ts`, `runRows.ts`), but the Install step still says "Installed" because `isDone`
  counts `warning` as done (`importSteps.ts`, about 151 and 173).

## What done looks like

- Importer: the company admin gets a customer group (the company's group, or General).
- Importer: `ALL GROUPS` (and its usual spellings) resolves to Commerce's all-groups id.
- Pack: the Bodea datapack defines every customer group its rows name. The pack is ours to fix.
  Decide whether the importer should also create a group a row names but the pack lacks, or keep
  skipping and say so plainly.
- An install with skipped rows does not end on a plain "Installed". It says how many rows were
  skipped and where.
- Regression tests for each of the three row shapes, and for the Install step line with skips.
- Live check: a clean install of Bodea into an empty store completes every data type.

Filed 2026-11-24 from a colleague's bug report.

## Shipped so far

- 2026-11-30  fix(datapacks) cba256602 on fix/di-22-bodea-install (pushed, not merged): company admin made in the company's group (public catalog's, else General); ALL GROUPS tier prices (any capitals) sent as 32000; Install ends orange 'Installed. Some rows weren't added.' with the counts on each type's row, and Verify still runs after it. Reviewed (opus, 1 low finding fixed), checks green. At that point the owner's part was the Bodea pack's missing customer group, whether the importer should create a group a row names but the pack lacks, and a live clean install of Bodea into an empty store (the pack and the install were done under DI-38 on 2026-12-04).
- 2026-11-30  Pack fixed locally (not published): the rebuilt Bodea zip (bodea@main, the library export of 2026-11-03, outside the public repo) gains the RackMaster customer group that one customer row names. It passes the Data Installer service's schema check and Demo Builder's row checks; a group cross-reference check finds nothing missing (the old zip: RackMaster). ALL GROUPS and the admin's group need no pack change (importer fixed). The library update and a live install followed under DI-38 on 2026-12-04, with the owner's yes.
- 2026-11-29  docs(backlog): DI-19, DI-20, DI-21 built; DI-22 records the pack fix and what is left (`8ef157225`)
- 2026-11-29  docs(backlog): DI-22 records the importer fix and what is left (`623066461`)
- 2026-12-04  A save writes `ALL GROUPS` for a tier price of every group, and says nothing of it. It wrote Commerce's id, 32000, and said "1 id could not be turned into a name…" (seen live). An install record or a saved datapack from before still matches: both are compared as the id.
- 2026-12-09  Shipped in v1.0.0-beta.154: every fix is in the tag (cba256602, ad418af7d); Bodea corrected in the library and seen live 2026-12-04.
