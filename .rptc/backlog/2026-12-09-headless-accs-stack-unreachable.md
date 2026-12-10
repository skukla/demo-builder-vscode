---
id: PL-136
kind: fix
area: platform
needs: []
value: low
status: dropped
---

# The Headless + ACCS stack can be picked by no demo package

`stacks.json` lists `headless-accs` ("Headless + ACCS"), but no package in `demo-packages.json` has a
`headless-accs` storefront: CitiSignal offers `headless-paas`, `eds-paas` and `eds-accs`, and the others
only Edge Delivery. So the stack is reachable from nowhere. `create_project` with
`package: citisignal, stack: headless-accs` answers `Package "citisignal" has no "headless-accs"
storefront` (measured 2026-12-08, during the beta.154 walk, when a headless ACCS throwaway was wanted
for test 14.7 step 3).

Decide one of: give a package (CitiSignal) a `headless-accs` storefront, or remove the stack and
everything that names it (no soft deprecation). Product choice; recommend asking whether a headless
storefront on ACCS is wanted at all. Until then, `list_stacks` offers an agent a stack it cannot build.

Filed 2026-12-09.

## Shipped so far

- 2026-12-10  Loop 2026-12-10 sized both options. Remove: the stacks.json entry and one line in stackHelpers.ts, plus test fixtures in 12 suites that use the id as sample data (21 lines in all). Add: a headless-accs storefront in CitiSignal's demo-packages.json entry beside its headless-paas one, and a live create to prove it builds. Parked for the owner's choice; recommendation: remove, unless a headless storefront on ACCS is wanted for a demo.
- 2026-12-10  docs(backlog): PL-136 sizes both options and parks the choice (`780f128b4`)
- 2026-12-10  2026-12-10 owner chose remove, then keep once the removal showed the stack IS reachable: an added (colleague's) demo with a headless storefront is offered under every headless stack, Headless + ACCS included (addedDemoCards.test.ts, storefrontResolver.test.ts). Only the shipped packages lack it. Agents are not misled: list_demo_packages gives each package's and added demo's availableStacks. Owner, 2026-12-10: keep it. Dropped, nothing to change.
