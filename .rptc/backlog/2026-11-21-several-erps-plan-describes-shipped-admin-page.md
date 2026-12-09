---
id: AB-89
kind: chore
area: app-builder
parent: AB-16k
needs: []
value: low
status: shipped
plan: several-erps
---

# The several-ERPs plan describes the tabbed Admin page that shipped

Filed 2026-11-21 from the backlog reconciliation (AB-16k named it as left).

`.rptc/plans/several-erps/overview.md` §5b (lines 96-103) still describes the side-list design and
cites `preview/next.html`, which was deleted (commerce-erp-integration a3111fc). Line 166 still lists
"The integration page design in §5b" as an open question. The shipped page uses tabs.

Done when §5b describes the tabbed page as built, and the open-question line is closed with where
it was decided.

## Shipped so far

- 2026-11-23  docs(several-erps): the Admin page section describes the tabbed page that shipped (`ad4b63901`)
- 2026-12-09  Released in v1.0.0-beta.154
