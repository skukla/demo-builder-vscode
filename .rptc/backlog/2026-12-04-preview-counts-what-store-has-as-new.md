---
id: DI-36
kind: fix
area: data-installer
needs: []
value: med
status: shipped
---

# The preview before an install counts records the store already has as new, for B2B and customers

Filed 2026-12-04, seen live while walking the beta.154 release tests.

Previewing Bodea against an instance that already held its companies, customer groups and shared
catalogs (put there by the Data Installer) answered `add: 3` companies, `add: 2` groups, `add: 2` shared
catalogs and so on, with `inStore: 0`. The preview told products, attributes, options, sets,
assignments, cart rules and stocks apart, and answered "none" for the rest.

## What the install does when the store has the record

Read from the engine (`src/features/data-installer/services/demoBuilderEngine/`) on 2026-12-04. Each is
left as it is, so each belongs under `inStore`.

| Kind | Matched by | Where |
|---|---|---|
| customers | the email, on the install target's website | `customerKinds.ts:148` |
| customer groups | the code, exactly | `customerKinds.ts:83` |
| companies | the name, else the datapack's company email | `companiesKind.ts:194` |
| shared catalogs | the name; else the customer group's own catalog stands in for it, since Commerce holds one per group | `sharedCatalogKinds.ts:167`, `:171` |
| companies, categories and products in a shared catalog | what that catalog holds now | `sharedCatalogKinds.ts:258` |
| categories | the name under the same parent, from the root down | `categoriesKind.ts:111` |

## What it does now

- The preview matches every one of these with the install's own reads (`alreadyInStore.ts`).
- A datapack that replaces the one the demo uses is previewed as it will run: the old one goes first,
  so what it made is counted as new again. Before this, a switch to a newer version of the same datapack
  counted its products as already there.
- Customers in the import form (`customers_export`) were never counted by the preview at all. They are now.
- When the store already has all of it, the install window says "Adds nothing new to the store. The demo
  starts using Bodea." A switch says "Bodea adds nothing new." Both used to show an empty table.

**Left:** the live test, 2.4 in `.rptc/plans/beta-154-release-tests/overview.md`.

## Shipped so far

- 2026-12-09  Released in v1.0.0-beta.154
