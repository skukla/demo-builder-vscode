---
id: PL-14
kind: chore
area: platform
parent: PL-11
needs: []
value: high
status: shipped
---

# ADR-016 enforcement tooling — the seven artifacts

The gap list from the owner's "what do we need to create" review (2026-08-28).
Build BEFORE the convergence batches — the gates are what make every
subsequent fix measurable and irreversible.

**Group A (immediate — each is the mechanism its burn-down needs):**
1. fail-on-console jest setup gate, allowlist seeded at the current ~1,000
   noise lines (the allowlist IS PL-15's burn-down ledger from day one)
2. eslint-plugin-jest adoption (warn tier -> ratchet to error)
3. family-testUtils check (multi-suite subject without shared setup -> ledger)
4. tests-tree clone ratchet (159) pinned into the codebase-sweep skill beside
   the src ratchet (66)

**Group B (release-cut instruments):**
5. test-strategy-scan skill — the witness/craft/noise/coverage censuses
   promoted from one-off scripts to a repeatable reconciled pass
6. Stryker mutation-pilot config + runner skill (scope: convergence-queue
   services + worst-covered load-bearing files; release-cut cadence)

**Group C:**
7. webview-test-authoring skill gains ADR-016 pointers (target double style,
   act()-wait rules)

## Shipped so far

- 2026-08-28  GROUP A COMPLETE (2026-08-28, attended run): (1) console gate — fails any test emitting console.error/warn unless its suite is on the burn-down ledger; ledger seeded from a measured collect-run at 68 of 1,179 suites; planted violation proves it fails; live in CI (both setup files import it). (2) eslint-plugin-jest adopted — 3 rules at ERROR (focused tests, identical titles, malformed expects), 8 at warn; first run found a REAL defect (ProjectCreationStep had two tests sharing a title while the second asserted something else — renamed) plus 3 rule-misreads of the deferred-assertion pattern, annotated with reasons. (3) family-setup check — 89 shared-setup-less families frozen, new ones fail (planted family proved it); ranked worklist written: 20 real targets, 27 small, 42 legitimate splits, ~2,446 removable lines. (4) tests-tree clone ratchet 160/2.44% pinned into codebase-sweep WITH its producing command (verified reproducible). Full suite green throughout: 1,179 suites / 15,242 tests.
- 2026-08-30  feat(tooling): Stryker mutation pilot — 93% of defects caught, and the 7% named (`03dc1181f`)
- 2026-08-30  feat(tooling): test-strategy-scan — the release-cut read of the SUITE, not the run (`f652d40ed`)
- 2026-08-31  docs(skills): webview-test-authoring gains its ADR-016 pointers — PL-14 item 7 (`84ce663e3`)
- 2026-08-31  Item 7 (webview-test-authoring ADR-016 pointers) shipped — all seven artifacts now landed. Left at 'built', not 'shipped': the instruments run, but nobody has yet authored a webview test against the new sections.
- 2026-08-31  test(eds): the daLiveAuthPrompt family, where most of the shared setup was dead (`eeeab76e0`)
- 2026-08-31  test(ai): the mcpInspector family shares its harness — and the comment that stopped it (`91151d7cf`)
- 2026-08-31  test(dashboard): the configure family — four suites, and most of the shared setup was nothing (`9a2fe7952`)
- 2026-08-31  test(eds): the edsPipeline family, and the casts it makes countable (`552458ce6`)
- 2026-08-31  test(eds): daLiveConfigService — the whole mock preamble was dead (`c5a3fd5bf`)
- 2026-08-31  test(mesh): the meshVerifier family, where six lines existed to serve each other (`ae5ec11e9`)
- 2026-08-31  test(mesh): the deployMesh family, and a hoisting rule worth stating once (`cd8f34469`)
- 2026-08-31  test(ai-bundle): aiContextWriter shares its fixtures — and this one was real duplication (`39f2b8f48`)
- 2026-08-31  test(components): componentManager — seven mocks and one line, serving each other (`ed77adc30`)
- 2026-08-31  docs(tests): 79 dead mocks across eleven families, recorded where it will be found (`bfe597189`)
- 2026-08-31  test(eds): the last two families — and the root I parked them on was never the blocker (`e47598f5b`)
- 2026-08-31  feat(tooling): dead-mock-scan — the probe that found 79 dead mocks, made repeatable (`221d2f322`)
- 2026-08-31  test: the ledgered families are swept — 37 dead mocks, and 45 with nothing to find (`97c82a5db`)
- 2026-08-31  test: 7 more dead mocks, and one family whose entire shared set was dead (`4f19c2036`)
- 2026-08-31  test: 22 more dead mocks, found by pointing the new scan at four ledgered families (`6edeaa32c`)
- 2026-08-31  test: delete the 43 redundant automocks the new scan found (`90bb27df8`)
