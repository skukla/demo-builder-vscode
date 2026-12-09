---
id: EDS-83
kind: fix
area: eds
needs: []
value: low
status: shipped
---

# Demo Team's Table uses a colour the template never defines

Filed 2026-11-24, found while writing the shipped block examples (EDS-71).

`blocks/table/table.css` in `demo-system-stores/accs-citisignal` (commit `31ca953`, line 60) sets a
background with `var(--light-color)`. The B2B template that Starter and CitiSignal storefronts are
built from uses that name in its own `styles/styles.css` (lines 409 to 437 at `f8eb94d`) but never
defines it, so the background is empty.

Fix in the library: use a defined colour or a `var()` fallback. The template's own use is Adobe's
and out of scope.

## Shipped so far

- 2026-12-03  Still there at 31ca953, and on the demo team's own site too, which does not define the colour either. Only the striped style is affected. Fix tried in a local copy (--color-neutral-200); in the same message as EDS-82.
- 2026-12-08  Owner chose to fix it on our side. Built, not released: a code patch
  `demo-team-table-stripe-colour` in the patches repo's `citisignal-b2b` ledger (branch
  `fix/demo-team-colours`) adds a `--color-neutral-200` fallback to line 60. A browser render over
  the template's styles showed the odd rows go from no colour to `#f5f5f5`. It needed the same
  widening of the patch target rule to `.css` under `blocks/` that EDS-82 made. CitiSignal lists
  the patch; Starter gets it from the step that applies every shipped patch wherever its text fits
  once. Ships when the patches branch is merged (that publishes a patches release) and an extension
  release carries this branch.
- 2026-12-08  fix(storefront): the demo team's striped tables show their stripes (`dd6f31561`)
- 2026-12-09  Shipped 2026-12-08: the fix went into eds-demo-patches (PR 5), released by its gate as v1.1.12 at the beta.154 cut.
