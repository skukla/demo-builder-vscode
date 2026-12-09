---
id: PL-70
kind: chore
area: platform
needs: []
value: med
status: gated
waiting-on: the overnight mutation re-measure, started by the owner; close it if it still reads 0
---

# Mutation gaps after the stale row remeasure

Filed 2026-10-10, the morning after the overnight re-measure of the 405 stale mutation
baseline rows (`045518d2f`, logged on PL-69).

That re-measure found **754 open gaps across 121 modules**, where the baseline had read 34
across 3. An open gap is a decision in the code that no test would catch if it were wrong.
They are not new debt: the old rows had been recorded before their modules changed and sat
above the truth.

The owner asked "Why don't we do the gaps now?" and approved working them on
`integration/2026-10-10`, one commit per module, as the PL-69 sittings did.

## How it is worked

The repo's own procedure: `node scripts/mutationQueue.mjs` gives the order (updates, auth,
project state, reset, lifecycle, prerequisites and project creation first, most gaps first
inside a group). Per module: measure it ALONE, read the worklist, then for each surviving
or uncovered mutant write a test that pins the decision, record an equivalent in
`scripts/mutation-equivalents.ledger.json` with its reason, or delete the branch if it is
dead. `scripts/overnight/BURNDOWN.md` and the `mutation-test-pilot` skill carry the rules.

A module is done when no decision is unpinned, not when its score is high.

## Three things the re-measure could not measure

- `appBuilderComponentRunner.ts`: declarations only since the EDS-8 split, so there is
  nothing to mutate. Its row was a leftover; the code lives in ten split files.
- `storefrontSetupPhase1.ts`: its suite failed under the mutation runner only.
- `fieldValidation.ts`: the run was interrupted.

## Shipped so far
- 2026-10-10  chore(mutation): a measurement has a size limit and a time limit, and a run can be asked how far along it is (`996812ff8`)
- 2026-10-10  chore(mutation): restart each Stryker test runner after 50 mutant runs (`92aad953a`)
- 2026-10-10  test(eds): the phase 1 App gate suite stops sleeping, so the module can be measured (`258a76597`)
- 2026-10-10  chore(mutation): the focus tool adds the importing suites where a run left mutants uncovered (`37e654500`)
- 2026-10-10  docs(backlog): AI-71 and PL-71, two things the MUT-02 batch found and did not fix (`534eaab78`)
- 2026-10-10  test(app-builder): what a successful app deploy is recorded as is tested directly (`f036f9eb7`)
- 2026-10-10  refactor(sidebar): the back message is removed and the handshake is tested (`970ee725a`)
- 2026-10-10  test(ai): an agent's project delete is tested by what it asks the cloud step to do (`c528ca986`)
- 2026-10-10  test(eds): where a broken link sits, and who a stale patch blames, are tested (`2efc0c0a2`)
- 2026-10-10  test(core): a pasted site address and the git name and ref gates are tested at their edges (`e4cd4c709`)
- 2026-10-10  test(mesh): the answering suite loads its shared setup before anything else (`24e035b51`)
- 2026-10-10  test(mesh): the two mesh endpoint suites share one setup file (`0c884ff80`)
- 2026-10-10  test(dashboard): a destination change run from a screen is tested by what it pushes (`3f7a1a894`)
- 2026-10-10  test(mesh): asking a mesh address whether it answers is tested for the first time (`7535a1ca7`)
- 2026-10-10  test(app-builder): the subscribe's optional observers and the entries list are tested exactly (`33568c8cf`)
- 2026-10-10  test(ai): what a project file's seed adds to an agent creation is tested from the arguments (`8ac6c5a2b`)
- 2026-10-10  test(dashboard): the integrations grid's own decisions are each held by a test (`9f72573ef`)
- 2026-10-10  chore(overnight): run the redundancy sweep only when the burn-down is done (`657a9d572`)
- 2026-10-10  chore(overnight): run 1 queue — 40 modules, regenerated from the baseline (`2e71efb03`)
- 2026-10-10  test(mesh): the two deploy handler suites share one setup, and build projects with the builder (`ac913e66c`)
- 2026-10-10  test(app-builder): a hand-edited app.config declares nothing instead of throwing (`bccf37af6`)
- 2026-10-10  test(mesh): deploying the mesh from a screen's button is tested for the first time (`bf78a9bd7`)
- 2026-10-10  test(ai): each of the twelve named agent notifications is tested from the argument that names it (`102f09b9a`)
- 2026-10-10  test(app-builder): a workspace download with half a credential answers "none", not a crash (`3d372f85d`)
- 2026-10-10  test(dashboard): the mutation pilot selects the card model's new suite (`9bc50d002`)
- 2026-10-10  test(dashboard): a card that is not deployed offers nothing that needs a running app (`6ab4bf145`)
- 2026-10-10  test(extension): what activation shows the SC after moving components onto Demo Builder's Node (`0b0f6123f`)
- 2026-10-10  test(ai): deleting an Adobe workspace through the agent is tested for the first time (`bd39d43a9`)
- 2026-10-10  refactor(state): forgetting a list's view choice is a plain assignment (`6d77f0178`)
- 2026-10-10  test(project-creation): a progress line that arrives before any stage is dropped, not shown (`68a9554f3`)
- 2026-10-10  refactor(project-creation): entering an area no longer guards against a step list that cannot be empty (`1a77b93b6`)
- 2026-10-10  test(ai-bundle): a server not started with node keeps its own launch line (`f28b748ca`)
- 2026-10-10  test(project-creation): the content setup hands back the copy's broken links (`bf240306a`)
- 2026-10-10  test(ai-bundle): record why the node-only launch guard cannot be tested today (`c5045b110`)
- 2026-10-10  test(ai-bundle): a global MCP repair writes the node binary it was handed (`7de503be1`)
- 2026-10-10  test(ai-bundle): the MCP tools install hands the Node helper a debug sink it can call (`06a40c2d0`)
- 2026-10-10  test(project-creation): a creation that rejects with no value still reports a failure (`04c1ded03`)
- 2026-10-10  test(state): the demo field's manifest guard is recorded beside its four identical neighbours (`b0098dcad`)
- 2026-10-10  test(auth): a sign-in the browser gave up on counts only when a valid token is really there (`11dc62890`)
- 2026-10-10  refactor(updates): an update writes to the component it already holds, not a second lookup (`5d7a4ac4c`)
- 2026-10-10  test(project-creation): a headless demo reads as Headless in the summary, with no empty-site note (`e2eeb6132`)
- 2026-10-10  test(project-creation): an enable failure with no reason still names what could not be done (`dad43f3e8`)
- 2026-10-10  test(project-creation): the home git-sync suite counts for the module it runs, and hook entries are pinned as commands (`c76835d2e`)
- 2026-10-10  test(project-creation): a pair name left blank falls back to the catalog name (`172898024`)
- 2026-10-10  test(auth): only a Console 504 that says it timed out is called Adobe's side (`11a6674e7`)
- 2026-10-10  docs(backlog): PL-72, and two more ways the widen fails on PL-71 (`4096c34d5`)
- 2026-10-10  test(ai): the descriptor rows' failure flag is tested under the module's name (`1c7369e21`)
- 2026-10-10  test(ai): a dismissed hand-back opens nothing, and phase lines keep their counter (`7fd1f81f2`)
- 2026-10-10  test(ai): an unknown component declares no env-var keys (`1a42ef7ca`)
- 2026-10-10  test(ai): the action tools' input guards are tested by parsing them (`50de05412`)
- 2026-10-10  test(dashboard): what the install handlers hand the installer is tested (`b39de17fe`)
- 2026-10-10  docs(backlog): PL-70 records the commits that named it (`4729cf0bd`)
- 2026-10-10  test(ai): the two toolDescriptors suites share one fake server (`8d465581f`)
- 2026-10-10  docs(backlog): PL-70 records the commits that named it (`b8160dbe3`)
- 2026-10-10  test(ai): the content-access tools refuse before touching DA.live, and a repair that worked is not a hand-back (`758507043`)
- 2026-10-10  test(eds): the storefront setup step shows a failed run, and survives the wizard changing under it (`df580f2b6`)
- 2026-10-10  test(eds): the block library's suites are filed under its name, and an empty template asks DA.live for nothing (`2235aa4ad`)
- 2026-10-10  test(eds): what storefront setup hands its phases, and tells the UI on a refused sign-in, is tested (`88c05fabd`)
- 2026-10-10  test(app-builder): which workspace and which Commerce profile a subscribe targets is tested (`779aafb47`)
- 2026-10-10  Merge branch 'chore/loop-pause-skips-redundancy-sweep' into integration/2026-10-11 (`34f669067`)
- 2026-10-10  test(projects-dashboard): the wizard seed's refusal path is driven (`884b7b678`)
- 2026-10-10  test(mesh): deployMeshHeadless's status telegraph and progress forwarding are driven (`503abca4e`)
- 2026-10-10  test(eds): the staleness detector's object-only guard and unnamed backend are driven (`575f0a085`)
- 2026-10-10  test(eds): helixService's published-paths read and key token getter are driven (`913f7b5a1`)
- 2026-10-10  test(eds): a finished storefront setup hands back the broken links it found (`331c94e34`)
- 2026-10-10  test(eds): a definite "not installed" is never verified by a code publish (`ce9bb0a2a`)
- 2026-10-10  test(dashboard): record the snapshot effect's dependency list as an equivalent (`76a3d5add`)
- 2026-10-10  test(dashboard): record the signed-out flag's starting value as an equivalent (`3ebd1e830`)
- 2026-10-10  test(dashboard): the flyout's setup link opens the guide for the integration on screen (`4ec3ac5a2`)
- 2026-10-10  test(dashboard): a tile's status goes inline only on a card that has a word for it (`d708cc6cf`)
- 2026-10-10  test(dashboard): a prompt search of only spaces keeps the New prompt card (`fa76937cb`)
- 2026-10-10  test(ai): record the read-only classifier's no-definition hop as an equivalent (`a8b03134d`)
- 2026-10-10  test(ai): record run_commerce_query's third args guard as an equivalent (`9e783b86b`)
- 2026-10-10  test(core-ui): nothing selected hands SearchableList an empty selection (`6ee3345f4`)
- 2026-10-10  refactor(ai): drop a default on githubVsCodeSessionStatus that no caller used (`4bd90e880`)
- 2026-10-10  test(ai): apply_updates forwards the pair update under the call's own context (`019ed2443`)
- 2026-10-10  test(validation): record the identifier normaliser's regex mutant as an equivalent (`5f4130041`)
- 2026-10-10  test(shell): record the rate limiter's second erased-default mutant as an equivalent (`67a3c9cd4`)
- 2026-10-10  test(shell): resetting the session forgets the remembered fnm lookup (`a56a0eef6`)
- 2026-10-10  test(commands): the GitHub sign-in offer drops the name when the valid token carries no user (`836d7ecbb`)
- 2026-10-10  test(eds): record the two remaining empty-dependency mutants on useGitHubAuth as equivalents (`0154fa90d`)
- 2026-10-10  test(eds): a setting change re-applies cleanly when no dashboard callback is registered (`d1a38204a`)
- 2026-10-10  test(eds): the GitHub App gate defers only an undetermined inner 400, and the install dialog gets its payload (`737b1826e`)
- 2026-10-10  test(core-ui): a custom count line replaces the built one, and gives way while filtering (`cd25994bd`)
- 2026-10-10  test(dashboard): the demo-source notice shows only for a warning that carries a sentence (`00aa9d663`)
- 2026-10-10  test(dashboard): Manage APIs shows the subscribe's own progress while applying, and starts each apply as a new run (`c0c9ed2e4`)
- 2026-10-10  test(dashboard): the dashboard names the demo card from the same repository and opens that project's authoring URL (`6d22f28fa`)
- 2026-10-10  test(app-builder): a lifecycle attempt body that is null, or has no status, answers undefined (`7efb8e0cb`)
- 2026-10-10  test(app-builder): the subscriber adapter forwards the subscribed-services read and the credential-id read (`d1e8dc322`)
- 2026-10-10  refactor(ai): remove five optional chains on tool args that no call could reach (`61e8cc377`)
- 2026-10-10  refactor(shell): remove two clauses that were never true and the default that only fed them (`032872862`)
- 2026-10-10  refactor(communication): remove the enableLogging option nothing ever turned off (`780184539`)
- 2026-10-10  test(commands): refresh block library hands pipeline messages to the notification and answers when no project is loaded (`568baab6d`)
- 2026-10-10  test(diagnostics): an open project with no EDS storefront reads no storefront report (`ca08057a4`)
- 2026-10-10  test(mesh): a republish that answers a failure is reported with its reason, and one that lands adds no key (`861c1a537`)
- 2026-10-10  test(dashboard): the integrations tile reports a stopped removal when nothing else on it is rankable (`bea101e91`)
- 2026-10-10  chore(overnight): the loop starts its own resource guard (`98f6c1d1d`)
- 2026-10-11  chore(mutation): judge each test once across every redundancy report (`9f18387e4`)
- 2026-11-16  2026-11-16 beta.153 sweep: 377 of 687 mutation rows stale (350 module changes, 27 suite only). highValueSurvivors 1274 and noCoverage 389 rose because modulesPinned went 12 to 687, not a regression. Overnight re-measure owed: npm run test:mutation:sweep -- --stale --minutes 480
- 2026-11-21  Reconciled 2026-11-21: the baseline reads 0 open gaps, but 377 of 687 rows were stale at the 11-16 sweep, so the zero is unproven. Left: the overnight re-measure (npm run test:mutation:sweep -- --stale --minutes 480), started by the owner; close if it still reads 0.
