---
id: DI-32
kind: fix
area: data-installer
needs: []
value: high
status: shipped
---

# Datapacks hold yes/no attributes whose only option is the word "string"

Filed 2026-12-03. The owner saw a colleague's install of a datapack fail in a store where the Data
Installer service had installed that demo before. The owner confirmed the same day that the word
"string" was on the screen. So the cause below is the one that was seen.

**Done:** the engine, and the packs in the library. **Left:** the live test, section 12 of
`.rptc/plans/beta-154-release-tests/overview.md`.

## What was in the packs (the library, read 2026-12-03)

It is sample text from an API reference, copied into our packs. The Data Installer's own versions are
right (options Yes and No, flags `"0"`), so the mistake was ours.

| Pack | What said "string" |
|---|---|
| Carvello | the one option of 3 yes/no attributes; `is_unique` on all 8 |
| Grocery | the one option of 7 yes/no attributes; `is_unique` and six more flags on all 10 |
| CitiSignal Original | the one option of 4 yes/no attributes |
| Health and Beauty | `is_unique` on 6; two rows for Commerce's own `giftcard_amounts` and `giftcard_type`, their `frontend_input` too |
| WKND | `is_unique` on 2 |

Luma, Venia and CitiSignal (new) had none of this.

**Corrected in the library 2026-12-03, with the owner's yes:** the options became Yes and No, the flags
`"0"`, and the two gift card rows were dropped. Only `product_attributes` was sent. Read back, every
other data type was unchanged. Saved packs, zip files and stores installed from the old packs can still
hold "string", so the engine has to take them.

**Left as they are:** products' yes/no values written "Yes" and "No" (Carvello, Grocery, both CitiSignal
packs). The engine has sent them as 1 and 0 since `9d9e934e1`, and the fix keeps that.

## Why a store that had the demo tripped over it

- **Empty store:** the engine made the attribute in one call and never looked at its options.
- **The attribute was there already:** the engine added the options the store lacked. It sent "string",
  read the options back, did not find it, and stopped the whole install with
  `Commerce did not keep the option "string" on winter_tire.`
- **Installing our own pack again** did not go that way when the pack was unchanged: nothing is sent for
  an unchanged row. It did when the pack's options had changed. This item first said every reinstall did.

What Commerce does, read in Magento's public source (2.4.7), not seen live:

- An option sent to a yes/no attribute is stored and never listed. The list is always Yes and No.
- A flag holding "string" is stored as 0, which means no. We sent it as it was.
- An input type of "string" is refused, so such a row is skipped. For an attribute the store has, the
  row's options were sent too.

## What the engine does now

- **An attribute takes options from a pack only if it is a dropdown, a multi-select or a swatch,** in the
  pack and in the store (`attributeInputs.ts`). That holds in the create, the install onto an attribute
  the store has, the repeat install and the preview. Verify reads only dropdowns and multi-selects.
- **An option Commerce does not keep is skipped,** with the products that need it, and the install goes
  on. A product whose value is a number no longer falls back to another option with that id, and nor does
  a cart rule. Nothing of the option stays on the install record, so an uninstall never deletes one the SC
  adds by hand. The next install tries it again.
- **A flag that says "string" is left out,** so Commerce uses its own default.
- **A save** writes Yes and No alone for a yes/no attribute. A save right after installing an old pack
  finds nothing changed.
- **Records made before the fix** need nothing. One left by the failed install settles at the next
  install or uninstall. One from an install that worked shows nothing to update, for the old pack and for
  the corrected one.

Tests: `attributesKind-sampleText.test.ts`, with the real rows in `commerceSampleTextFixtures.ts`.

## Not changed

- Copying an old pack to the Data Installer, or building a pack from a product export on top of one,
  copies its attribute rows as they are.

## Related, found on the way

- **The service deletes and re-creates an attribute that already exists**
  (`ProductAttributeImportProcessor.js`, read at its `origin/main` of 2026-10-14). By our note in
  `attributesKind.ts`, that takes the attribute out of every set and wipes its values. So installing from the
  service after ours can empty fields both demos share, such as `color`. Ours never does this.
- **Products the store already has are left as they are,** and only the log says so. An SC who installs ours
  over a service install is not told that those products kept the old values.
- [[DI-13]] asks which of two copies of the same pack an SC should get.

## Shipped so far

- 2026-12-09  Released in v1.0.0-beta.154
