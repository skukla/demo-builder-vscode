---
id: DI-37
kind: fix
area: data-installer
needs: []
value: high
status: shipped
---

# Installing an unchanged B2B datapack again tries to delete its company admins

Filed 2026-12-04, seen live while walking the beta.154 release tests.

A datapack with 3 companies was installed: companies made, 3 admins made. `preview_datapack_changes` on
the unchanged datapack then answered customers `remove: 3`, naming the three admins. `install_datapack`
sent the deletes, Commerce refused each ("Cannot delete the company admin"), and the SC was told "3
customers weren't removed: Commerce wouldn't delete them. Installing the datapack again tries again."
Nothing was lost only because Commerce refuses.

## Cause

`adminId` (`companiesKind.ts`) makes a company's admin and records it as a customer. The datapack names it
only inside its company, not in its customers. So the reinstall took it for a customer the datapack no
longer has. The same kind of fault as DI-8: the record and the datapack name one thing two ways.

`fullCycle.test.ts` did not see it because it never ran companies. It named `runPack-b2b.test.ts` as the
proof for them, and the datapack there lists its company's admin among its customers too.

## What it does now

- A customer the datapack's companies name is the datapack's own (`companyAdmins.ts`): in the preview, the
  reinstall, the count of changes and a save.
- An admin never goes while its company stays, whatever the datapack calls the admin now.
- An admin of a company the new version no longer has goes, after its company. This holds for a datapack
  with companies and no customers too, where the admins used to be left out of every comparison.
- An uninstall still takes the admins. An SC's own change to an admin is kept and counted, as for any
  customer. A newer version's new name for an admin is written, as for any customer.
- Installing only the companies now brings the datapack's customers with them (`importDependencies.ts`),
  since some of them are the admins. Without them, an update that changed companies alone could not tell
  an admin the datapack still has from one it dropped.
- An admin recorded before this fix needs nothing: it reads as unchanged.

`fullCycle.test.ts` now runs companies and shared catalogs in a datapack that names its admins only with their
companies, and the preview is part of every cycle. The way to name another file's test instead is gone.

Known and left as it was: a company's row holds its admin's name, so an SC who renames an admin is told
of two changes, the customer and the company.

**Left:** the live test, 2.3 in `.rptc/plans/beta-154-release-tests/overview.md`.

## Shipped so far

- 2026-12-09  Released in v1.0.0-beta.154
