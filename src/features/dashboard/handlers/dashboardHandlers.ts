/**
 * Dashboard Handlers
 *
 * Message handlers for the Project Dashboard webview.
 * These handlers orchestrate dashboard operations by delegating to appropriate services.
 *
 * This file keeps the demo-lifecycle delegations and composes the feature's
 * handler map; the rest of the handlers live in sibling modules (extracted for
 * the 500-line handler cap) and are re-exported here so import sites are
 * unchanged:
 *   - statusHandlers.ts            requestStatus (status payload + on-open
 *                                  checks, incl. the AI-context freshness
 *                                  wiring) + switchOrg
 *   - openUrlHandlers.ts           open-in-browser handlers + getProjectUrls
 *   - panelNavigationHandlers.ts   webview surface swaps (configure,
 *                                  navigateBack,
 *                                  openIntegrations, showProjectDashboard)
 *   - projectManagementHandlers.ts edit/rename/export
 *   - edsContentHandlers.ts        syncStorefront/refreshBlockLibrary/
 *                                  republishContent
 */

import * as vscode from 'vscode';
import { handleGetDatapackLine } from './datapackLineHandler';
import {
    handleGetDemoPackagePreview,
    handleGetShareDatapackCheck,
    handleSaveDemoPackage,
    handleRemoveDemoPackage,
} from './demoPackageHandlers';
import { handleSetProjectDestination } from './destinationHandlers';
import {
    handleSyncStorefront,
    handleRefreshBlockLibrary,
    handleRepublishContent,
} from './edsContentHandlers';
import { handleExportDemoBundle, handleRevealFile } from './exportDemoBundleHandler';
import { failedInWords } from './failedInWords';
import { sendDemoStatusUpdate } from './meshStatusHelpers';
import {
    handleOpenBrowser,
    handleOpenLiveSite,
    handleOpenDaLive,
    handleOpenAdminPanel,
    handleOpenDevConsole,
    handleOpenAemAssets,
    handleGetProjectUrls,
} from './openUrlHandlers';
import {
    handleConfigure,
    handleNavigateBack,
    handleOpenIntegrations,
    handleShowProjectDashboard,
} from './panelNavigationHandlers';
import {
    handleEditProject,
    handleRenameProject,
    handleExportProjectSettings,
} from './projectManagementHandlers';
import { handleRequestStatus, handleSwitchOrg } from './statusHandlers';
import { executeCommandForWorkingProject } from '@/core/handlers/projectCommandHelper';
import { handleSetViewModeOverride } from '@/core/handlers/viewModeHandler';
import { plain, plainLine, type PlainText } from '@/core/utils/plainText';
import { TIMEOUTS } from '@/core/utils/timeoutConfig';
import {
    handleBackgroundOperation,
    handleGetOperationProgress,
    handleOpenDebugLogs,
    narrateOutcomeToModal,
    progressSurfaceOf,
} from '@/core/vscode/operationProgress';
import { handleAnswerOperationPrompt } from '@/core/vscode/operationPrompt';
import { surfaceShowsItself } from '@/core/vscode/surfaceShowsItself';
import { handleAuthenticate } from '@/features/authentication/handlers/authenticationHandlers';
import {
    handleAddAppBuilderComponent,
    handleDeployAppBuilderComponent,
    handleRedeployAppBuilderComponent,
    handleRemoveAppBuilderComponent,
    handleRenameAppBuilderComponent,
} from '@/features/dashboard/handlers/appBuilderComponentHandlers';
import {
    handlePromoteAppBuilderComponent,
    handleUnpromoteAppBuilderComponent,
} from '@/features/dashboard/handlers/appBuilderComponentPromote';
import {
    handleGetAppBuilderInstallStatus,
    handleInstallAppBuilderComponent,
    handleReinstallAppBuilderComponent,
} from '@/features/dashboard/handlers/appManagementInstallHandlers';
import {
    handleGetIntegrationSettings,
    handleSaveIntegrationSettings,
} from '@/features/dashboard/handlers/componentSettingsHandlers';
import {
    handleAddConsoleApis,
    handleListConsoleApis,
    handleSetConsoleApis,
} from '@/features/dashboard/handlers/consoleApiHandlers';
import { handleAddErp } from '@/features/dashboard/handlers/erpAddHandler';
import {
    handleEndErpDowntime,
    handleGetErpDemoControls,
    handleSetErpAppearance,
    handleStartErpDowntime,
} from '@/features/dashboard/handlers/erpDemoControlHandlers';
import { handleLoadErpDemoData } from '@/features/dashboard/handlers/erpFillHandler';
import {
    handleFollowErpOrder,
    handleGetErpStatus,
    handleLookupErpRecord,
    handleOpenErpScreen,
    handleReadErpApi,
    handleWriteErpApi,
} from '@/features/dashboard/handlers/erpIntegrationHandlers';
import { erpOwnershipHandlerMap } from '@/features/dashboard/handlers/erpOwnershipHandlerMap';
import { handleResetErpRecords } from '@/features/dashboard/handlers/erpResetHandlers';
import {
    handleGetErpSettings,
    handleSetErpSettings,
} from '@/features/dashboard/handlers/erpSettingsHandlers';
import {
    handleCheckIntegrationUpdates,
    handleUpdateAppBuilderComponent,
} from '@/features/dashboard/handlers/integrationUpdateHandlers';
import {
    handleInvokeRuntimeAction,
    handleListRuntimeActivations,
    handleReadRuntimeActivation,
} from '@/features/dashboard/handlers/runtimeActivationHandlers';
import {
    handleDeleteUndeclaredRuntimeCode,
    handleListRuntimePackages,
} from '@/features/dashboard/handlers/runtimePackageHandlers';
import { setupHandlerMap } from '@/features/dashboard/handlers/setupHandlerMap';
import { datapackLibraryHandlers } from '@/features/data-installer/handlers/datapackLibraryHandlers';
import { handleAddSharedDemo } from '@/features/eds/handlers/addSharedDemoHandler';
import { handleChangeDemoSource } from '@/features/eds/handlers/changeDemoSourceHandler';
import {
    handleImportStorefrontZip,
    handleUseBundleSetup,
} from '@/features/eds/handlers/importStorefrontZipHandler';
import { handleProbeSharedDemo } from '@/features/eds/handlers/probeSharedDemoHandler';
import { deployMeshFromScreen } from '@/features/mesh/handlers/deployHandler';
import { MESH_OPERATION_ID } from '@/features/mesh/services/deployMeshWithFeedback';
import { handleCheckErpIntegrationHolder } from '@/features/project-creation/handlers/erpIntegrationHolderHandler';
import {
    handlePrepareProjectsBatch,
    handleRunProjectsBatch,
} from '@/features/projects-dashboard/handlers/projectsBatchHandlers';
import {
    MessageHandler,
    defineHandlers,
    type HandlerContext,
    type HandlerResponse,
} from '@/types/handlers';
import { isEdsProject } from '@/types/typeGuards';

// Handlers moved to the sibling modules above; re-export so the import sites
// (tests, MCP descriptors, commands) are unchanged.
export { handleRequestStatus, handleSwitchOrg } from './statusHandlers';
export {
    handleOpenBrowser,
    handleOpenLiveSite,
    handleOpenDaLive,
    handleOpenAdminPanel,
    handleOpenDevConsole,
    handleOpenAemAssets,
    handleGetProjectUrls,
} from './openUrlHandlers';
export {
    handleConfigure,
    handleNavigateBack,
    handleOpenIntegrations,
    handleShowProjectDashboard,
} from './panelNavigationHandlers';
export {
    handleEditProject,
    handleRenameProject,
    handleExportProjectSettings,
} from './projectManagementHandlers';
export {
    handleSyncStorefront,
    handleRefreshBlockLibrary,
    handleRepublishContent,
} from './edsContentHandlers';

/**
 * There is no local server to start, stop or restart for an EDS storefront —
 * it is served from the Edge Delivery CDN, and the local checkout is source that
 * gets published, not something that runs.
 *
 * The DASHBOARD has always said this by hiding the control: the Start/Stop tile
 * renders behind `{!isEds && …}` in `ActionGrid.tsx`. The MCP surface said the
 * opposite by exposing `start_demo` / `stop_demo` / `restart_demo` to every
 * project, so an agent could reach an action the human interface deliberately
 * withholds — and, being a no-op dressed as a success, report that it worked.
 *
 * Guarded HERE rather than in the tool descriptors so the rule holds for every
 * caller by construction. Returns DATA with a reason and the actions that DO
 * apply, not an error: an error teaches an agent to retry, a reason teaches it
 * what to do instead.
 */
async function refuseLifecycleOnEds(
    context: HandlerContext,
    verb: PlainText,
): Promise<HandlerResponse | undefined> {
    const project = await context.stateManager.getCurrentProject();
    if (!project || !isEdsProject(project)) return undefined;
    return {
        success: false,
        error: plainLine`EDS storefronts have no local server to ${verb}: they are served from the Edge Delivery CDN.`,
        // Tool names are an agent's words, never the screen's (PL-124 slice 5).
        agentDetail:
            'Use get_project_urls for the live and preview URLs, open_url to view the site, or sync_storefront / republish to push changes.',
    };
}

/**
 * Handle 'startDemo' message - Start demo server
 */
export const handleStartDemo: MessageHandler = async (context) => {
    const refusal = await refuseLifecycleOnEds(context, plain('start'));
    if (refusal) return refusal;
    // The tile already shows the transition: the command's own notification
    // would be a second, slower copy of it (PL-59 R5).
    await surfaceShowsItself(async () => {
        await executeCommandForWorkingProject(context, 'demoBuilder.startDemo');
    });
    // Update demo status only (don't re-check mesh)
    setTimeout(() => sendDemoStatusUpdate(context), TIMEOUTS.DEMO_STATUS_UPDATE_DELAY);
    return { success: true };
};

/**
 * Handle 'stopDemo' message - Stop demo server
 */
export const handleStopDemo: MessageHandler = async (context) => {
    const refusal = await refuseLifecycleOnEds(context, plain('stop'));
    if (refusal) return refusal;
    // The tile already shows the transition: the command's own notification
    // would be a second, slower copy of it (PL-59 R5).
    await surfaceShowsItself(async () => {
        await executeCommandForWorkingProject(context, 'demoBuilder.stopDemo');
    });
    // Update demo status only (don't re-check mesh)
    setTimeout(() => sendDemoStatusUpdate(context), TIMEOUTS.DEMO_STATUS_UPDATE_DELAY);
    return { success: true };
};

/**
 * Handle 'restartDemo' message - stop, settle, start.
 *
 * Exists because the dashboard could report "Restart needed" (a config change
 * while running) and offer nothing to act on it — the user had to press Stop and
 * then Start themselves.
 *
 * Delegates to `demoBuilder.restartDemo` rather than issuing the two commands
 * here: that command owns the settle delay between them, and re-implementing the
 * sequence would drop it and race the stop.
 */
export const handleRestartDemo: MessageHandler = async (context) => {
    const refusal = await refuseLifecycleOnEds(context, plain('restart'));
    if (refusal) return refusal;
    // The tile already shows the transition: the command's own notification
    // would be a second, slower copy of it (PL-59 R5).
    await surfaceShowsItself(async () => {
        await executeCommandForWorkingProject(context, 'demoBuilder.restartDemo');
    });
    // Update demo status only (don't re-check mesh) — same as start/stop.
    setTimeout(() => sendDemoStatusUpdate(context), TIMEOUTS.DEMO_STATUS_UPDATE_DELAY);
    return { success: true };
};

/**
 * Handle 'deployMesh' — deploy the API Mesh. From a button that hosts the progress
 * modal (`progress: 'modal'`), it reports there and answers with the outcome (PL-59
 * phase 2, rule R1); otherwise it runs the palette command, with its notification.
 */
export const handleDeployMesh: MessageHandler<{ id?: string; progress?: 'modal' }> =
    narrateOutcomeToModal(
        async (context, payload) => {
            if (progressSurfaceOf(payload) !== 'modal') {
                await executeCommandForWorkingProject(context, 'demoBuilder.deployMesh');
                return { success: true };
            }
            return deployMeshFromScreen(context, payload?.id ?? MESH_OPERATION_ID);
        },
        (payload) => payload.id ?? MESH_OPERATION_ID,
    );

/**
 * A handler that opens a standalone webview beside the dashboard — one that
 * works without a project, so it must not close what the SC was looking at.
 *
 * A failed dispatch is reported, not thrown: the dashboard is still perfectly
 * usable when one surface will not open.
 */
function openBesideDashboard(commandId: string, name: PlainText): MessageHandler {
    return async (context) => {
        try {
            context.logger.info(`Opening ${name}`);
            await vscode.commands.executeCommand(commandId);
            return { success: true };
        } catch (error) {
            return failedInWords(context, plainLine`Failed to open ${name}`, error);
        }
    };
}

/**
 * Handle 'openDataInstaller' — open the Data Installer surface.
 *
 * Deliberately NOT the `openIntegrations` shape. That one replaces the tab: it
 * starts a webview transition and disposes the dashboard panel, because the
 * integrations surface is scoped to the project you came from.
 *
 * The datapack catalog is global to the SERVICE — the same packs whatever
 * project is open — so browsing it must not close what the user was looking at.
 * The command's own registration records that decision; this dispatches and
 * touches nothing else.
 */
export const handleOpenDataInstaller = openBesideDashboard('demoBuilder.showDataInstaller', plain('the Data Installer'));

/**
 * Handle 'openSiteAccess' — open the Site access webview for this storefront.
 * Beside the dashboard for the same reason: Site access is also reachable with
 * no project at all, from the palette.
 */
export const handleOpenSiteAccess = openBesideDashboard('demoBuilder.manageSiteAccess', plain('Site Access'));

// ============================================================================
// Handler Map Export (Step 3: Handler Registry Simplification)
// ============================================================================

/**
 * Dashboard feature handler map
 * Maps message types to handler functions for the Project Dashboard
 *
 * Replaces DashboardHandlerRegistry class with simple object literal.
 */
export const dashboardHandlers = defineHandlers({
    // Initialization handlers (init is delivered by BaseWebviewCommand on handshake;
    // no 'ready' handler — see note on handleRequestStatus in statusHandlers.ts)
    requestStatus: handleRequestStatus,

    // Demo lifecycle handlers
    startDemo: handleStartDemo,
    stopDemo: handleStopDemo,
    restartDemo: handleRestartDemo,

    // Navigation handlers
    openBrowser: handleOpenBrowser,
    openLiveSite: handleOpenLiveSite,
    openDaLive: handleOpenDaLive,
    openAdminPanel: handleOpenAdminPanel,
    configure: handleConfigure,
    openDebugLogs: handleOpenDebugLogs,
    openDevConsole: handleOpenDevConsole,
    openAemAssets: handleOpenAemAssets,
    getProjectUrls: handleGetProjectUrls,
    navigateBack: handleNavigateBack,
    openIntegrations: handleOpenIntegrations,
    setViewModeOverride: handleSetViewModeOverride,
    openDataInstaller: handleOpenDataInstaller,
    'get-datapack-line': handleGetDatapackLine,
    openSiteAccess: handleOpenSiteAccess,
    showProjectDashboard: handleShowProjectDashboard,

    // Mesh handlers
    deployMesh: handleDeployMesh,

    // AppBuilderComponent (integrations list) handlers — live D1 runner wiring.
    // The singular id-less addApp/deployApp/redeployApp/removeApp delegates
    // retired with the dormant AppBuilderCard (ADR-011 D3 Step 08).
    addAppBuilderComponent: handleAddAppBuilderComponent,
    // Whether another project already runs an ERP integration on this Commerce
    // instance (AB-78), so the Add Integration modal can grey it out.
    'check-erp-integration-holder': handleCheckErpIntegrationHolder,
    deployAppBuilderComponent: handleDeployAppBuilderComponent,
    redeployAppBuilderComponent: handleRedeployAppBuilderComponent,
    removeAppBuilderComponent: handleRemoveAppBuilderComponent,
    renameAppBuilderComponent: handleRenameAppBuilderComponent,
    // A blank-starter app saved to its own GitHub repository, and the undo (AB-1c).
    promoteAppBuilderComponent: handlePromoteAppBuilderComponent,
    unpromoteAppBuilderComponent: handleUnpromoteAppBuilderComponent,
    // App Management install state (AB-5): the live status read and the
    // install-without-redeploy retry.
    installAppBuilderComponent: handleInstallAppBuilderComponent,
    reinstallAppBuilderComponent: handleReinstallAppBuilderComponent,
    updateAppBuilderComponent: handleUpdateAppBuilderComponent,
    checkIntegrationUpdates: handleCheckIntegrationUpdates,
    getAppBuilderInstallStatus: handleGetAppBuilderInstallStatus,
    // The ERP integration's two verbs (plan step 05): the ERP's health as the
    // integration sees it, and the reset that re-mirrors Commerce into it.
    getErpStatus: handleGetErpStatus,
    // An ERP's own settings (ownership, sales-org per website) for agents (AB-16j).
    getErpSettings: handleGetErpSettings,
    setErpSettings: handleSetErpSettings,
    resetErpRecords: handleResetErpRecords,
    // Demo Builder fills the ERP from Commerce (AB-26y step 1).
    loadErpDemoData: handleLoadErpDemoData,
    // "Add another ERP" on the integration's card (AB-16); an added ERP is removed from its own card.
    addErp: handleAddErp,
    // Which products each ERP owns: the Add dialog's read, Assign products, the set fix (AB-64, AB-74).
    ...erpOwnershipHandlerMap,
    openErpScreen: handleOpenErpScreen,
    // The mock ERP's demo controls on its card (AB-59): its look and a simulated downtime.
    getErpDemoControls: handleGetErpDemoControls,
    setErpAppearance: handleSetErpAppearance,
    startErpDowntime: handleStartErpDowntime,
    endErpDowntime: handleEndErpDowntime,
    // The Admin page's two reads, for agents (2026-09-24): one record as both
    // systems hold it, and one order's whole life across both.
    lookupErpRecord: handleLookupErpRecord,
    followErpOrder: handleFollowErpOrder,
    // The ERP's own API, for agents (2026-09-24): its screens' reads and actions
    // without the screen — how the ERP → Commerce half is driven headless.
    readErpApi: handleReadErpApi,
    writeErpApi: handleWriteErpApi,
    // What RAN in a Runtime namespace (2026-09-24): the list of recent activations
    // and one activation's log and result — the read that placed the event fault.
    listRuntimeActivations: handleListRuntimeActivations,
    readRuntimeActivation: handleReadRuntimeActivation,
    invokeRuntimeAction: handleInvokeRuntimeAction,
    // An integration's Settings (AB-21): the read, and the save that stores then
    // redeploys.
    getIntegrationSettings: handleGetIntegrationSettings,
    saveIntegrationSettings: handleSaveIntegrationSettings,
    // An integration's demo setup: the checklist (AB-26x) and the demo setup's Apply (AB-77).
    ...setupHandlerMap,
    // The latest progress of an operation the SC started here, for its modal (PL-59).
    getOperationProgress: handleGetOperationProgress,
    // "Run in background": the operation carries on in a progress notification (PL-59).
    backgroundOperation: handleBackgroundOperation,
    // The SC answered a question the work was paused on — a sign-in that expired,
    // a prerequisite missing, a merge needing a decision (PL-59, owner 2026-09-20).
    answerOperationPrompt: handleAnswerOperationPrompt,

    // Console API access (runtime API subscription — list_console_apis / add_console_apis)
    listConsoleApis: handleListConsoleApis,
    addConsoleApis: handleAddConsoleApis,
    setConsoleApis: handleSetConsoleApis,

    // What is deployed in the project's Runtime namespace (list_runtime_packages)
    listRuntimePackages: handleListRuntimePackages,
    // Code an integration left behind in its own packages (delete_undeclared_runtime_code)
    deleteUndeclaredRuntimeCode: handleDeleteUndeclaredRuntimeCode,

    // EDS storefront sync
    syncStorefront: handleSyncStorefront,

    // EDS block library refresh (rebuild the DA.live block list from code and pages)
    refreshBlockLibrary: handleRefreshBlockLibrary,

    authenticate: handleAuthenticate, // the one Sign In; the screen re-reads status after
    switchOrg: handleSwitchOrg,

    // Project management handlers. Reset opens the projects list's batch window here, on this
    // project, answered by the list's own handlers (step-05 S4); Delete opens the list on its
    // one-row Delete window, since the dashboard closes when its project is deleted.
    prepareProjectsBatch: handlePrepareProjectsBatch,
    runProjectsBatch: handleRunProjectsBatch,
    editProject: handleEditProject,
    renameProject: handleRenameProject,
    exportProjectSettings: handleExportProjectSettings,

    // EDS content republish (re-push DA.live content to CDN)
    republishContent: handleRepublishContent,

    // Adobe deploy destination (project-scoped — one target for every integration)
    setProjectDestination: handleSetProjectDestination,

    // Share Demo's link form: the description file into the project's own
    // storefront repository, the card on the SC's Welcome step, the checks a
    // project built from it needs, and the undo.
    getDemoPackagePreview: handleGetDemoPackagePreview,
    saveDemoPackage: handleSaveDemoPackage,
    removeDemoPackage: handleRemoveDemoPackage,
    // Its datapack notice's Share Datapack: the Datapacks screen's own handler (walk F229).
    'share-library-datapack': datapackLibraryHandlers['share-library-datapack'],
    // The file step's datapack notice on a project with no storefront to preview (walk F230).
    getShareDatapackCheck: handleGetShareDatapackCheck,
    // Export, "Send a file": one bundle of the ticked parts (setup, storefront).
    exportDemoBundle: handleExportDemoBundle,
    revealFile: handleRevealFile, // its result's Reveal in Finder (walk F236)

    // "Change source" for a project built on an added demo: the Add a demo package
    // dialog in its change mode probes with the wizard's own handler, then
    // repoints the project's row and instance metadata.
    'probe-shared-demo': handleProbeSharedDemo,
    'change-demo-source': handleChangeDemoSource,
    // The dialog's add mode commits here; the dashboard never opens that mode,
    // but the dialog is one component and every message it can send is answered.
    'add-shared-demo': handleAddSharedDemo,
    // Same reason: the dialog's zip door is a message it can send.
    'import-storefront-zip': handleImportStorefrontZip,
    'use-bundle-setup': handleUseBundleSetup,
});
