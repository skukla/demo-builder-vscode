---
id: DI-35
kind: fix
area: data-installer
needs: []
value: high
status: shipped
---

# Clear Demo Data lists an attribute as removed, leaves it, and says everything is done

Filed 2026-12-04, seen live while walking the beta.154 release tests.

The store held the yes/no attribute `winter_tire`, made by hand. Carvello was installed over it, so its
record does not list that attribute. `check_demo_data` listed 8 attributes as removed, `winter_tire`
among them. `clear_demo_data` uninstalled Carvello first, removed the 2 products made by hand, answered
`attributes: 0` and "Done", and the attribute was still in the store. A new check then listed nothing,
so nothing would ever remove it.

## Cause

The list is planned as if the datapack were gone. The clearing plans again after the uninstall, and an
attribute, an attribute set or a customer group is only looked at because a product or customer going
uses it. The uninstall had taken those with it. `withinPlan` accepts a shorter plan, so nobody was told.

## What it does now

- The plan made after the uninstall also looks at every group, set and attribute the shown list meant
  to remove (`lookAgainAt`, `wipeUnfinished.ts`). Every keep rule still decides on the store as it is
  then. Clear Demo Data and Clear Commerce Instance share this (`clearShown`, `wipeRun.ts`).
- Something listed that stays after all is said on its row and in the answer, like a write Commerce
  refused, and the next clearing looks at it again (`wipeStayed.ts`). So is a type that could be read for
  the list and not afterwards.
- The note for the next clearing is left before the uninstall begins, not after it. A clearing that
  stops on the way, however it stops, no longer loses what led to these things.

Checked for the same fault: companies, customers, categories, cart rules, products and settings. Each is
found through the website or the category tree, so an uninstall does not hide one.

**Left:** the live test, 4.4 in `.rptc/plans/beta-154-release-tests/overview.md`.

## Shipped so far

- 2026-12-09  Released in v1.0.0-beta.154
