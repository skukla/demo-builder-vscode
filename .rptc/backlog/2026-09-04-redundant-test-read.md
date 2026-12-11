---
id: PL-42
kind: fix
area: platform
needs: []
value: high
status: active
parent: PL-22
rechecked: 2026-12-11 pass (look at b2052a2, 8d53379, ae197c4, 0241054 already in v1.0.0-beta.154; features/updates/services/envMerge.ts; features/eds/services/reset/edsResetUI.ts)
---

# Read the redundancy lists and delete what pins nothing — about half of every suite is a candidate

**Owner directive, 2026-09-03 23:30: capture this so it is not lost tomorrow.**

## What is known

Mutation testing says whether a test would CATCH a defect. It does not say whether a
test is NEEDED. That second question is now measurable exactly: with Stryker's bail
OFF, every test that catches a planted defect is recorded, and a greedy minimal cover
finds the smallest set of tests that still catches everything. Tests outside that set
are droppable TOGETHER without losing a single catch.

Two modules measured exactly on 2026-09-03:

| Module | Tests | Smallest set keeping every catch | Droppable together |
|---|---|---|---|
| `features/updates/services/envMerge.ts` — hand-written, the 100% pilot | 15 | 8 | **7** |
| `features/eds/services/reset/edsResetUI.ts` — written by the loop that night | 76 | 40 | **36** |

Same ratio in the hand-written suite as in the loop's. The whole 16-test
`edsResetUI-sampleData` suite is droppable: everything it catches, the auth and app-check
suites already catch. Tests overlap by nature — several inputs down one path trip the
same mutations; a CONTROL pinning the negative case catches nothing the positive case
does not — so this is not a defect in how tests were written. It is invisible until
kills are counted per test.

**The overnight sweep** (`node scripts/mutationRedundancySweep.mjs`, chained behind the
2026-09-03 goal queue) runs this over every finished module. Per-module counts land in
`reports/mutation/redundancy/summary.jsonl`; each module's named droppable list is in
`reports/mutation/redundancy/<stem>.json`, readable with
`node scripts/mutationRedundantTests.mjs <report> --bail-off`. `reports/` is gitignored;
re-run the sweep to regenerate (resumable, skips modules with a report).

## What "droppable" does NOT mean, and why this is a read, not a delete

Dropping loses no CATCH of these mutations. It can lose MEANING:

- Mutations are a finite probe — flipped conditions, deleted lines, changed literals. A
  test that pins call ORDER, a message an SC reads, or a documented defect can catch
  nothing another test does not and still guard something no mutation touches.
  `envMerge`'s "a renamed variable leaves the new name EMPTY — this is what breaks the
  deploy" is on the droppable list and documents a known bug.
- Some redundancy is deliberate: a named control, a worked example, a regression pin
  whose title tells the story.
- The greedy's choice between two mutually-covering tests is arbitrary. Keep the clearer
  one, not the one the algorithm happened to meet second.

## The work

Per suite, for each test on the droppable list, one question: **does it pin something no
mutation probes?** If not, delete it. Expect a third to a half of each list to go. Do the
two measured modules first, so the reading protocol is proven on known ground before it
is applied to 130 more.

Record the outcome per module in the mutation ledger's neighbour, or here: tests before,
tests after, and the ones deliberately kept from the list with the reason. The suite
count in the handbook is pinned by a test; expect to lower it.

## An open decision for the owner

The loop is about to add tests to ~400 more modules. Should each goal session run the
redundancy measure on its own module BEFORE committing and drop what pins nothing, so
the suite does not grow by half again? That adds a bail-off run (1–3 min) per module and
a judgement the sessions have so far been trusted with on ledger rows. Not decided;
raised here so the next queue is generated with the answer.

## Related

- [[PL-22]] — the burn-down this hangs off; the measure was built during it
- `scripts/mutationRedundantTests.mjs` — the analysis and its caveats, in its header
- `scripts/mutationRedundancySweep.mjs` — why the configs must sit at the tree root
- `.claude/skills/mutation-test-pilot/SKILL.md` — the cycle this extends

## Shipped so far

- 2026-09-03  docs(backlog): PL-42 — read the redundancy lists and delete what pins nothing (`d2b9f6a50`)
- 2026-09-04  docs(backlog): the redundancy sweep result, and a queue regenerated after shared.ts (`0241054e7`)
- 2026-10-03  night2-b: first two modules read on fresh bail-off measurements (the 2026-09-03 lists were stale: envMerge 15->22 tests, edsResetUI 76->88). Deleted 10 tests that duplicated another test's input and assertions: envMerge 22->19, edsResetUI 88->81. Proof: re-measured after deletion, every mutant has the same status (envMerge 33/33 killed, edsResetUI 280/326 killed, unchanged); plus 10 hand-planted defects, each failed the deleted test on the old suite and at least one other test on the new one. Kept 43 listed candidates (8 envMerge, 35 edsResetUI) that pin an argument, an order, an SC-read message, a branch input, or a documented live incident. Uncommitted on loop/2026-10-03-night2-b.
- 2026-10-03  test: delete ten tests that pin nothing, each proven covered by a planted defect (PL-42) (`ae197c40a`)
- 2026-10-04  night3-b: three more modules read on fresh bail-off measurements (errorFormatter 80 tests/52 droppable, fieldValidation 99/93, dataInstallerParsers 97/51). Deleted 9 that repeated another test's input class and assertion: errorFormatter 80 -> 74 (arrows-with-spaces, complex error chains, and the four 'Real-world' cases, each the same spaced-arrow string path as a kept test), fieldValidation-commerceUrl 2 table rows (javascript:void(0) beside javascript:alert(1); a space before the TLD beside a space inside the host), dataInstallerParsers-shapes 1 (a synthetic job duration beside the captured-fixture one). Proof: re-measured after deletion, every mutant has the same status (errorFormatter 143/146 killed, fieldValidation 20/21, dataInstallerParsers 262/266, unchanged); plus 10 planted defects, each failed the deleted test on the old suite and at least one kept test on the new one (two of them in Validator.ts, which fieldValidation's measure cannot see). Kept 187 listed candidates: table rows that each name a distinct input (both fieldValidation suites were already consolidated into data tables on purpose), captured-fixture contract tests that document a live divergence, absence-vs-undefined pins, fallback branches, boundaries. Rate here was 9 of 196, lower than one in six, because these suites had already been curated. Uncommitted on loop/2026-10-04-night3-b.
- 2026-10-04  night4-b (staged, uncommitted): two more modules read on fresh bail-off measurements (tokenManager 60 tests/37 droppable, projectConfigWriter 70/38). Deleted 8 that repeated another test's input with a subset of its assertions: tokenManager 60 -> 56 (still-bad refresh: its 'valid: false' assertion merged into the orchestration test that had the same input; 'expiry a year out' beside 'reports expiresIn in minutes'; 'empty entry' beside 'expiry but no token'; 'persists the minted access token' beside 'writes only the access token', which asserts the same call and its count), projectConfigWriter 70 -> 66 ('persist the integration display name' beside 'serialize entries verbatim'; 'omit appState when not deployed' beside 'NOT write meshState/appState'; 'title differs from the slug' beside 'writes the title alongside the slug'; 'does not backfill' beside 'omits the key entirely', which now names rule 2 in a comment). Proof: re-measured after deletion, every mutant has the same status (tokenManager 126/146 killed, projectConfigWriter 129/134, unchanged); plus 8 planted defects, each failed the deleted test on the old suite and at least one kept test on the new one. Kept the rest of the 75 listed: per-field omission pins, boundary pairs (exactly-100 / 101, the ten-minute floor and exactly-at), null-vs-absent store entries, argument assertions, the single-flight and cache suites.
- 2026-10-04  feat: save a blank-starter app to GitHub; adding is a card on every grid (`8d53379a1`)
- 2026-10-05  2026-10-04 day-b (staged, uncommitted): authCacheManager read on a fresh bail-off measurement (66 tests, 42 droppable). Deleted 6: three 'advance well past the TTL' expiry tests (validation, org list, console.where) that the boundaries suite pins at the exact instant; 'use custom TTL' (same input and assertions as 'cache as true', checked no TTL); 'cache validation as invalid' beside 'overwrite existing validation' (same false value + org); 'return true when flag is set' beside 'persist flag until read'. 66 -> 60. Proof: re-measured after deletion, 93/93 mutants killed before and after, no mutant changed status; plus 6 planted defects, each failed the deleted test on the old suite and at least one kept test on the new one. Kept the other 36 listed: per-cache default/empty pins, the jitter-band and granted/denied permission tests, the 'does not affect other caches' isolation pins.
- 2026-10-04  refactor: prerequisites shared.ts split by job; six duplicate cache tests removed (EDS-8, PL-42) (`b2052a23e`)
- 2026-11-21  Reconciled 2026-11-21: 7 of 141 measured modules read and trimmed. Left: the other ~134, densest first (stateManager, the Adobe entity fetcher's pieces, authenticationHandlers, adobeEntityService); the owner question on running the measure per goal session is still open.
- 2026-11-22  Paused 2026-11-22: back to backlog, last work 2026-10-04. Where it stopped is the 2026-11-21 reconcile line above.
- 2026-12-10  2026-12-10 loop: stateManager read on a fresh bail-off measurement (165 tests, 125 droppable). Deleted 18 that repeated another test's input with only a different error message, or a subset of its assertions, or that exercised only the suite's own fake emitter: errorHandling 7 (four duplicate error codes on the same save stage, the three 'Real-world' repeats), processes 2, dirtyTracking 3, disposal 6. 165 -> 147. Proof: re-measured after, all 149 mutants keep their status (122 killed, 26 survived, 1 no coverage), compared mutant by mutant with a control; plus 4 planted defects, each caught by a kept test. Kept the other 107 listed: they assert different fields, orders or branches no mutation probes. Next: the Adobe entity fetcher's pieces, authenticationHandlers, adobeEntityService.
- 2026-12-10  2026-12-10 loop: authenticationHandlers read on a fresh bail-off measurement (101 tests, 59 droppable). Deleted 5 in the messages suite whose exact payload another test asserts (the two subMessage repeats, the network-error repeat of the security test, two field-presence checks of messages pinned exactly elsewhere). 101 -> 96. Proof: re-measured after, all 363 mutants keep their status; 2 planted defects caught by kept tests. Kept the other 54: mostly 'should NOT call X' pins on login, which assert an absent call no mutation can probe, and distinct inputs (no project, force while signed in, undefined error message).
- 2026-12-10  2026-12-10 loop: adobeEntityService measured (41 tests, 5 cover, 36 'droppable') and NOT trimmed. The file is now only the wiring that builds the Adobe services (198 lines); its six suites drive the real read services through createEntityServices, so a test idle against the wiring can be the only test of adobeOrgReads, adobeProjectReads or adobeWorkspaceReads. Judging them needs one bail-off run mutating the wiring and those read modules together with these suites, which the sweep cannot set up (it picks suites by mirrored name). Same caution applies to the Adobe entity fetcher row: re-measure its pieces that way.
- 2026-12-10  test(auth): delete five sign-in message tests another test already pins exactly (`e956809fe`)
- 2026-12-10  test(state): delete 18 state manager tests that pin nothing another test does not (`802fe81c6`)
- 2026-12-10  docs(handoff): the afternoon loop's report, and its backlog notes (`ac6ebbb04`)
- 2026-12-10  2026-12-10 loop d: deleted 6 command runner tests (1eaad3479): mutants 311/311, 0 changed; planted bugs caught. daLiveContentOperations' 'cover 2 of 56' is not redundancy: the file is now 105 lines of wiring with 3 mutants, and its 56 tests reach the five modules it wires. Measure those modules instead. tokenManager and projectConfigWriter read and left whole (distinct inputs). Next: installHandler (170 tests, cover 55).
- 2026-12-10  test(shell): delete 18 process clean-up tests that repeat a stronger one (`eebc5a7aa`)
- 2026-12-10  docs(backlog): PL-42 names the split entity fetcher, PL-90 records the vsce upgrade (`584a0d9b2`)
- 2026-12-11  2026-12-10 loop d: installHandler 170 -> 157 in two commits (6ba0f03fc: the plugins suite had grown a twin of the decisions-plugins suite, 9 of 11 deleted after moving the one unique check; 4fd201cda: three cache tests repeated in decisions-final, one fnm copy). 437 mutants, 0 changed. wizardHelpers 178 -> 162: the nextButton suite (11) repeated navigation and libraries, plus 5 libraries copies; 389 mutants, 0 changed; review found a last-step 'stays Continue' pin no mutant can see, so it was added to the id-driven test. typeGuards re-measured (215 tests, cover 61) and left whole: its groups are distinct inputs (undefined vs null, stack ids, JSON shapes). daLiveContentCopy (165 tests, 83 mutants) not judged: its suites also reach the helper modules it calls, so it needs the joint run the 2026-12-10 adobeEntityService note describes.
- 2026-12-11  2026-12-10 loop d, evening: three more commits. debugLogger and ComponentRegistryManager, 10 tests deleted (8593b50a6): 230 and 133 mutants, 0 changed. integrationCardModel and skillsWriter, 2 deleted (b8e2a6fec): 595 and 126 mutants, 0 changed. importHandlers suites, 4 deleted after moving the error-text checks into their twins: the tests reach importStart.ts, which the sweep cannot score (no suite named for it), so two planted bugs are the proof. Not trimmed, because the score measures the wrong file: appBuilderComponentHandlers is now 164 lines of wiring (41 mutants, 202 tests that reach other modules), and 15 configGenerator tests catch nothing there because they test extractConfigParams and buildConfigGeneratorParams in other modules. The groups left in debugLogger, integrationCardModel and skillsWriter are distinct inputs: kept.
- 2026-12-10  test: delete two environment setup tests their sibling suites repeat (`7eea193ae`)
- 2026-12-10  test: delete two read descriptor row tests the catalog table repeats (`d4f54881b`)
- 2026-12-10  test: delete the older prerequisite renderers suite the split suites repeat (`eaaa86644`)
- 2026-12-10  test: make four focus trap tests ask the hook instead of their fixture (`60fbcf391`)
- 2026-12-10  test: fold eleven component config shape tests into the ones they repeat (`dda09b503`)
- 2026-12-10  test: delete six staleness, pipeline, wizard and builder tests another test repeats (`1c75fe3fd`)
- 2026-12-10  test: delete four grid and prerequisite tests another test repeats (`9d6902e78`)
- 2026-12-10  test: delete six sign-in message tests the handler suites repeat (`988b8c636`)
- 2026-12-10  test: delete an env file value suite the resolution tests repeat (`578d72b27`)
- 2026-12-10  test: delete two dashboard status tests the newer suite repeats (`247e948f3`)
- 2026-12-10  test: delete four import tests the scope and input tests repeat (`3095c0808`)
- 2026-12-10  test(wizard): delete 16 wizard helper tests another suite repeats (`c55174410`)
- 2026-12-11  2026-12-10 loop d, late evening: six more commits, 27 tests deleted or folded, one suite repaired. Every change measured with the redundancy sweep (0 mutants changed status in each) and proved with planted bugs that kept tests still catch. 1c75fe3fd: stalenessDetector, edsPipeline, WizardContainer, useProjectBuilder (888 mutants). dda09b503: useComponentConfig, 11 shape tests folded (217). 60fbcf391: four useFocusTrap tests asserted only on their own fixture; rewritten to ask the hook, 3 planted bugs now caught that none of them saw before. eaaa86644: the older prerequisiteRenderers suite, all 9 repeated in the -icons and -messages suites (159). d4f54881b: two readDescriptors rows the catalog table pins (474). 7eea193ae: two environmentSetup tests their sibling suites repeat (95). Lesson: S/stale.py missed old short-name reports such as useFocusTrap.json, so compare each report's date with the source's last commit. Stale September reports needing a re-measure: settingsSerializer, meshVerifier, extension, AdobeProjectPicker, adobeTools, demoPackageLoader, IntegrationDetailPanel, projectStatusUtils, updateManager. Read and kept whole: contentAuthoringTools, checkHandler, configGenerator, inExtensionMcpServer, readDescriptors' limit-default and promptId tests.
- 2026-12-11  2026-12-10 loop e: the nine stale September reports re-measured. Deleted 10: updateManager-checking 7 (the GitHub error group and two edge cases; the plumbing suite asserts each one whole), adobeTools 1 (the signed-out list_orgs test; the guards suite asks every tool signed out), demoPackageLoader 1 (unknown package AND stack, beside unknown package), meshVerifier-di 1 (asserted only that the constructor returned an object). Proof: the four modules re-measured after; updateManager 125, adobeTools 215 and meshVerifier 218 mutants unchanged. demoPackageLoader had one change: its empty-id test was the only one reaching an early exit, so it was put back. Plus 2 planted bugs, each caught by a kept test. Read and kept whole: AdobeProjectPicker (each gating test a separate rule), IntegrationDetailPanel, settingsSerializer, projectStatusUtils (droppable lists are distinct inputs and fields, not repeats). extension.ts had a report already and was not read this round.
- 2026-12-11  2026-12-11 loop e: extension.ts re-measured (its September report was stale; the file changed 2026-12-08). 119 tests, 63 cover, 53 droppable, 3 killed nothing. Deleted 5 from extension-activation-navigation: the projectLoaded true and false tests (word-for-word copies of extension-context's), two that asserted only that hasProject was called, and one named for a registerCommand failure it never set up. 119 -> 114. Proof: re-measured after, 294 mutants, 0 changed; a planted bug (projectLoaded always false) caught by the kept context test. The review also found the suite's remaining real activate() had no deactivate() teardown; added, as in extension-context. Kept the other 48 listed: activation wiring, sweep order and failure isolation, callback and MCP seam tests, and shouldReHomeToRoot's path cases, each a separate rule no mutant probes.
- 2026-12-11  2026-12-11 loop e: useDashboardStatus read on its 2026-12-10 measurement (119 tests, 66 droppable). Deleted 3 AI-regenerate tests the other suite holds in a stronger form: aiReady's 'dispatches then re-verifies' (orgAndAi asserts the exact calls) and 'clears the error' (the same test in orgAndAi), and orgAndAi's 'reports the handler own error' (aiReady's twin also asserts the re-verify). 119 -> 116. Proof: re-measured after, 292 mutants, 0 changed; 2 planted bugs (no error clear on success, no re-verify after a failure) each caught by the kept twin. Kept the other 63: badge colours and words per signal, timing, StrictMode, the router. ActionGrid read and kept whole: 51 mutants for 134 tests, because the measure cannot mutate JSX, so tests pinning distinct tiles, rows and labels all look redundant. Same caution for any component whose logic is mostly markup.
- 2026-12-11  2026-12-11 loop e: configure.ts read on its 2026-12-10 measurement (175 tests, 82 droppable, 10 killed nothing). Deleted 5 in configure.test.ts that checked the page shell rather than Configure: CSP header, CSP directives, the root div, a fresh nonce per panel, one nonce per page. getWebviewHTMLWithBundles.test.ts and baseWebviewCommand.messaging.test.ts pin each exactly. 175 -> 170. Proof: 2 planted bugs in the shared code (a fixed nonce, a renamed root div) each caught by the shared suite; the panel-to-builder link is still tested on a real command in createProject.test.ts and bundledPanelCommand.test.ts. (The configure.ts re-measure, 408 mutants, 0 changed, could not see these tests: they ran bundledPanelCommand.ts and getWebviewHTMLWithBundles.ts, not configure.ts. A re-measure only proves deletions whose tests ran the measured file.) Kept the other killed-nothing tests (a save with no changes, keeping block libraries, disposing an already-closed panel): they pin absences no mutant probes. storefrontSetupPhases read on its 2026-12-10 measurement (119 tests, 81 droppable) and kept whole: table rows per pipeline step and per retry status, re-auth limits per phase, each a distinct input.
- 2026-12-11  test: delete five Configure tests that checked the shared page shell (`48358c99b`)
- 2026-12-11  test: delete three AI regenerate tests the other dashboard status suite holds stronger (`3be62b883`)
- 2026-12-11  test: delete five activation navigation tests the context suite repeats (`a8132533a`)
- 2026-12-11  test: delete ten tests the September redundancy lists flagged and a re-measure confirms (`ff71919a4`)
- 2026-12-10  docs(handoff): the evening loop's report, and its backlog notes (`0952ac7d6`)
- 2026-12-11  Merge branch 'loop/2026-12-10-backlog-e' into develop (`398c1980d`)
- 2026-12-11  docs(handoff): the night loop's report, and its backlog notes (`f61ddb6e3`)

## The sweep finished — 2026-09-04 02:20, all 143 modules, no failures

Ran behind the goal queues overnight (`scripts/overnight/runs.sh` moved it to the end,
since two Stryker runs starve each other). Every module whose gaps were closed was
measured with bail off.

| Across the 141 modules measured | Tests | Share |
|---|---|---|
| Tests in those suites | 3525 | 100% |
| Make a catch nobody else makes | 1163 | 33% |
| Smallest set keeping every catch | 1453 | 41% |
| **Droppable together, losing no catch** | **1952** | **55%** |
| Catch nothing at all | 120 | 3% |

The two-module ratio held across the whole corpus: **about half of every suite is a
candidate**, and only a third of tests make a catch nobody else makes. The caveats
above are unchanged and now apply to 1,952 tests rather than 43 — this is a READ,
and the reading is the work.

Densest first, by how many tests could go:

| Module | Tests | Droppable | Catch nothing |
|---|---|---|---|
| `stateManager.ts` | 161 | 121 | 5 |
| the Adobe entity fetcher (split by job in August, its suite with it; re-measure its pieces) | 153 | 119 | 12 |
| `fieldValidation.ts` | 90 | 84 | 0 |
| `authenticationHandlers.ts` | 99 | 57 | 3 |
| `adobeEntityService.ts` | 51 | 49 | 0 |
| `authCacheManager.ts` | 62 | 38 | 6 |
| `projectConfigWriter.ts` | 68 | 37 | 0 |
| `tokenManager.ts` | 60 | 37 | 0 |
