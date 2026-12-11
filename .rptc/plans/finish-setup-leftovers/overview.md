# PL-101 follow-up: four leftovers become Finish Setup steps (plan, design only)

Written 2026-12-11 against `develop` at `ee45e2bd4`. Read-only research; nothing in the repo was
changed, no tests were run. Every `file:line` below was read for this plan unless marked
"not checked".

## The answer in short

The four leftovers are two facts, each with one fix. So they become **two** steps, not four:

| Leftover (owner's list) | Step | Fix the SC already has |
|---|---|---|
| 1. Create: overlay not registered, product pages cannot load | **Repair the Site Configuration** (new, id `site-config`) | "Demo Builder: Repair Site Configuration" (command + the `repair_site_configuration` tool) |
| 2. Reset: site configuration not written | same step | same |
| 3. Republish: config.json not regenerated, run says success | **the existing Republish the Code step** (id `republish-code`), widened to cover the settings | Republish tile / `republish` tool |
| 4. Mesh deploy, integration add/redeploy: storefront not republished | same widened step | same |

Why merging is honest:

- **1 and 2 are the same write.** The BYOM overlay rides inside the site-configuration write
  (`edsResetConfigStep.ts:166-173` says so in its comment; create builds the overlay into the
  same `siteParams`, `configServiceRegistration.ts:88-93`). Both runs fail the same call,
  `registerSiteConfig`, and the one in-app retry for that call is the repair command, which runs
  the same registrar (`repairSiteConfigHeadless.ts:118-125`). The reset already tells the SC to
  run it (`edsResetFinalize.ts:63-65`, `edsResetConfigStep.ts:191-197`).
- **3 and 4 are the same file.** Every door in 3 and 4 ends in `republishStorefrontConfig`
  (`storefrontRepublishService.ts:231`), and the Republish tile's full republish redoes exactly
  that write as its step 2 (`storefrontContentRepublishService.ts:319-330`). The existing step's
  fix is the same Republish (`finishSetup.ts:41-42`) and it already dots the same tile
  (`ActionGrid.tsx:279`). A second row saying "press Republish" would be the same instruction
  twice, and the guide's Apply already runs one Republish whatever step asked
  (`useFinishSetup.ts:61-72`).

Neither step blocks anything. No new tile, no new dot, no new screen: the revert of
2026-11-19 (`7593412da`, which removed `finishSetupDots.ts`, `skippedSteps.ts` and BuildZone
changes) is the line not to cross again.

---

## What exists, and how the new steps fit it

- **The list** is built by `finishSetupOf` (`src/features/dashboard/services/finishSetup.ts:68-78`):
  the code step from `project.finishSetup['republish-code']` (`:34-51`, built only when the record
  names files, `:36`) and the pack's root step (`:54-59`). `finishSetupStatus` (`:92-100`) gives
  `remaining` (open, not optional, via `isLeftToDo`, `setupLeftToDo.ts:19-21`), `republishDue`
  and `adminDue`.
- **The record** is `Project.finishSetup?: Record<string, FinishSetupRecord>` (`src/types/base.ts:135`),
  `FinishSetupRecord extends SetupStepRecord` with `files?` (`base.ts:292-311`). It is written to
  and read from the manifest (`projectConfigWriter.ts:25-26`, `projectFileLoader.ts:100,226`) and
  is in the generated schema (`manifest.schema.json:206-212`, definition at `:1784`).
- **The replace rule**: `replaceFinishSetup` (`codeStepRecord.ts:28-40`) overwrites the whole
  record on every storefront-building run. Two callers: creation (`executorEdsPhase.ts:91-95`,
  only when setup reported `storefrontBuildComplete`, so an edit does not wipe it) and reset
  (`edsResetService.ts:241`).
- **Republish clears its own step** by re-checking after a successful full republish
  (`storefrontContentRepublishService.ts:243-254`, called at `:382`), using the read-only check
  `checkCodeStep` (`finishSetupChecks.ts:57-74`).
- **The handlers** (`finishSetupHandlers.ts`): get (`:101-104`), set state (`:109-128`), check
  (`:183-208`, which dispatches with a two-way ternary on the step id at `:193-200`), prepare
  (`:216-217`). Mapped in `setupHandlerMap.ts:38-41`.
- **Agent tools**: `get_finish_setup` (`readDescriptors.ts:463-474`), `set_finish_setup_step`
  (`actionDescriptors.ts:446-460`), `check_finish_setup` (`actionDescriptors.ts:462-482`,
  `needsAuth: ['adobe','github']`).
- **Where the count shows**: creation's end screen counts steps through `projectFinishSetup`
  (`projectFinalizationService.ts:131`); the dashboard's line and dots come from
  `dashboardStatusService.ts:66-87` via `statusHandlers.ts:133` and `meshStatusHelpers.ts:113`.
  So a new step in `finishSetupOf` reaches the end screen, the line, the guide and the agent
  with no extra wiring.
- **The guide** is the integrations' `SetupGuide` (`FinishSetupGuide.tsx:36-55`). Its Apply
  button shows on any `applicable` open step (`setupGuideFooter.ts:53-59`) and calls
  `run.start(mode, [stepId])` (`SetupGuide.tsx:156,166`); `useFinishSetup` ignores the step ids
  and always runs Republish (`useFinishSetup.ts:61-72`). That has to change once a second step
  is applicable (slice 7).

---

## Step A: Repair the Site Configuration (leftovers 1 and 2)

| | |
|---|---|
| id | `site-config` (new constant beside `REPUBLISH_CODE_STEP`, `codeStepRecord.ts:16`) |
| title | **Repair the Site Configuration** |
| why | "The storefront's site configuration was not written, so product pages do not load and DA.live preview may not work." Refused variant (the write got a 403): "...was refused: your Adobe account holds no admin role on this site's configuration. Get the role in Site Access first." |
| where / path | `Command Palette > Demo Builder: Repair Site Configuration`; refused variant: `Project Dashboard > Site Access`, then the command. Both are doors the SC already has (`commandManager.ts:255-261`; Site Access tile `StorefrontZone.tsx:106-113`) |
| then | "Check this step once the repair finishes." |
| checkable / applicable | both true. Apply runs the repair command (slice 7) |
| record | `{ refused?: true }` plus the usual `state/note/lastCheck/checkedAt` |

**What clears it**

1. *Automatically*, when a repair succeeds and reads back: `repairSiteConfigForProject`
   (`repairSiteConfigForProject.ts:62-116`) is the one entry both doors call (the command,
   `repairSiteConfiguration.ts:97`; the tool, `siteTools.ts:315`; the Site Access screen goes
   through the command, `siteAccessHandlers.ts:233-236`). After `repaired.status === 'repaired'`
   it marks the step from `repaired.verified` (the read-back, `repairSiteConfigHeadless.ts:175-181`)
   with the same pass/fail/unknown rule the code check uses (`finishSetupChecks.ts:64-72`,
   `stateAfterCheck`), and saves through the `persist` it is already handed (`:66`). This is the
   same pattern as Republish re-checking its own step, placed at the one entry point, so neither
   door re-decides it.
2. *By Check*: read the site config and look for the overlay with the same predicate the repair
   uses: readable, and an overlay present when one is expected
   (`repairSiteConfigHeadless.ts:181`). Extract that predicate into one function in
   `repairSiteConfigHeadless.ts` and call it from both places (no second copy). The read is
   `ConfigurationService.readSiteOverlayUrl` (`configurationService.ts:243-271`); the expected
   overlay comes from `resolveStorefrontConfig` + `resolveByomOverlayConfig`, exactly as repair
   resolves it (`repairSiteConfigForProject.ts:125,136`). `readable: false` means "could not
   tell" (state left as it is), which also covers a missing DA.live session. Note: a site with no
   config at all also reads `readable: false` (`:255-259`), so Check can only clear this step,
   never fail it; the run that wrote it already opened it.
3. *By replacement*: the next creation or reset rewrites the record. Right, because both of
   those runs re-register the site themselves.

**Which run writes it**

- **Create** (leftover 1). The write fails inside the wizard's storefront setup, before the
  project exists, so it rides the same carrier `codeNotServed` uses today:
  - set on `repoInfo` in `registerConfigurationService` where the write did not land:
    `configServiceRegistration.ts:131-138` (not registered, any reason, overlay or not),
    `:153-166` (overlay attempted, not registered: the leftover the owner named) and `:176-188`
    (non-auth error). `refused` when `registration.statusCode === 403`. Not at `:152` (no overlay
    configured: BYOM off or URL missing) and not the smart-404 caveat
    (`storefrontSetupPhase2.ts:185`): those stay messages, as the owner decided.
  - carried: `RepoInfo` and `StorefrontSetupResult` (`storefrontSetupTypes.ts:27-50`, `:100-136`)
    → `recordedByCreation` (`storefrontSetupHandlers.ts:133-147`) →
    `StorefrontSetupCompletePayload` (`webviewPayloads.ts:~980-995`) → the wizard's EDS state
    (`webview.ts:~590-603`, filled at `useStorefrontSetup.ts:~120-135`) → the creation config
    (`webviewRequests.ts:~636-650`, built at `wizardHelpers.ts:~515-530`) → `editChanges.ts:~134`
    (`'screen'`, like `codeNotServed`).
  - **the agent's door** `create_project` builds its own creation config from the completion
    payload (`createProjectEds.ts:355-392`) and must forward the new field too.
    **Found while tracing: it does not forward `codeNotServed` today** (the list at `:380-391`
    has `brokenLinks`, `installedBlockLibraries`, `storefrontBuildComplete`,
    `blocksNeedingExamples` and `bundleImport`, but not `codeNotServed`), so an agent-created
    project never gets Republish the Code. Verified by reading; fix it in the same slice, it is
    one line on the code this slice already touches.
  - written by `recordWhatSetupFound` (`executorEdsPhase.ts:82-96`) through the widened
    `replaceFinishSetup`.
- **Reset** (leftover 2). `executeEdsReset` is the one reset entry (`edsResetService.ts:101`;
  callers include `edsResetRun.ts:25`). It already holds `configWritten`
  (`edsResetService.ts:134,193`). Pass it into the widened `replaceFinishSetup` at `:241`.
  `publishConfigAndRegisterSite` returns `{ configWritten, lostGrants }`
  (`edsResetConfigStep.ts:~222`); add `refused` from `configResult.statusCode === 403`
  (`:150-155`). This covers every reason the reset's write failed: overlay refused (`:172-173`),
  expired DA.live session (`:191-199`), other errors (`:200-213`).

---

## Step B: Republish the Code, widened (leftovers 3 and 4)

| | |
|---|---|
| id | `republish-code` (kept: existing projects have records under it; no migration) |
| title | "Republish the Code" when only code files are named; **"Republish the Storefront"** when the settings are part of it (owner decision 2) |
| why (settings part) | "The live site still serves the storefront's previous settings (config.json), so it does not use the latest Commerce connection and options." Joined with the existing code sentence (`finishSetup.ts:26-31`) when both apply |
| where / path | unchanged: `Project Dashboard > Republish` (`finishSetup.ts:41-42`) |
| then, checkable, applicable | unchanged |
| record | `files?` as today, plus `settings?: true` |
| dot | unchanged: `republishDue` already dots Republish (`finishSetup.ts:97`, `ActionGrid.tsx:209-212,279`). The hover `CODE_STEP_TOOLTIP` (`ActionGrid.tsx:199-201`) needs a settings variant, or one sentence covering both |

`codeStep` (`finishSetup.ts:34-51`) builds the step when the record has files **or** `settings`.

**Which run writes it, and which clears it: one place.** Every door in leftovers 3 and 4 calls
`republishStorefrontConfig` (`storefrontRepublishService.ts:231`):

| Door | Call site |
|---|---|
| Republish tile and `republish` tool (leftover 3) | `storefrontContentRepublishService.ts:319` (doors: `edsContentHandlers.ts:220`, `storefrontTools.ts:124`) |
| Deploy Mesh command | `deployMesh.ts:59-74` |
| Dashboard mesh deploy, its modal, and the `deploy_mesh` tool (`actionDescriptors.ts:1091-1101` maps to `deploy-api-mesh`) | `deployHandler.ts:59-66`, used at `:90` and `:120`; the republish runs in `deployMeshWithFeedback.ts:197-209` |
| Integration add / redeploy, UI and agent (one runner) | `appBuilderAddRun.ts:224`, `appBuilderRedeployRun.ts:115` → `republishIfProvided` (`appBuilderDeploySteps.ts:196-216`) → `appBuilderComponentRunnerDeps.ts:323` → `refreshStorefront` → `meshAddressRepublish.ts:51` |
| Integration remove, relocation (same runner dep) | `appBuilderRemoveRun.ts:299`, `appBuilderComponentRelocation.ts:251` |
| Configure save, authoring flip, repair's own republish | `configureStorefrontRepublish.ts:155`, `authoringExperienceFlip.ts:209`, `repairSiteConfiguration.ts:119` |

So the record is written and cleared inside `republishStorefrontConfig`, not at each door
(the one-path rule; owner decision 4 covers the last three rows, which are outside the owner's
four but are the same leftover):

- **writes** `settings: true` on every failure after the project is known to be a storefront:
  generate failed (`:263-270`), write failed (`:284-296`), push failed (`:316-329`), thrown
  (`:366-373`), and the CDN refused (`:343-349`, which already marks the storefront `stale`).
  Not on `extractRepublishParams` failure (`:239-245`): not a storefront, nothing to republish.
  The failure branches return without saving today (only `:355` saves), so each must `persist`.
  A save that throws must not turn the republish's own answer into a different error: catch and
  log, as `recheckCodeStep` does (`storefrontContentRepublishService.ts:251-253`).
- **clears** the `settings` part on the CDN-accepted path (`:350-353`), before the existing
  `persist` at `:355`. Clears only `settings`: the code files are the content republish's to
  re-check (`:382`). If the record then holds nothing to do, remove the step (as
  `saveRecord`, `finishSetupHandlers.ts:75-79`, does).
- **the full republish** (leftover 3) keeps running after a failed settings step, as today
  (`storefrontContentRepublishService.ts:328-330`), and its closing `recheckCodeStep` (`:382`)
  now also checks the settings part, so the step ends as the site actually is. Add a sentence to
  `RepublishContentResult` (`:98-111`) so the run's end stops claiming a clean success. How the
  dashboard handler shows the result's other sentences was **not checked**; read
  `edsContentHandlers.ts:220` onward and reuse that before building.

**Check (settings part)**, read-only: generate config.json now (`generateProjectConfigJson`,
`configGenerator.ts:394-399`; generates in memory, writes nothing there) and compare its parsed
`public.default` with the one the live site serves, read as `fetchServedStorefrontConfig` reads
it (`servedStorefrontConfig.ts:91-116`). Unreadable → "could not tell". The comparison should be
the whole parsed `public.default`, not just endpoint and scope; whether AEM adds fields of its own
to a served config.json was **not checked**, so verify against one live site before choosing deep
equality. Combined with the files part: done only when both pass; open when either fails;
otherwise unchanged.

A generate failure (`:263-270`) is a project-settings problem that Republish repeats, so the
step stays open with the check's note saying why. Acceptable: it is still the true state.

---

## Living with the replace-the-whole-record rule

`replaceFinishSetup(project, codeNotServed, codeNotPublished)` (`codeStepRecord.ts:28-40`)
becomes `replaceFinishSetup(project, left)` with one object naming what the run left:
`{ codeNotServed?, codeNotPublished?, siteConfigNotWritten?: { refused?: boolean } }`. It still
replaces the whole record. That is right for both new steps:

- `site-config`: both creation and reset re-register the site, so a clean run clearing it is
  true, and a failed one writes it fresh.
- `republish-code.settings`: creation publishes config.json and throws when it cannot
  (`executorEdsPhase.ts:286-308`); reset writes config.json in its own commit
  (`edsResetFileOverrides.ts:53`) and publishes it (`edsResetConfigStep.ts:106-118`). So a
  replace dropping the settings flag is true after both.
  - **Found:** reset's config.json publish can fail and only log it
    (`edsResetConfigStep.ts:115-118`, "Settings publish failed"). After this change the replace
    would drop a settings flag in exactly that case. Recommended: the reset passes
    `settingsNotPublished` into the same `left` object (one more field, same slice). It is the
    same leftover with the same fix; it falls under owner decision 4.
- Order matters once: a reset that redeploys the mesh runs it after the replace (`:241` before
  `finalizeReset` at `:244`), so if that path republishes config.json and fails, its write lands
  after the replace, as it should. Whether `redeployApiMesh` (`edsResetFinalize.ts:102`)
  republishes config.json at all was **not checked**.
- The SC's own Skip or Mark as Done on a step is lost on the next replace. That is today's rule
  (`base.ts:128-134`), unchanged.

---

## Every file to change

Production (`src/`):

| File | Change |
|---|---|
| `types/base.ts:307-311` | `FinishSetupRecord` gains `settings?: true` and `refused?: true`, each with a doc line; update the `finishSetup` doc (`:128-134`) |
| `core/state/config/manifest.schema.json` | regenerate (`npm run generate:manifest-schema`; generator `scripts/generate-manifest-schema.js`) |
| `features/eds/services/storefront/codeStepRecord.ts` | `SITE_CONFIG_STEP`; `replaceFinishSetup(project, left)`; small `leaveSettingsStep` / `clearSettingsStep` helpers used by the republish service |
| `features/dashboard/services/finishSetup.ts` | `siteConfigStep`; `codeStep` built from files or settings, title by content; order: site config, code, root |
| `features/dashboard/services/finishSetupChecks.ts` | settings check; site-config check; `checkCodeStep` checks both parts |
| `features/eds/services/configService/repairSiteConfigHeadless.ts` | extract the `verified` predicate (`:181`) into an exported function |
| `features/dashboard/handlers/finishSetupHandlers.ts` | dispatch checks by id through a small table instead of the ternary (`:193-200`); site-config check builds `ConfigurationService` with the DA.live token provider (handlers may fetch services, ADR-015) |
| `features/eds/handlers/configServiceRegistration.ts` | set `repoInfo.siteConfigNotWritten` at `:131-138`, `:153-166`, `:176-188` |
| `features/eds/handlers/storefrontSetup/storefrontSetupTypes.ts`, `.../storefrontSetupHandlers.ts:133-147`, `types/webviewPayloads.ts`, `types/webview.ts`, `types/webviewRequests.ts`, `features/eds/ui/hooks/useStorefrontSetup.ts`, `features/project-creation/ui/wizard/wizardHelpers.ts`, `.../editChanges.ts` | carry `siteConfigNotWritten`, exactly beside `codeNotServed` |
| `features/ai/server/createProjectEds.ts:380-391` | forward `codeNotServed` (existing gap) and `siteConfigNotWritten` |
| `features/project-creation/handlers/executorEdsPhase.ts:94` | pass both through `left` |
| `features/eds/services/reset/edsResetConfigStep.ts` | return `refused` (and `settingsNotPublished`, decision 4) |
| `features/eds/services/reset/edsResetService.ts:241` | pass `left` |
| `features/eds/services/configService/repairSiteConfigForProject.ts` | mark the step from the result and persist |
| `features/eds/services/storefront/storefrontRepublishService.ts` | write and clear the settings part (branches listed above) |
| `features/eds/services/storefront/storefrontContentRepublishService.ts` | result sentence; `recheckCodeStep` covers settings |
| `features/eds/handlers/byomOverlay.ts:127-129` | wording decision 5 only |
| `features/dashboard/ui/hooks/useFinishSetup.ts` | Apply dispatches by step id (slice 7) |
| `features/dashboard/handlers/setupHandlerMap.ts` | `repairSiteConfiguration` for the dashboard, reusing the Site Access handler's one-liner (`siteAccessHandlers.ts:233-236`) rather than a copy |
| `features/dashboard/ui/components/ActionGrid.tsx:199-201` | Republish hover covers settings |
| `features/ai/server/readDescriptors.ts:463-474`, `actionDescriptors.ts:446-482` | name `site-config` and the settings part in the descriptions |
| `docs/systems/mcp-server.md`, `docs/systems/mcp-tools.md` | both name `republish-code` today (grep); add `site-config` |

The "three places" rule for the record shape: the TypeScript type (`base.ts`), the schema
(generated, pinned by `tests/templates/manifest-schema-freshness.test.ts`), and the JSON on disk
(the manifest, written whole at `projectConfigWriter.ts:25-26`, read at
`projectFileLoader.ts:100,226`). There is no catalog JSON for this record. The exported project
file must still leave it out (`base.ts:133` "Never exported"; pinned in
`tests/features/projects-dashboard/services/settingsSerializer.test.ts`, which names it).

Tests (mirroring `src/` under `tests/`):

| Test | Add or change |
|---|---|
| `tests/features/dashboard/services/finishSetup.test.ts` | site-config step (both variants); code step from settings only, files only, both; titles; order |
| `tests/features/dashboard/services/finishSetupChecks.test.ts` | **new** (none exists today): files, settings, combined, could-not-tell; assert the arguments handed to the reads (a mock cannot see a malformed call) |
| `tests/features/dashboard/handlers/finishSetupHandlers.test.ts` | check dispatch for all three ids; check-all skips dismissed |
| `tests/features/dashboard/services/projectFinishSetup.test.ts`, `dashboardStatusService.test.ts`, `tests/features/dashboard/handlers/meshStatusHelpers.test.ts`, `dashboardHandlers-requestStatus.test.ts` | counts and `republishDue` with the new steps; audit hand-written `finishSetup` fixtures for the old shape |
| `tests/core/state/projectManifestRoundTrip.test.ts`, `tests/templates/manifest-schema-freshness.test.ts` | new fields round-trip; schema regenerated |
| `tests/features/eds/handlers/storefrontSetup/storefrontSetupPhases-configService.test.ts`, `storefrontSetupHandlers-outcomes.test.ts` | the field set on each failure branch, absent on success and on "no overlay configured" |
| `tests/features/project-creation/handlers/executorEdsPhase-metadata.test.ts`, `executorEditApply.test.ts`, `tests/features/project-creation/ui/wizard/wizardHelpers-libraries.test.ts` | carried and recorded; an edit does not wipe |
| `tests/features/ai/server/createProjectTool.test.ts` (or a new `-finishSetup` split) | the agent's creation forwards `codeNotServed` and `siteConfigNotWritten` |
| `tests/features/eds/services/reset/edsResetConfigStep.test.ts`, `edsResetService-orchestration.test.ts`, `edsResetService-configService.test.ts` | `refused` returned; the replace receives `left` (assert the argument) |
| `tests/features/eds/services/configService/repairSiteConfigForProject.test.ts`, `repairSiteConfigHeadless.test.ts`, `tests/commands/repairSiteConfiguration.test.ts` | verified → done and saved; unverified → open; failed → untouched; shared predicate |
| `tests/features/eds/services/storefront/storefrontRepublishService.test.ts` | each failure branch writes and saves; CDN-accepted clears settings only |
| `tests/features/eds/services/storefront/storefrontContentRepublishService.test.ts` | config fails → run still finishes, sentence present, step open after recheck |
| `tests/features/mesh/services/deployMeshWithFeedback.test.ts`, `tests/features/project-creation/services/meshAddressRepublish.test.ts` | unchanged behaviour; only add a test if a mock answers the old shape |
| `tests/features/dashboard/ui/components/FinishSetupGuide.test.tsx`, `tests/features/dashboard/ui/ProjectDashboardScreen-finishSetup.test.tsx` | Apply on site-config asks `repairSiteConfiguration`; on code runs Republish; Apply All runs both in order |
| ActionGrid suites (`tests/features/dashboard/ui/components/ActionGrid*.test.tsx`) | Republish hover for the settings case |

---

## Surfaces walked (CLAUDE.md "Hit every surface")

1. **Webview bundles**: only the dashboard renders the guide (`DashboardDialogs.tsx:130`). The
   wizard's end screen shows a count only (`projectCreationStepContent.tsx:59`), already fed by
   `projectFinishSetup`. No stylesheet change.
2. **Creation and regeneration agree**: creation and reset write through one function
   (`replaceFinishSetup`); the repair and republish paths each clear at their one entry. "Regenerate
   AI Files" does not apply (this is not the AI bundle).
3. **AI-bundle seams**: not applicable.
4. **Human and agent surface**: both fixes already have tools (`repair_site_configuration`,
   `siteTools.ts:271-342`; `republish`). Both writers and clearers sit below the doors, so an
   agent's run writes and clears the same steps. The agent reads them through `get_finish_setup`
   and checks through `check_finish_setup`. The site-config check needs DA.live; recommended:
   leave `needsAuth` as it is (`actionDescriptors.ts:465`) and let that one check answer "could not
   tell" without a session, so a root-category check never demands a DA.live sign-in. Whether
   the DA.live token read can prompt was **not checked** (`daLiveTokenProviders.ts:61-67` only
   forwards `getAccessToken`); confirm it does not before the guide's check-on-open calls it.
5. **Three places**: covered above.
6. **Mocks**: the `finishSetup` fixtures in the suites listed, and the reset harness
   (`edsResetService.orchestrationHarness.ts`, `edsResetService.sharedMocks.ts`), must answer the
   new `replaceFinishSetup` and `publishConfigAndRegisterSite` shapes.
7. **Docs**: `mcp-server.md`, `mcp-tools.md`, the two descriptor texts, and CHANGELOG.

Out of scope, noticed: the guide shows **Open Commerce Admin** on every step
(`setupGuideFooter.ts:82-88`), including Republish and now Repair, where it does nothing useful.
Existing behaviour; mention to the owner, do not change here.

---

## Owner decisions (each with a recommendation)

**Decided 2026-12-11.** The owner chose: 1 two steps; 2 "Republish the Storefront" when the
settings are part of it, "Republish the Code" otherwise; 5 the overlay message names Repair Site
Configuration. Decisions 3 (no blocking, no new dot) and 4 (write at the one shared republish
function) extend the existing pattern and were taken as recommended.

1. **Two steps instead of four** (1+2 as Repair the Site Configuration; 3+4 inside the existing
   Republish step). *Recommended: yes*, for the reasons at the top: same write, same fix, same
   check.
2. **The Republish step's title when settings are involved.** *Recommended:* keep the approved
   "Republish the Code" when only code is left; "Republish the Storefront" when the settings are
   part of it.
3. **Does either step block anything, or get a new dot?** *Recommended: no to both.* The
   "N steps remaining" line, the guide and the agent carry it; Republish keeps its existing dot.
   No dot for Repair (there is no tile for it, and the 2026-11-19 revert was about exactly this
   kind of addition).
4. **Where the settings step is written.** At the one function every republish goes through,
   which also covers Configure save, the authoring-experience flip, integration remove and
   relocation, and the reset's own config.json publish: the same leftover beyond the four
   named. *Recommended: yes.* Writing it only at the four named doors would leave the same fact
   unrecorded at the others, and the rule here is one path per action.
5. **The generic overlay-failure message** still says "Reset the storefront to register it"
   (`byomOverlay.ts:127-129`). With the step pointing at Repair, the two would disagree.
   *Recommended:* change it to name "Demo Builder: Repair Site Configuration", which runs the same
   write without rewriting the repository and content (`repairSiteConfigHeadless.ts:1-27`).

---

## Slices, in build order

Each slice stands alone, passes the `gate` skill, and leaves the product working.

1. **Record and list.** `FinishSetupRecord` fields, schema regenerated, `SITE_CONFIG_STEP`,
   `finishSetupOf` builds both shapes, titles. No writer yet, so nothing changes for an SC.
   Tests: `finishSetup.test.ts`, round-trip, schema freshness.
2. **Checks.** Shared overlay predicate out of `repairSiteConfigHeadless.ts:181`; settings and
   site-config checks; handler dispatch table. Tests: new `finishSetupChecks.test.ts`,
   `finishSetupHandlers.test.ts`, `repairSiteConfigHeadless.test.ts`.
3. **Reset writes the site-config step.** `replaceFinishSetup(project, left)`; reset passes
   `configWritten`, `refused` (and `settingsNotPublished` if decision 4 is yes). Tests: the reset
   suites.
4. **Creation writes it, on both doors.** The carrier field end to end; `create_project`
   forwards it and the missing `codeNotServed`. Tests: setup, executor, wizard helper,
   create-project tool suites.
5. **Repair clears it.** `repairSiteConfigForProject` marks and saves. Tests: repair suites.
6. **Republish writes and clears the settings part.** `republishStorefrontConfig` branches;
   content republish's sentence and widened recheck; Republish hover. Tests: the two republish
   suites, ActionGrid.
7. **Apply runs the right fix.** `useFinishSetup` dispatches by step id; the dashboard gets
   `repairSiteConfiguration` by reusing the Site Access handler. Tests: guide and dashboard
   screen suites. Before building, follow the `webview-command-handler` skill for any request-type
   list the new dashboard message must join (**not checked** whether one exists beyond the
   handler map).
8. **Agent text and docs.** Descriptors, `mcp-server.md`, `mcp-tools.md`, CHANGELOG, and the
   wording change if decision 5 is yes.

## Not checked (say so before relying on them)

- Whether the DA.live token read used by the site-config check can open a sign-in prompt.
- Whether AEM adds fields to a served config.json (affects deep-equality in the settings check).
- Whether `redeployApiMesh` during reset republishes config.json.
- How the dashboard's Republish handler displays the result's extra sentences
  (`edsContentHandlers.ts:220` onward).
- Whether the reset's end screen shows a step count (only creation's was found:
  `projectFinalizationService.ts:131`). The dashboard line shows it either way.
