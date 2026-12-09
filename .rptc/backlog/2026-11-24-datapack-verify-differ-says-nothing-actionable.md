---
id: DI-19
kind: fix
area: data-installer
needs: []
value: high
status: shipped
---

# Verify Installation's "3 of 56 products differ" gives the SC nothing to act on, and checks the wrong set

## The field report (2026-11-24, beta.153)

An SC whose Commerce already held some Bodea products installed the Bodea datapack. The install
left the existing products alone, as it should. The Verify Installation step then said, in amber:
"3 of 56 products differ from the datapack". The owner's reaction: so what? Which three? Are they
the hand-made ones the install skipped? What should the SC do?

## What the code does (read 2026-11-24)

Paths under `src/features/data-installer/`. Engine is `services/demoBuilderEngine/`.

- The line is built in `importSteps.ts` (about line 207): a count and nothing else.
- A product "differs" when it is missing, a configurable has different options or children, its
  price differs, or a select/multiselect attribute value differs (`verifyInstall.ts`, about lines
  139-165 and 233-305). Other attribute types are not compared.
- **Which** products and **what** differs IS computed: up to 20 examples per finding, each with
  SKU, attribute, pack value and store value (`types.ts`, about 374-378). Only the agent tool
  `verify_datapack_install` returns them. No webview reads `.examples`. The human surface gets the
  count only.

## Two defects under the wording

1. **It checks products the install did not write.** Products the store already had are put on
   the install record as `adopted` (`productsKind.ts`, about 252-256). Verify builds its set from
   every product on the record and does not drop adopted ones (`verifyInstall.ts`, about 240-247).
   So a pre-existing or hand-edited product is graded against the pack as if the install made it.
   The 3 in the report are very likely adopted products. Unconfirmed until someone reads the
   examples for that install.
2. **It does not check products the install skipped.** A row that failed is never recorded, and
   verify only checks recorded products. In a second field run ([[DI-22]]), two pack products were
   skipped; verify checked 54 and reported matches while those two were missing entirely.

## What done looks like

- Verify grades what the install wrote. Adopted products are reported separately, in words like
  "3 products were already in your store and were left as they are", not as a problem.
- Every pack product that is not in Commerce afterwards is counted as missing, whether or not it
  was recorded.
- The SC can see which products differ and how (the examples already exist), and the line tells
  them what to do, or that nothing needs doing.
- Agent surface: `verify_datapack_install` gets the same adopted/missing split.
- Regression tests: an adopted product that differs is not a failure; a skipped row is missing.

Filed 2026-11-24 from a colleague's bug report.

## Shipped so far

- 2026-11-30  fix(datapacks) 92f476656 on fix/di-22-bodea-install (pushed, not merged): products the store had before are left out and counted (check.alreadyThere); the end-of-install check checks every asked product, so skipped rows count as missing; a later check (verify_datapack_install) keeps to the record, since records before beta.153 never listed pre-existing products; the Verify row names which products differ and how, with 'Check them in the Commerce Admin.'. AI_CONTEXT_VERSION 70. Left: live check.
- 2026-11-29  docs(backlog): DI-19, DI-20, DI-21 built; DI-22 records the pack fix and what is left (`8ef157225`)
- 2026-12-09  Released in v1.0.0-beta.154
