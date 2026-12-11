/**
 * dashboardHandlers Tests
 *
 * Tests for the dashboard feature handler map.
 * Verifies all required message types are present.
 *
 * Part of Step 3: Handler Registry Simplification
 */

import { handleAuthenticate } from '@/features/authentication/handlers/authenticationHandlers';
import { dashboardHandlers } from '@/features/dashboard/handlers/dashboardHandlers';
import { hasHandler, getRegisteredTypes } from '@/core/handlers/dispatchHandler';
import { datapackLibraryHandlers } from '@/features/data-installer/handlers/datapackLibraryHandlers';
import { projectsListHandlers } from '@/features/projects-dashboard/handlers/projectsListHandlers';

describe('dashboardHandlers', () => {
    describe('handler registration', () => {
        it('should be defined as an object', () => {
            // Given: dashboardHandlers object
            // When: Checking type
            // Then: Should be a non-null object
            expect(dashboardHandlers).toBeDefined();
            expect(typeof dashboardHandlers).toBe('object');
            expect(dashboardHandlers).not.toBeNull();
        });

        it('should include initialization handlers', () => {
            // Given: dashboardHandlers object
            // When: Checking for initialization message types
            // Then: Initialization handlers present
            // No 'ready' handler — initial init is delivered by BaseWebviewCommand
            // on handshake; a competing 'ready' init clobbered rich init fields.
            expect(hasHandler(dashboardHandlers, 'ready')).toBe(false);
            expect(hasHandler(dashboardHandlers, 'requestStatus')).toBe(true);
        });

        // Note: Authentication handlers removed - inline auth via loginAndRestoreProjectContext

        it('should include demo lifecycle handlers', () => {
            // Given: dashboardHandlers object
            // When: Checking for demo lifecycle message types
            // Then: Demo lifecycle handlers present
            expect(hasHandler(dashboardHandlers, 'startDemo')).toBe(true);
            expect(hasHandler(dashboardHandlers, 'stopDemo')).toBe(true);
        });

        it('should include navigation handlers', () => {
            // Given: dashboardHandlers object
            // When: Checking for navigation message types
            // Then: Navigation handlers present
            expect(hasHandler(dashboardHandlers, 'openBrowser')).toBe(true);
            expect(hasHandler(dashboardHandlers, 'openLiveSite')).toBe(true);
            expect(hasHandler(dashboardHandlers, 'openAdminPanel')).toBe(true);
            expect(hasHandler(dashboardHandlers, 'configure')).toBe(true);
            expect(hasHandler(dashboardHandlers, 'openDevConsole')).toBe(true);
            expect(hasHandler(dashboardHandlers, 'openAemAssets')).toBe(true);
            expect(hasHandler(dashboardHandlers, 'navigateBack')).toBe(true);
        });

        it('should include mesh handlers', () => {
            // Given: dashboardHandlers object
            // When: Checking for mesh message types
            // Then: Mesh handlers present
            expect(hasHandler(dashboardHandlers, 'deployMesh')).toBe(true);
        });

        it('does NOT register the retired singular App Builder handlers (D3 Step 08)', () => {
            // The dormant AppBuilderCard (the only poster of these id-less
            // messages) is deleted; the keyed per-id appBuilderComponent
            // handlers below are the one App Builder surface. NOTE: the
            // projects-dashboard feature's 'redeployApp' is a DIFFERENT
            // handler map (projectsListHandlers) and is unaffected.
            expect(hasHandler(dashboardHandlers, 'addApp')).toBe(false);
            expect(hasHandler(dashboardHandlers, 'deployApp')).toBe(false);
            expect(hasHandler(dashboardHandlers, 'redeployApp')).toBe(false);
            expect(hasHandler(dashboardHandlers, 'removeApp')).toBe(false);
        });

        it('should include authentication handlers', () => {
            // Given: dashboardHandlers object
            // When: Checking for auth message types
            // Then: the one Sign In (`authenticate`, shared with the wizard) + forced org switch.
            // `reAuthenticate` was deleted 2026-11-18: the dashboard's own forced sign-in.
            expect(dashboardHandlers.authenticate).toBe(handleAuthenticate);
            expect(hasHandler(dashboardHandlers, 'reAuthenticate')).toBe(false);
            expect(hasHandler(dashboardHandlers, 'switchOrg')).toBe(true);
        });

        // step-05 S4 (owner, 2026-11-13, P5-Q2): Reset opens the projects list's batch window here,
        // so the map answers its two requests with the list's own handlers, not a fork of them;
        // Delete hands over to the list. The one-project dialogs' messages are gone.
        it("answers Reset's batch window with the projects list's own handlers", () => {
            expect(dashboardHandlers.prepareProjectsBatch).toBe(projectsListHandlers.prepareProjectsBatch);
            expect(dashboardHandlers.runProjectsBatch).toBe(projectsListHandlers.runProjectsBatch);
        });

        // Walk F229: Share Demo's datapack notice shares the pack with the Datapacks screen's own
        // handler, the one the share_datapack tool dispatches, not a copy of it.
        it("answers Share Datapack with the datapack library's own handler", () => {
            expect(dashboardHandlers['share-library-datapack']).toBe(datapackLibraryHandlers['share-library-datapack']);
        });

        // Delete runs in the same window, on the dashboard (owner, release test 2.7, 2026-11-16).
        it("no longer hands Delete over, nor answers the dialogs' messages", () => {
            expect(hasHandler(dashboardHandlers, 'deleteFromProjectsList')).toBe(false);
            expect(hasHandler(dashboardHandlers, 'deleteProject')).toBe(false);
            expect(hasHandler(dashboardHandlers, 'resetProject')).toBe(false);
        });

        it('should include the More-menu action handlers', () => {
            // Given: dashboardHandlers object
            // When: Checking for the More-menu message types
            // Then: editProject, republishContent, renameProject present
            // (copyPath removed — Copy Path lives on the project-card kebab;
            // exportProject removed 2026-09-13 — the Export dialog's file form
            // goes through exportDemoBundle, and setup alone through the same door)
            expect(hasHandler(dashboardHandlers, 'editProject')).toBe(true);
            expect(hasHandler(dashboardHandlers, 'exportProject')).toBe(false);
            expect(hasHandler(dashboardHandlers, 'republishContent')).toBe(true);
            expect(hasHandler(dashboardHandlers, 'renameProject')).toBe(true);
            expect(hasHandler(dashboardHandlers, 'getProjectUrls')).toBe(true);
            expect(hasHandler(dashboardHandlers, 'copyPath')).toBe(false);
        });

        it('does not register a setAuthoringExperience handler (relocated to Configure)', () => {
            expect(hasHandler(dashboardHandlers, 'setAuthoringExperience')).toBe(false);
        });

        it('registers the appBuilderComponent (integrations list) handlers', () => {
            // The live D1-runner wiring for the dashboard integrations list.
            expect(hasHandler(dashboardHandlers, 'addAppBuilderComponent')).toBe(true);
            expect(hasHandler(dashboardHandlers, 'deployAppBuilderComponent')).toBe(true);
            expect(hasHandler(dashboardHandlers, 'redeployAppBuilderComponent')).toBe(true);
            expect(hasHandler(dashboardHandlers, 'removeAppBuilderComponent')).toBe(true);
            expect(hasHandler(dashboardHandlers, 'renameAppBuilderComponent')).toBe(true);
            // verifyAppBuilderComponent was REMOVED (2026-08-03): it probed org
            // reachability and reported the answer as a per-component verdict, so
            // a deleted integration verified green.
            expect(hasHandler(dashboardHandlers, 'verifyAppBuilderComponent')).toBe(false);
        });

        it('registers the headless exportProjectSettings handler (export_project_settings tool)', () => {
            // The path-based, dialog-free variant the agent tool dispatches; the
            // dashboard's own Export goes through exportDemoBundle.
            expect(hasHandler(dashboardHandlers, 'exportProjectSettings')).toBe(true);
        });

        it('should have exactly the pinned number of handlers', () => {
            // Given: dashboardHandlers object
            // When: Getting registered types
            const types = getRegisteredTypes(dashboardHandlers) as Array<
                keyof typeof dashboardHandlers
            >;

            // Then: exactly 73 — the 49 below, then the additions noted after the
            // table — derived in the map's own declaration order so a
            // reader can check it against the source top to bottom.
            //
            // NOTE: the previous derivation did not add up — it said "9
            // navigation" while listing ten, and its running subtotals were off
            // by one from the first group onward. Rewritten rather than nudged.
            //
            //   1  init            requestStatus (no 'ready')
            //   3  lifecycle       startDemo, stopDemo, restartDemo
            //  12  navigation      openBrowser, openLiveSite, openDaLive,
            //                      openAdminPanel, configure, openDebugLogs
            //                      (PL-59: the progress modal's failure state),
            //                      openDevConsole,
            //                      getProjectUrls, navigateBack,
            //                      openIntegrations, showProjectDashboard,
            //                      openDataInstaller
            //   1  mesh            deployMesh
            //   9  integrations    add/deploy/redeploy/remove/rename
            //                      AppBuilderComponent, plus the AB-5 pair:
            //                      installAppBuilderComponent (re-run the
            //                      Commerce install without a redeploy) and
            //                      getAppBuilderInstallStatus (live install
            //                      state read), plus getComponentOperationProgress
            //                      (PL-59: the latest step for the progress modal)
            //                      and backgroundComponentOperation ("Run in
            //                      background" hands it to a notification)
            //   3  console APIs    listConsoleApis, addConsoleApis, setConsoleApis
            //   1  runtime         listRuntimePackages (the list_runtime_packages
            //                      read: what a removal left running, 2026-09-21)
            //   2  storefront      syncStorefront, refreshBlockLibrary
            //   2  auth            authenticate (the one Sign In; replaced
            //                      reAuthenticate 2026-11-18, so the count holds), switchOrg
            //   1  delete          deleteProject
            //   4  project actions editProject, renameProject,
            //                      exportProjectSettings (headless, for the
            //                      export_project_settings MCP tool),
            //                      republishContent
            //   1  reset           resetProject
            //   1  destination     setProjectDestination
            //   2  ERP integration getErpStatus, resetErpRecords (plan step 05)
            //   5  demo source     probe-shared-demo (the Add a demo package dialog's
            //                      read, shared with the wizard),
            //                      change-demo-source (point a project built on
            //                      an added demo at another copy of it),
            //                      add-shared-demo (the dialog's other commit;
            //                      the dashboard never opens that mode, but a
            //                      message the dialog can send is answered),
            //                      import-storefront-zip and use-bundle-setup
            //                      (the dialog's zip door and the bundle's setup,
            //                      registered for the same reason)
            //   4  export parts    getDemoPackagePreview (the Export dialog's
            //                      storefront part: draft, checks, link),
            //                      saveDemoPackage (write the description file into
            //                      the SC's own storefront repository and put the
            //                      card on their list), removeDemoPackage (take
            //                      back only what we did), and exportDemoBundle
            //                      (Export's "Send a file": one bundle of the ticked parts)
            //  ==
            //  49
            //
            // Retired, so they are absent by design: verifyAppBuilderComponent
            // (2026-08-03); the 4 singular App Builder actions (addApp,
            // deployApp, redeployApp, removeApp) with the dormant
            // AppBuilderCard (D3 Step 08); copyPath, which lives on the
            // project-card kebab. setAuthoringExperience belongs to the
            // Configure webview, not this map.
            //
            // openDataInstaller: the Build zone gained a Sample Data tile. It
            // sits in navigation but is the one entry there that does NOT
            // replace the tab — the datapack catalog is global to the service,
            // so opening it leaves the dashboard where it was.
            //
            // getEventEntities + deleteEventEntity (38 → 40, AB-6 headful):
            // the integrations surface's Eventing section — workspace-scoped
            // I/O event providers/registrations, same service as the MCP
            // event tools.
            //
            // openErpScreen (40 → 41, 2026-09-16): opens the ERP's own screen with
            // the key only the extension holds.
            //
            // reinstallAppBuilderComponent (41 → 42, AB-13): uninstall then
            // install, only for an app Commerce refused to upgrade in place.
            //
            // updateAppBuilderComponent + checkIntegrationUpdates (42 → 44,
            // AB-13 step 5): Update fetches the newer code before it redeploys,
            // and the integrations screen asks which integrations have any.
            //
            // getIntegrationSettings + saveIntegrationSettings (44 → 46, AB-21): an
            // integration's Settings — the read, and the save that stores the change
            // and redeploys what uses it.
            //
            // openDebugLogs + getComponentOperationProgress (46 → 48, PL-59, merged
            // from develop): the progress modal's two requests, already counted in
            // the table above.
            //
            // backgroundComponentOperation (48 → 49, PL-59): "Run in background"
            // hands the operation to a notification. Also counted in the table above.
            //
            // answerOperationPrompt (49 → 50, PL-59, 2026-09-20): the SC answering a
            // question the work is paused on — an expired sign-in, a missing
            // prerequisite — now that the modal asks it instead of a notification
            // beside the modal.
            //
            // listRuntimePackages (50 → 51, 2026-09-21): the list_runtime_packages
            // read — what a removal left running in the Runtime namespace.
            //
            // setViewModeOverride (51 → 52, 2026-09-24): the integrations screen's
            // cards/rows toggle — the shared handler the projects list also registers
            // (core/handlers/viewModeHandler), under the same name.
            //
            // lookupErpRecord + followErpOrder (60 → 62, 2026-09-24): the ERP Admin
            // page's two reads — one record as both systems hold it, one order's whole
            // life — behind the agent tools get_erp_record and get_erp_order_trace.
            //
            // readErpApi + writeErpApi + listRuntimeActivations + readRuntimeActivation
            // (66 → 67, 2026-09-25): invokeRuntimeAction — replay a Runtime action with a payload.
            // (62 → 66, 2026-09-24): the ERP's own API for agents (its screens' reads and
            // actions without the screen), and what RAN in a Runtime namespace.
            //
            // getSetupChecklist + setSetupStep + checkSetupSteps (67 → 70, AB-26x,
            // 2026-09-25): an integration's demo setup checklist on its flyout.
            //
            // deleteUndeclaredRuntimeCode (70 → 71, 2026-09-27): the
            // delete_undeclared_runtime_code tool — actions an integration left behind in
            // its own packages, which `aio app deploy` never deletes.
            //
            // loadErpDemoData (71 → 72, 2026-09-27): Demo Builder fills the ERP from
            // Commerce, the copy the integration used to make (AB-26y step 1).
            //
            // addErp (72 → 73, 2026-09-28): "Add another ERP" on the ERP integration's
            // card, and the add_erp tool (AB-16).
            //
            // getErpSettings + setErpSettings (73 → 75, AB-16j, 2026-09-29): read and set an
            // ERP's own settings (ownership, sales-org per website) for agents.
            //
            // openAemAssets (75 → 76, EDS-21, 2026-09-30): the More menu's "AEM Assets" —
            // the bound AEM author's Assets console (demoBuilder.daLive.aemAuthorUrl).
            // prepareSetupChecks (76 → 77, AB-53, 2026-10-01): the setup guide signs in to
            // Commerce as it opens, so a check does not wait on Adobe Console.
            // getErpDemoControls + setErpAppearance + startErpDowntime + endErpDowntime
            // (77 → 81, AB-59, 2026-10-02): the mock ERP's look and simulated downtime,
            // moved off its own Settings screen onto its card, and the agent tools for them.
            // getErpOwnershipOptions (81 → 82, AB-64, 2026-10-02): what "Add another ERP"
            // offers for "Which products belong to this ERP?" — websites, sources, products, rules.
            // buildCatalogMenu + removeCatalogMenu (82 → 84, EDS-24, 2026-10-04): the catalog
            // menu from the Commerce tree and its undo, shared with the agent's two tools.
            // promoteAppBuilderComponent + unpromoteAppBuilderComponent (84 → 86, AB-1c,
            // 2026-10-05): save a blank-starter app to its own GitHub repository, and the undo.
            // buildCatalogMenu + removeCatalogMenu removed (86 → 84, EDS-24 redesign,
            // 2026-10-05): storefront setup, reset and republish write the category pages.
            // openSiteAccess (84 → 85, 2026-10-05): the More menu opens the Site access
            // webview beside the dashboard, as openDataInstaller does.
            // openStorefrontReport (85 → 86, 2026-10-07): the Storefront Report tile
            // opens the report beside the dashboard.
            // getErpAssignOptions + assignErpProducts + undoErpAssignment +
            // addErpOwnerToAttributeSets + removeErpOwnerFromAttributeSets (86 → 91, AB-74,
            // 2026-10-09): "Assign products" on an ERP's card and its undo, and the
            // attribute-set fix the erp-attributes check offers and its undo.
            // prepareCommerceStore + undoCommerceStorePreparation + setCommerceConfig (91 → 94,
            // AB-77, 2026-10-10): "Prepare this store" on the integration's card and the guide's
            // per-step Apply, its undo, and the one settings write outside a catalog step.
            // +1 (AB-78, 2026-10-15): whether another project already runs an ERP
            // integration on this Commerce instance, for the Add Integration modal.
            // openStorefrontReport → getStorefrontReport + takeStorefrontReportRequest
            // (95 → 96, EDS-64, 2026-10-23): the report is a window over the dashboard,
            // read on open, and opened by the Command Palette through a held request.
            // checkForUpdates (96 → 97, EDS-64, 2026-10-23): the report's Adobe update
            // notice runs Check for Updates.
            // getStorefrontReport + takeStorefrontReportRequest + checkForUpdates removed
            // (97 → 94, EDS-64, 2026-10-23): the report window is gone; Diagnostics and the
            // get_storefront_report tool carry what it said.
            // get-datapack-line (94 → 95, 2026-11-07): the Datapacks card names the demo's pack,
            // telling it apart from the sidebar's Datapack Library.
            // resetProject + deleteProject out, prepareProjectsBatch + runProjectsBatch +
            // deleteFromProjectsList in (95 → 96, step-05 S4, 2026-11-13): Reset opens the projects
            // list's batch window here; Delete opens the list on its one-row Delete window. The
            // table's "1 delete" and "1 reset" rows above are those two retired messages.
            // deleteFromProjectsList out (96 → 95, 2026-11-16, release test 2.7): Delete runs in
            // the batch window here too, and the dashboard leaves only once the project is gone.
            // getFinishSetup + setFinishSetupStep + checkFinishSetupSteps + prepareFinishSetupChecks
            // (95 → 99, PL-101, 2026-11-17): the project's Finish Setup steps, in the setup guide.
            // share-library-datapack (99 → 100, walk F229, 2026-11-18): Share Demo's datapack
            // notice shares the pack with the Datapacks screen's own handler.
            // getShareDatapackCheck (100 → 101, walk F230, 2026-11-18): Share Demo's file step
            // reads the datapack check on a project with no storefront to preview.
            // revealFile (101 → 102, walk F236, 2026-11-18): Share Demo's result shows the saved
            // file in the file browser.
            // fixOperationWithAi (102 → 103, PL-106, 2026-12-10): the progress window's Fix with AI.
            // repairSiteConfiguration (103 → 104, PL-101 slice 7, 2026-12-11): Finish Setup's Apply
            // on Repair the Site Configuration, through the Site Access screen's own handler.
            expect(types).toHaveLength(104);
        });

        it('should have handlers as functions', () => {
            // Given: dashboardHandlers object
            // When: Checking handler types
            // Then: All handlers should be functions
            const types = getRegisteredTypes(dashboardHandlers) as Array<
                keyof typeof dashboardHandlers
            >;
            for (const type of types) {
                expect(typeof dashboardHandlers[type]).toBe('function');
            }
        });
    });
});
