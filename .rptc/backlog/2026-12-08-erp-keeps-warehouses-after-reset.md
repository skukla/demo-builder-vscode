---
id: AB-96
kind: fix
area: app-builder
needs: []
value: med
status: shipped
---

# An ERP remembers every warehouse it ever received stock for, and a reset keeps it

Filed 2026-12-08, found while preparing the AB-88 live check. Read from the
demo ERP's code, not seen live.

**What happens.** When the demo ERP receives stock for a warehouse, it adds that
warehouse to its own settings (`lib/settings.js`, `registerWarehouses`). An ERP
reset wipes everything except the settings (`lib/admin.js`). So once stock for a
warehouse has passed through an ERP, even by a move and a move straight back,
that warehouse belongs to that ERP for good. Since AB-88, Move Stock offers a
product only its own ERP's warehouses, so other ERPs' products stop being
offered that warehouse.

**Why it matters.** Whatever can be done can be undone (CLAUDE.md, the first
property). A test move cannot be put back to zero, which is why the AB-88 live
check skipped its stock move on 2026-12-08.

**What to decide.** Either the reset clears the remembered warehouses (and they
are learned again from stock as it arrives), or the ERP's settings screen can
remove one, or the warehouse list is worked out from current stock instead of
remembered. Check which fits the demo ERP's "standard ERP features only" rule.

## Shipped so far

- 2026-12-08  Fix built with the owner's choice (a reset clears the remembered warehouses; the next stock that arrives teaches them again): demo-erp branch fix/reset-forgets-warehouses, 4b32f98, pushed. Full ERP suite green after the screen build. Needs a demo-erp release, then an ERP integration update, with the owner's yes.
- 2026-12-08  Released in demo-erp v1.0.0-beta.2 (owner's yes, 2026-12-08). check_integration_updates offers it on a project with three ERPs; SCs get it with Update.
- 2026-12-08  docs(backlog): EDS-126 and AB-96 done, file EDS-128 (`e16669a6f`)
- 2026-12-08  feat(ai): read a page's saved versions in DA.live (`a691c758f`)
- 2026-12-08  docs(backlog): ERP fixes released, Bodea blocks released, file AB-96 (`5c5bfefc5`)
- 2026-12-09  Released in v1.0.0-beta.154
