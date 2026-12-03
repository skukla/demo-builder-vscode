---
id: AB-88
kind: fix
area: app-builder
parent: AB-16c
needs: []
value: med
status: built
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

Not run yet. It needs a store with two ERPs and the branch's code in the project's integration.

**Set up**

1. In Demo Builder, a project with the ERP integration and two ERPs, for example Northwind and
   Contoso. Apply the setup guide's warehouse step, so each ERP has its own warehouse.
2. Each ERP owns at least one simple product with stock in the Default Source. Note the quantities.
3. Put the branch's code in the project's integration and redeploy it (an agent can do both).

**Press, and expect**

| Do | Expect |
|---|---|
| Catalog > Products, tick one Northwind product, Actions > Move stock between ERP warehouses | From and To list the Default Source and Northwind's warehouse. Contoso's is not listed once it holds Contoso stock. An empty warehouse no ERP has used yet is listed |
| Move all of it from the Default Source to Northwind's warehouse | "Done." names Northwind ERP. Its product page shows the stock there |
| The same for one Contoso product, to Contoso's warehouse | "Done." names Contoso ERP |
| Open the page again for the Northwind product | Contoso's warehouse is not listed |
| Tick one product of each ERP and open the page | Neither ERP's own warehouse is listed. With only the Default Source left, the page says the two ERPs do not share two warehouses |

**Back to zero:** open the page for each product and move all of it back to the Default Source. Compare
with the quantities noted. The setup guide's Undo takes the warehouses away.

## Shipped so far

- 2026-12-03  Built on commerce-erp-integration branch fix/warehouses-and-event-fields (7426c11, pushed, not merged, released or deployed). Tested with two real mock ERPs in process (test/box/move-stock-warehouses.test.js) and the page in a browser with made-up answers. One review; its two findings here (Default Source left out after the setup move, an empty row counted as stock) fixed with tests. Not checked on a real store.
