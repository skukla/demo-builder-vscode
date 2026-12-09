---
id: DI-39
kind: fix
area: data-installer
needs: []
value: high
status: shipped
---

# After an uninstall that kept something, uninstalling again asks about changes the uninstall made

Filed 2026-12-04, seen live while walking the beta.154 release tests.

A B2B datapack's uninstall kept its shared catalog, because a company of the SC's was in it. The SC took
that company out and uninstalled again. The answer was CHANGES_NEED_ANSWER: "12 items changed since
install: 2 b2b shared catalog company assignments, and 10 b2b shared catalog categories. Nothing was
uninstalled." Nobody had changed them. The first uninstall had deleted those companies and categories,
and Commerce took their assignments with them. An SC who answers "save" writes a datapack of their own
without those rows.

## Cause

`decideRemovals` (`removers.ts`) kept an assignment on the record while either side of it stayed. With
the catalog kept, every assignment in it stayed recorded, though the company or category it named was
deleted in the same uninstall. The next check found the assignment missing from the store and read that
as the SC having deleted it.

## What it does now

The fix is in the record, not in what counts as a change. So an SC's real change after the first
uninstall still asks.

- An assignment leaves the record when either side goes. A company's or category's goes with it, with no
  write to the kept catalog, as Commerce did live. A product's is taken out by its own call first: nobody
  has seen what Commerce does with it when the product is deleted.
- What an uninstall keeps is read back once it has finished, and the record holds it as it is then. A
  cart rule kept for the SC's coupon no longer names a category that went, and that read as a change too.
- Uninstall, Clear, Reset, Delete and a switch all remove through one function (`removeRecordedPack`), so
  all of them have it.
- The sentence names the data types by their labels: "2 B2B shared catalog company assignments".

A record an earlier version already left in this state still asks once. Answer that the changes can be
dropped, and the uninstall takes the ended assignments off the record, also when the catalog stays.

**Left:** the live test, 3.3 in `.rptc/plans/beta-154-release-tests/overview.md`.

## Shipped so far

- 2026-12-09  Released in v1.0.0-beta.154
