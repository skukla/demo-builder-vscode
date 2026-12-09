---
id: PL-136
kind: fix
area: platform
needs: []
value: low
status: backlog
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
