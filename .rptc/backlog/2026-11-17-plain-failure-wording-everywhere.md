---
id: PL-102
kind: fix
area: platform
needs: []
value: high
status: shipped
plan: plain-failure-wording
---

# Failure text a person reads, in plain words, everywhere outside the datapack windows

Filed 2026-11-17 from the beta.153 release walk (finding F221, U2.3 step 4). The owner read the
datapack engine's failure text and said it is very hard to read regardless of layout: rows named
like code ("products p2"), Commerce's raw message passed through, API routes, and "Debug Logs",
which sends an SC to a developer tool.

F221 fixed it for the datapack windows and the engine's failures, before the release: a branded
type, `PlainText` (`src/features/data-installer/plainFailure.ts`), that only `plainFailure()` and the
literal-only `plain()` make, typed onto every field a datapack screen draws a failure from, and
`tests/sop/datapack-words.test.ts` failing on API routes, "Debug Logs", raw status codes and kind
keys in the data installer's words. This item is the same job for the rest of the extension, which
F221 deliberately did not touch.

## Where raw text still reaches a person

Measured 2026-11-17 on `fix/release-walk-fixes`, after F221.

**1. The core progress window passes a caught error's message through.** A compiler inventory
(the progress payload's `error` and a result row's `note` branded for one `tsc` run, then
restored) found every feature's failure funnelling through these, untranslated:

- `src/core/vscode/withOperationProgress.ts:95`
- `src/core/vscode/operationProgress.ts:163`
- `src/core/vscode/operationProgress.ts:175`
- `src/core/ui/components/feedback/OperationProgressBody.tsx:185`

**2. The engine's failure on the creation screen.** Project creation shows the datapack install's
reason raw: "Datapack could not be installed", then the record's reason as Commerce gave it:

- `src/features/project-creation/handlers/executorDatapackPhase.ts:98`
- `src/features/project-creation/handlers/executorDatapackPhase.ts:150`
- `src/features/project-creation/handlers/executorEditDatapack.ts:118` (an Edit's removal note)

**3. Handlers that hand a caught `.message` to a webview or an agent.** The 63 sites outside
the data installer still listed in `tests/sop/user-facing-errors.ledger.json` (`rawMessageToUser`,
"predates the rule, not yet triaged"):

- `src/commands` (2): `src/commands/claudeCodeFootprint.ts:163`, `src/commands/diagnosticsChecks.ts:419`
- `src/core` (1): `src/core/communication/webviewCommunicationManager.ts:433`
- `src/features/ai` (10): `src/features/ai/server/agentProjectCleanup.ts:213`, `src/features/ai/server/agentProjectCleanup.ts` (line 256 then; off the ledger since slice 2), `src/features/ai/server/authTools.ts:194`, `src/features/ai/server/cloudResourceTools.ts:177`, `src/features/ai/server/cloudResourceTools.ts:268`, `src/features/ai/server/createProjectTool.ts` (lines 420 and 611 then; split by job 2026-12-10, AI-95), `src/features/ai/server/deleteProjectTool.ts:150`, `src/features/ai/server/edsResetTool.ts:210`, `src/features/ai/server/mcpToolProbe.ts:106`
- `src/features/app-builder` (1): `src/features/app-builder/services/appDeployment.ts:366`
- `src/features/components` (5): `src/features/components/handlers/componentHandlers.ts:141`, `src/features/components/handlers/componentHandlers.ts:185`, `src/features/components/handlers/componentHandlers.ts:234`, `src/features/components/handlers/componentHandlers.ts:86`, `src/features/components/services/componentManager.ts:105`
- `src/features/dashboard` (4): `src/features/dashboard/commands/configure.ts:392`, `src/features/dashboard/handlers/exportDemoBundleHandler.ts:112`, `src/features/dashboard/handlers/exportDemoBundleHandler.ts:138`, `src/features/dashboard/handlers/projectManagementHandlers.ts` (line 117 then)
- `src/features/eds` (29): `src/features/eds/handlers/daLive/edsDaLiveAuthHandlers.ts:263`, `src/features/eds/handlers/daLive/edsDaLiveAuthHandlers.ts:92`, `src/features/eds/handlers/daLive/edsDaLiveAuthHandlers.ts:94`, `src/features/eds/handlers/edsGitHubHandlers.ts:104`, `src/features/eds/handlers/edsGitHubHandlers.ts:106`, `src/features/eds/handlers/edsGitHubHandlers.ts:325`, `src/features/eds/handlers/edsGitHubHandlers.ts:327`, `src/features/eds/handlers/importStorefrontZipHandler.ts:119`, `src/features/eds/handlers/importStorefrontZipHandler.ts:215`, `src/features/eds/handlers/storefrontSetup/storefrontSetupHandlers.ts` (line 408 then; off the ledger since slice 2), `src/features/eds/handlers/storefrontSetup/storefrontSetupPhases.ts:476`, `src/features/eds/services/blockCollectionHelpers.ts` (line 357 then), `src/features/eds/services/commerceStoreDiscovery.ts:236`, `src/features/eds/services/commerceStoreDiscovery.ts:258`, `src/features/eds/services/configService/configServiceAccess.ts:187`, `src/features/eds/services/configService/configServiceProbe.ts:259`, `src/features/eds/services/configService/configServiceProbe.ts:290`, `src/features/eds/services/configService/configServiceProbe.ts:302`, `src/features/eds/services/configService/configServiceProbe.ts:354`, `src/features/eds/services/daLive/daLiveBlockLibraryOperations.ts:123`, `src/features/eds/services/daLive/daLiveBlockLibraryOperations.ts` (line 297 then), `src/features/eds/services/daLive/daLiveSiteCopy.ts:80`, `src/features/eds/services/daLive/daLiveSourceOperations.ts:159`, `src/features/eds/services/daLive/daLiveSourceOperations.ts:292`, `src/features/eds/services/helix/helixPageContent.ts:94`, `src/features/eds/services/pdp/publishKeyRegistrar.ts:153`, `src/features/eds/services/refreshBlockLibraryHeadless.ts:206`, `src/features/eds/services/storefront/storefrontProbe.ts:164`, `src/features/eds/ui/hooks/useRepoCreation.ts:190`
- `src/features/mesh` (5): `src/features/mesh/handlers/checkHandler.ts:379`, `src/features/mesh/handlers/deleteHandler.ts:110`, `src/features/mesh/services/deployMeshHeadless.ts:267`, `src/features/mesh/services/meshDeployment.ts:270`, `src/features/mesh/services/meshVerifier.ts:283`
- `src/features/prerequisites` (1): `src/features/prerequisites/handlers/installHandler.ts:648`
- `src/features/project-creation` (3): `src/features/project-creation/handlers/checkGitHubAppHandler.ts:307`, `src/features/project-creation/handlers/wizardLifecycleHandlers.ts:205`, `src/features/project-creation/ui/components/add-demo/useAddDemoFlow.ts:190`
- `src/features/projects-dashboard` (2): `src/features/projects-dashboard/services/edsExternalCleanup.ts:249`, `src/features/projects-dashboard/services/edsExternalCleanup.ts:346`

**4. Text that sends a person to Debug Logs.** 18 string literals outside the data installer
("See Debug Logs for details", "Details are in Debug Logs"); the user-facing-errors SOP's own
"honest generic" recommends this wording, so that rule needs changing too:

- `src/extension.ts:991`
- `src/extension.ts:997`
- `src/core/shell/ensureNodeVersion.ts:94`
- `src/core/shell/ensureNodeVersion.ts:152`
- `src/core/vscode/operationProgress.ts:175`
- `src/features/eds/commands/cleanupDaLiveSites.ts:301`
- `src/features/eds/services/configService/siteAccessManagerHeadless.ts:175`
- `src/features/eds/services/storefront/missingPages.ts:63`
- `src/features/updates/services/templateSyncMessages.ts:55`
- `src/features/updates/handlers/updatesModalHandlers.ts:76`
- `src/features/updates/services/localStorefrontRefresh.ts:216`
- `src/features/dashboard/handlers/runtimePackageHandlers.ts:40`
- `src/features/dashboard/handlers/runtimeActivationHandlers.ts:48`
- `src/features/ai/server/resetProjectTool.ts:148`
- `src/features/authentication/handlers/renameAdobeProjectHandler.ts:26`
- `src/features/authentication/services/authenticationErrorFormatter.ts:138`
- `src/features/authentication/services/authenticationErrorFormatter.ts:163`
- `src/commands/repairSiteConfiguration.ts:67`

## 2026-11-19: it happened again, and the owner widened it

On the Updates window (walk F294/F295) a failed template update showed git's own words, "acme:
The template update could not be applied: repository lacks the necessary blob to perform 3-way
merge." The user-facing-errors SOP could not see it: git's reason travelled as an ordinary string
(`templateMergeBase.ts` `gitReason` → `templateSyncService.ts` → the row status), several steps
from any `error:` field, so the shape scan has nothing to match. Only a branded type would have
refused it.

F295 fixed that one message with a one-entry table (`mergeFailureLine` in `templateMergeBase.ts`)
and dropped the leading project name from Updates rows. That is a one-off and belongs inside this
item's door once it exists.

The owner then asked that this be a convention everywhere, the wizard and the project dashboard
named (2026-11-19): "Shouldn't this be a pattern or convention that happens everywhere?" A full
RPTC research pass on the whole effort was launched the same day; its output goes to
`.rptc/research/plain-failure-wording-everywhere/research.md`.

## Owner decisions, 2026-11-19 (from the research)

1. **Debug Logs:** keep the Open Debug Logs button on failures; remove every sentence that sends a
   person to Debug Logs, everywhere.
2. **Unknown causes:** the honest fallback is "Demo Builder couldn't tell what went wrong."
3. **Show Details:** a person may see the raw text behind a Show Details control.
4. **`formatGitHubError`:** wire it in as the GitHub layer (it has no production caller today).
5. **Agent text:** agent text that reaches a person (`tellUser`, the agent-failure warning) is
   plain words; the raw words stay in a separate field for the agent.

Every decision is settled. The research's six-slice order supersedes the four steps below.

## Split across two releases (owner, 2026-11-19)

- **In beta.153: slices 1 and 2.** The core plain-words door (no pass-through of unknown text) with a
  raw `detail` field beside the plain one, the cast ban, the fallback line, every sentence that sends a
  person to Debug Logs removed; then the progress windows, the wizard's creation failure and the
  Updates window. Plan: `.rptc/plans/plain-failure-wording/overview.md`.
- **Built 2026-11-19 (slices 1 and 2):** `d7527fe7e` and the slice 2 commit. `OperationOutcome` and
  `ResultBody` typing moved to slices 4 and 5 (plan doc). `notYetPlain` debt: 15 uses, ceiling in
  `tests/sop/plain-text-debt.test.ts`.
- **After beta.153: slices 3 to 6. Do not close this item until they are built.** Provider translators
  (the mesh rewrite, the Adobe explain functions, `formatGitHubError` wired in), `HandlerResponse.error`
  and `SimpleResult.error` area by area (about 450 sites), StatusDisplay, InlineNotice and a typed
  wrapper for VS Code notifications, then the words check widened to the whole tree and the
  user-facing-errors rule and its ledger retired.

## Recommendation

Do it after the release, area by area, the way F221 did the data installer:

1. Move `PlainText`, `plain()` and `plainFailure()` from `features/data-installer/` to `core/`
   (the Commerce-specific translations stay a data-installer layer on top), so every feature can
   use the one door.
2. Brand the core progress payload's `error` and `ResultBody`'s lines. Let `tsc` list the sites;
   fix each with a domain's own words or `plainFailure`. The raw text goes to Debug Logs and to the
   agent's tool response, never to the screen.
3. Extend the words SOP from the data installer to the whole tree, and change the user-facing-errors
   SOP's honest generic so it no longer sends anyone to Debug Logs.
4. Burn down the ledger in section 3 as part of the same pass.

## Shipped so far

- 2026-11-19  feat(errors): the windows show only plain words (PL-102 slice 2) (`8d7374123`)
- 2026-11-21  Reconciled 2026-11-21: slices 1-2 in v1.0.0-beta.153; the notYetPlain ceiling is 15 and formatGitHubError has no production caller. Left: slices 3-6 of .rptc/plans/plain-failure-wording/overview.md.
- 2026-12-03  Slices 3 to 6 were built as PL-124 (2026-11-30 to 2026-12-03): every field a screen draws a failure from takes only our own words, the words check covers all of src/, and the user-facing-errors rule and its list are retired for tests/sop/plain-text-ban.test.ts.
- 2026-12-09  Released in v1.0.0-beta.154
