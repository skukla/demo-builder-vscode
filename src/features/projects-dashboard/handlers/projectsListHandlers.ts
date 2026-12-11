/**
 * Projects List Feature Handler Map
 *
 * Maps message types to handler functions for projects list operations.
 * Replaces ProjectsListHandlerRegistry class with simple object literal.
 *
 * Part of Step 3: Handler Registry Simplification
 */

import {
    handleGetProjects,
    handleSelectProject,
    handleCreateProject,
    handleImportFromFile,
    handleCopyFromExisting,
    handleExportProject,
    handleStartDemo,
    handleStopDemo,
    handleOpenBrowser,
    handleOpenLiveSite,
    handleOpenDaLive,
    handleOpenAdminPanel,
    handleEditProject,
    handleRenameProject,
    handleOpenHelp,
    handleOpenSettings,
    handleOpenAiForProject,
    handleSetProjectPinned,
} from './dashboardHandlers';
import { handlePrepareProjectsBatch, handleRunProjectsBatch } from './projectsBatchHandlers';
import { handleSetViewModeOverride } from '@/core/handlers/viewModeHandler';
import { handleFixOperationWithAi } from '@/core/vscode/operationFixWithAi';
import {
    handleBackgroundOperation,
    handleGetOperationProgress,
    handleOpenDebugLogs,
} from '@/core/vscode/operationProgress';
import { handleAnswerOperationPrompt } from '@/core/vscode/operationPrompt';
import { handleReplaceLocalChanges } from '@/features/updates/handlers/localCopyReplaceHandler';
import {
    handleApplyUpdates,
    handleCheckUpdateRows,
    handleFixUpdateWithAi,
    handleRecheckUpdates,
} from '@/features/updates/handlers/updatesModalHandlers';
import { handleTakeUpdatesRequest } from '@/features/updates/handlers/updatesModalRequest';
import { defineHandlers } from '@/types/handlers';

/**
 * Projects list feature handler map
 * Maps message types to handler functions for the Projects List view
 *
 * Replaces ProjectsListHandlerRegistry class with simple object literal.
 */
export const projectsListHandlers = defineHandlers({
    // Project loading handlers
    getProjects: handleGetProjects,

    // Project selection handler
    selectProject: handleSelectProject,

    // Project creation handler
    createProject: handleCreateProject,

    // Settings import/export/copy handlers
    importFromFile: handleImportFromFile,
    copyFromExisting: handleCopyFromExisting,
    exportProject: handleExportProject,

    // Reset and Delete, one project's or the selected ones': the questions' rows, then the run.
    prepareProjectsBatch: handlePrepareProjectsBatch,
    runProjectsBatch: handleRunProjectsBatch,
    // A screen opened by the project dashboard's Delete asks, once mounted, which project's
    // Delete window to open (step-05 S4).

    // Demo control handlers
    startDemo: handleStartDemo,
    stopDemo: handleStopDemo,
    openBrowser: handleOpenBrowser,
    openLiveSite: handleOpenLiveSite,
    openDaLive: handleOpenDaLive,
    openAdminPanel: handleOpenAdminPanel,

    // Project edit handler
    editProject: handleEditProject,

    // Project rename handler
    renameProject: handleRenameProject,

    // Utility handlers (help, settings)
    openHelp: handleOpenHelp,
    openSettings: handleOpenSettings,

    // View mode override (session persistence)
    setViewModeOverride: handleSetViewModeOverride,



    // Open AI surface for a specific project (E3)
    openAi: handleOpenAiForProject,

    // Pin / unpin a project — pinned projects sort first on the dashboard
    setProjectPinned: handleSetProjectPinned,

    // The Updates modal (PL-80): the ticked rows of the check it was handed, applied.
    applyUpdates: handleApplyUpdates,
    // A screen opened by Check for Updates asks, once mounted, whether to show it.
    takeUpdatesRequest: handleTakeUpdatesRequest,
    // "Back to updates" after a run: Check for Updates again, for what is still waiting.
    recheckUpdates: handleRecheckUpdates,
    fixUpdateWithAi: handleFixUpdateWithAi,
    checkUpdateRows: handleCheckUpdateRows,
    // Replace Changed Files under an update whose local copy was left as it is (EDS-130).
    replaceLocalChanges: handleReplaceLocalChanges,

    // The progress modal a reset narrates into (PL-59): where a reopened modal
    // asks how far the run got, and how a closed one hands over to a
    // notification. Shared with every other screen that hosts the modal.
    getOperationProgress: handleGetOperationProgress,
    backgroundOperation: handleBackgroundOperation,
    // The SC answered a question the work was paused on — a sign-in that expired,
    // a prerequisite missing, a merge needing a decision (PL-59, owner 2026-09-20).
    answerOperationPrompt: handleAnswerOperationPrompt,
    openDebugLogs: handleOpenDebugLogs,
    fixOperationWithAi: handleFixOperationWithAi,
});
