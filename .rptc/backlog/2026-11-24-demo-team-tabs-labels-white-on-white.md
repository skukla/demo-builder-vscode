---
id: EDS-82
kind: fix
area: eds
needs: []
value: med
status: shipped
---

# Demo Team's Tabs shows inactive tab labels white on white

Filed 2026-11-24, found while writing the shipped block examples (EDS-71).

`blocks/tabs/tabs.css` in `demo-system-stores/accs-citisignal` (commit `31ca953`, lines 27, 47 and
55) uses `var(--color-brand-1000)`. The Demo Team library goes to Starter and CitiSignal storefronts
(`block-libraries.json`, `defaultForPackages`), and both are built from the B2B template, whose
`styles/styles.css` defines `--color-brand-300` to `--color-brand-700` only (read at `f8eb94d`).
The colour is empty, so the inactive labels disappear.

Fix in the library: use a colour the template defines (such as `--color-brand-700`), or give the
`var()` a fallback.

## Shipped so far

- 2026-12-03  Still there at 31ca953. Fix tried in a local copy (a #000 fallback in the three places); a message for the demo team is written for the owner to send.
- 2026-12-07  Re-checked: still there at the library's HEAD `31ca953`; the template's HEAD
  (`a92bb50`) still defines only `--color-brand-300` to `--color-brand-700`. Line 27 is the one
  that hides the labels: it is the inactive tab's `background-color`, and its text is
  `--color-neutral-50` (`#fff`), so an empty background leaves white text on the white page.
  Lines 47 and 55 are the hover and selected text colours, which fall back to inherited text.
  The library fix, all three lines: `var(--color-brand-1000, var(--color-brand-700))`.
  Nothing to change in this repo; the item waits on the library's owners.
- 2026-12-08  Owner chose to fix it on our side. Built, not released: a code patch
  `demo-team-tabs-colour` in the patches repo's `citisignal-b2b` ledger (branch
  `fix/demo-team-colours`) adds the `--color-brand-700` fallback to line 27 only. A browser
  render over the template's styles showed hover and selected text already read (dark grey on
  grey or white), so lines 47 and 55 are left alone. Patches could only touch `.js` files, so
  both copies of the target rule (the patches repo's validator, this repo's
  `patchTargetPolicy.ts`) now also accept a `.css` file under `blocks/`; a block's JavaScript
  can already set any style. CitiSignal lists the patch; Starter gets it from the step that
  applies every shipped patch wherever its text fits once. Kept out of the `b2b` ledger because
  the canary storefront has no demo-team blocks. Ships when the patches branch is merged (that
  publishes a patches release) and an extension release carries this branch.
- 2026-12-08  fix(storefront): the demo team's inactive tabs get a background (`c14c4b7dd`)
- 2026-12-09  Shipped 2026-12-08: the fix went into eds-demo-patches (PR 5), released by its gate as v1.1.12 at the beta.154 cut.
