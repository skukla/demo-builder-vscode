---
id: AB-88
kind: fix
area: app-builder
parent: AB-16c
needs: []
value: med
status: shipped
---

# Move stock offers only the warehouses the selected products' ERP holds

Filed 2026-11-21 from the backlog reconciliation (AB-16c named it as left; no item carried it).

With two ERPs on one store, the Admin page's Move stock pickers list every warehouse in Commerce,
including the other ERP's. Verified on commerce-erp-integration origin/main: the
`actions/erp/move-stock` GET returns `listSources()`, which is every `inventory/sources` row, and
nothing filters by the owning ERP of the selected products.

Done when the pickers list only the sources the selected products' ERP owns, with a test that has
two ERPs.

## Checked 2026-12-03

Still true on commerce-erp-integration main (86b6296). The page asks for the warehouses without
saying which products are selected, so the action could not filter even if it wanted to. The ERP
already answers its own warehouse list (`GET health`, `structure.warehouses`, each with how much
stock it has there). demo-erp needs no change.

## Design

**Which ERP holds a warehouse.** The ERP says so itself:

1. The ERPs that have stock there.
2. If none has, the ERPs that list it.
3. If no ERP lists it, nobody holds it.

Commerce's Default Source is nobody's, whoever has stock there. Products start in it, and moving them
back to it is how the demo setup is undone.

Rule 1 comes first because an ERP never forgets a warehouse it once heard of. One wrong move, put
right since, would otherwise offer the other ERP's warehouse for ever.

**What the pickers offer.** A warehouse every owner of the selected products holds, the Default
Source, and a warehouse nobody holds. The last is on purpose: the demo setup creates an empty
warehouse for an ERP and fills it with this very page (`docs/demo-setup.md`, story 1, in the
integration's repo). Until the first move, no ERP has heard of it.

| Selected | Offered |
|---|---|
| One ERP's products | That ERP's warehouses, the Default Source, and any nobody holds |
| Two ERPs' products | Those both hold, the Default Source, and any nobody holds |
| Products no ERP owns | Every warehouse, as before: no ERP is told of the move |
| One ERP on the store | Every warehouse, as before; the ERP is not asked |

Fewer than two left: the page says so in words (naming the ERPs) in place of the form. An ERP that
does not answer: the page says which one and offers nothing, because its warehouses would otherwise
look like nobody's. The move itself is unchanged.

Ownership is read for all selected products in one search, as the price publish does, so a large
selection still opens inside Runtime's 60 seconds.

**Undo:** nothing is written. Going back to the earlier release brings the long list back.

## Live check for the owner

**Owed after release: the Admin screen check below.** The owner merged and released on AB-90's live
check alone (2026-12-08), so this item's screens were never looked at. The code is deployed on the
store below; the four rows in the table are what remains.

**Where (2026-12-08):** the owner's one project with the integration serving three ERPs, on the
shared test instance. Its store, as read that day:

- The first ERP owns most of the catalog, including about 70 products stocked in a warehouse named
  after the SECOND ERP. By the design's rule (stock first), that warehouse is the first ERP's. That is
  correct, but it looks wrong on screen.
- The second ERP owns three products, all stocked in the first ERP's main warehouse. The third ERP
  owns eight, also there.
- Two more warehouses (disabled) hold only the first ERP's stock. The setup guide's empty warehouse
  is no ERP's.

**Look, and expect** (Admin only: the warehouse list is a GET of `erp/move-stock`, and
`invoke_runtime_action` always POSTs; Runtime refuses `__ow_method` in a payload)

In Catalog > Products, tick the products, then Actions > Move stock between ERP warehouses:

| Tick | From and To list | Not listed (all are listed on today's release) |
|---|---|---|
| One second-ERP product | Default Source, the first ERP's main warehouse, the empty one | the warehouse named after the second ERP, both disabled ones |
| One third-ERP product | the same three | the same three |
| One first-ERP product | all six: no change, which is right | none |
| One first-ERP and one second-ERP product | Default Source, the first ERP's main warehouse, the empty one | the other three |

The "do not share two warehouses" message cannot appear on this store, because the empty warehouse
belongs to no ERP.

**Do not move stock into the empty warehouse to prove the stock rule.** The ERP that receives it
registers the warehouse in its settings (`registerWarehouses`, demo-erp `lib/settings.js`), and an
ERP reset wipes every collection except settings (`lib/admin.js`). So the warehouse would stay that
ERP's even after the stock moves back. Nothing undoes it today: that is a finding of its own. Prove
the move on the first ERP's own warehouses instead, or not at all. The rule is covered by
`test/box/move-stock-warehouses.test.js`.

## Shipped so far

- 2026-12-03  Built on commerce-erp-integration branch fix/warehouses-and-event-fields (7426c11, pushed, not merged, released or deployed). Tested with two real mock ERPs in process (test/box/move-stock-warehouses.test.js) and the page in a browser with made-up answers. One review; its two findings here (Default Source left out after the setup move, an empty row counted as stock) fixed with tests. Not checked on a real store.
- 2026-12-08  Branch (86fcc59, which takes in main) deployed to the owner's three-ERP project from its own folder (`git fetch` + `git reset --hard FETCH_HEAD`, then `redeploy_integration`), with the owner's yes. Not merged, pushed or released. The warehouse lists wait for the owner to look in Admin (table above). The stock move was not run: an ERP never forgets a warehouse, and a reset does not clear it.
- 2026-12-08  Released in commerce-erp-integration v1.0.0-beta.2 (PR #2, merge commit d45e454) on AB-90's live check alone. The Admin screen check above is still owed.
- 2026-12-09  Released in v1.0.0-beta.154
