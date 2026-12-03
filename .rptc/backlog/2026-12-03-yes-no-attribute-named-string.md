---
id: DI-32
kind: fix
area: data-installer
needs: []
value: high
status: backlog
---

# Three datapacks hold yes/no attributes whose only option is the word "string"

Filed 2026-12-03. The owner saw a colleague's install of a datapack fail in a store where the Data
Installer service had installed that demo before. They remembered it as "a no value as a string".
The exact sentence on that screen is not known yet, so the cause below is the best fit, not proven.

## What is in the packs (read from the rebuilt zips of 2026-11-03)

Carvello (3 attributes), Grocery (7) and CitiSignal Original (4) define every yes/no attribute with one
option, the literal word: `{"label": "string", "value": "string"}`. In Carvello and Grocery `is_unique` is
`"string"` too. It looks like sample text from an API reference, copied into the brand's source.
Commerce supplies Yes and No itself, so such an attribute needs no options. CitiSignal (new), Luma and
Venia have none of this.

The same three packs, and CitiSignal (new), write the products' yes/no values as "Yes" and "No":
Carvello 8, Grocery 606, CitiSignal Original 36, CitiSignal (new) 44. The rebuild tool copied them from
import-form sources. It was corrected on 2026-11-06, after these zips were made.

Not known: what the library and the service hold today. Reading the library needs an Adobe sign-in.

## Why a store that has the demo already trips over it

- **Empty store:** the engine creates the attribute in one call and never looks at its options.
- **The attribute is there already** (the service made it): `installAttribute` (`attributesKind.ts`) adds
  the options the store lacks. It sends "string", reads the options back, does not find it, and throws
  `Commerce did not keep the option "string" on winter_tire.` That throw is outside `tryRow`, so it stops
  the install, not one row. Inferred: that Commerce answers the read with only Yes and No. Not seen live.
- A reinstall of our own pack goes the same way (`repeatInstall.ts` calls `addMissingOptions`).

## Not the cause

Commit `9d9e934e1` (2026-11-06) sends a yes/no value written as a word as 1 or 0. It acts only where the
store's attribute is a yes/no one, and without it these four packs' products would be refused. Keep it.

## What to do

1. **Engine:** an attribute that is yes/no, in the pack or in the store, takes no options from a pack. Skip
   them in the create, the install onto an existing attribute, the repeat install and the preview. Test each
   with a pack that carries "string". An option Commerce did not keep skips that option, and the rows that
   need it, and does not stop the install.
2. **Packs:** in Carvello, Grocery and CitiSignal Original take out the "string" options and the "string"
   `is_unique`; in those and CitiSignal (new) write products' yes/no values as 1 or 0. First check what the
   library holds. Updating the library needs the owner's yes.
3. **The engine's live cycle** (`src/features/data-installer/CLAUDE.md`): install Carvello in an empty store,
   then again over a store that has these attributes, then uninstall.

## Related, found on the way

- **The service deletes and re-creates an attribute that already exists**
  (`ProductAttributeImportProcessor.js`, read at its `origin/main` of 2026-10-14). By our note in
  `attributesKind.ts`, that takes the attribute out of every set and wipes its values. So installing from the
  service after ours can empty fields both demos share, such as `color`. Ours never does this.
- **Products the store already has are left as they are,** and only the log says so. An SC who installs ours
  over a service install is not told that those products kept the old values.
- [[DI-13]] asks which of two copies of the same pack an SC should get.
