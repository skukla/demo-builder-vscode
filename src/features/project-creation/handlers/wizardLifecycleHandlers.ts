/**
 * Lifecycle & Control Handlers
 *
 * Handles wizard lifecycle events:
 * - ready: Initial wizard ready event
 * - cancel: User cancels wizard
 * - cancel-project-creation: User cancels project creation
 */

import * as fsPromises from 'fs/promises';
import * as os from 'os';
import * as path from 'path';
import { stopCreation } from './creationStop';
import { creationPath } from './executorPreflight';
import { BaseWebviewCommand } from '@/core/base/baseWebviewCommand';
import { swapWebviewSurface } from '@/core/base/swapWebviewSurface';
import { openUrl } from '@/core/utils/browserUtils';
import { failureSentence } from '@/core/utils/failureSentence';
import { plain } from '@/core/utils/plainText';
import { validateURL } from '@/core/validation/URLValidator';
import { showPlainError } from '@/core/vscode/plainNotice';
import { WIZARD_WEBVIEW_ID } from '@/features/project-creation/wizardWebviewId';
import { ErrorCode } from '@/types/errorCodes';
import { defineHandlers, HandlerContext } from '@/types/handlers';
import { SimpleResult, DataResult } from '@/types/results';
import { toError } from '@/types/typeGuards';
import type { DashboardOpenOptions } from '@/types/webviewPayloads';

/**
 * ready - Initial wizard ready event
 *
 * Called when the wizard webview is fully loaded and ready. An acknowledgement
 * only: the init message is sent by BaseWebviewCommand with getInitialData(),
 * and the wizard requests the component registry itself (`get-components-data`).
 */
export async function handleReady(context: HandlerContext): Promise<SimpleResult> {
    context.logger.debug('Wizard webview ready');

    return { success: true };
}

/**
 * cancel - User cancels wizard
 *
 * Disposes the wizard panel and navigates back to the projects list.
 * Note: Navigation to projects list is handled by wizard's dispose() method
 * to avoid double-navigation race condition.
 */
export async function handleCancel(context: HandlerContext): Promise<SimpleResult> {
    context.logger.info('Wizard cancelled by user');
    // Disposing the panel triggers wizard's dispose() method which navigates to projects list
    context.panel?.dispose();

    return { success: true };
}

/**
 * cancel-project-creation - stop a running project creation
 *
 * With no payload, the wizard's Cancel: aborts the creation this panel started. With a
 * project name, stops that project's creation whichever door started it; this is how
 * `cancel_project_creation` reaches a run, since an agent call has no panel and a fresh
 * context each time (PL-104 fix 14).
 *
 * @param context - the handler context
 * @param payload - optional: the project whose creation to stop
 * @returns whether a creation was stopped, and a message saying so
 */
export async function handleCancelProjectCreation(
    context: HandlerContext,
    payload?: { projectName?: string },
): Promise<DataResult<{ message: string }>> {
    const projectName = typeof payload?.projectName === 'string' ? payload.projectName.trim() : '';
    if (projectName) return cancelCreationByName(context, projectName);
    if (context.sharedState.projectCreationAbortController) {
        context.logger.debug('[Project Creation] Cancellation requested by user');
        context.sharedState.projectCreationAbortController.abort();
        const message = 'Stopping project creation after the current step';
        return { success: true, data: { message } };
    }
    return { success: false, data: { message: 'No active project creation to cancel' }, code: ErrorCode.PROJECT_NOT_FOUND };
}

/** Stop the creation of the named project, from any door's context. */
function cancelCreationByName(
    context: HandlerContext,
    projectName: string,
): DataResult<{ message: string }> {
    if (stopCreation(creationPath({ projectName }))) {
        context.logger.info(`[Project Creation] Creation of "${projectName}" stopped on request`);
        // The run stops at its next step boundary, then cleans up (F274).
        const message =
            `Stopping the creation of "${projectName}" after its current step. ` +
            'What it made is then removed.';
        return { success: true, data: { message } };
    }
    return {
        success: false,
        data: { message: `No creation of "${projectName}" is running.` },
        code: ErrorCode.PROJECT_NOT_FOUND,
    };
}



/**
 * openProject - Returns to the projects list after wizard completion
 *
 * Called after project creation/edit completes. Disposes the wizard panel
 * and returns the user to the projects dashboard.
 */
export async function handleOpenProject(context: HandlerContext): Promise<SimpleResult> {
    context.logger.info('[Project Creation] openProject message received');

    try {
        const project = await context.stateManager.getCurrentProject();
        if (!project?.path) {
            context.logger.error('[Project Creation] No project found or path missing');
            throw new Error('Project not found');
        }

        // Set flag to reopen dashboard after panel disposal
        try {
            const demoBuilderDir = path.join(os.homedir(), '.demo-builder');
            await fsPromises.mkdir(demoBuilderDir, { recursive: true });

            const flagFile = path.join(demoBuilderDir, '.open-dashboard-after-restart');
            await fsPromises.writeFile(flagFile, JSON.stringify({
                projectName: project.name,
                projectPath: project.path,
                timestamp: Date.now(),
            }), 'utf8');
        } catch (flagError) {
            context.logger.warn('[Project Creation] Could not set reopen flag', toError(flagError).message);
        }

        // Close any existing Projects List webview before reopening
        BaseWebviewCommand.disposePanel('demoBuilder.projectsList');

        // Dispose the wizard panel — triggers projects list to reopen
        context.panel?.dispose();
    } catch (error) {
        context.logger.error('[Project Creation] Error returning to projects', error as Error);
        showPlainError(plain('Failed to return to projects list.'));
    }

    return { success: true };
}


/**
 * backToProject - Edit's last button: back to the project it came from.
 *
 * Edit opens from the project's dashboard, so finishing it replaces the wizard with
 * that dashboard rather than the projects list Create ends on (owner, 2026-10-17).
 */
export async function handleBackToProject(_context: HandlerContext): Promise<SimpleResult> {
    await swapWebviewSurface(WIZARD_WEBVIEW_ID, 'demoBuilder.showProjectDashboard');
    return { success: true };
}

/**
 * finishSetup - the end screen's Finish Setup (PL-101): the new project's dashboard, opening on
 * its Finish Setup guide. Beside View Projects, never in its place (owner, 2026-11-17).
 */
export async function handleFinishSetup(_context: HandlerContext): Promise<SimpleResult> {
    const options: DashboardOpenOptions = { openFinishSetup: true };
    await swapWebviewSurface(WIZARD_WEBVIEW_ID, {
        id: 'demoBuilder.showProjectDashboard',
        args: [options],
    });
    return { success: true };
}

/**
 * log - Handles logging messages from webview
 *
 * Routes log messages from the webview to the appropriate logger.
 */
export async function handleLog(
    context: HandlerContext,
    payload: { level: string; message: string },
): Promise<SimpleResult> {
    const { level, message } = payload;
    switch (level) {
        case 'error':
            context.logger.error(`[Webview] ${message}`);
            break;
        case 'warn':
            context.logger.warn(`[Webview] ${message}`);
            break;
        default:
            // 'debug', 'info' and anything unrecognised all land here.
            context.logger.debug(`[Webview] ${message}`);
    }
    return { success: true };
}



/**
 * openExternal - Open a URL in the system browser
 *
 * Opens the provided URL in the user's default browser.
 * Used for opening help pages, documentation, or setup pages.
 * Supports data URLs by writing to a temp file first.
 */
export async function handleOpenExternal(
    context: HandlerContext,
    payload?: { url: string },
): Promise<SimpleResult> {
    context.logger.info('[OpenExternal] Handler called');

    const { url } = payload || {};

    if (!url) {
        context.logger.warn('[OpenExternal] No URL provided');
        return { success: false, error: plain('URL is required') };
    }

    try {
        if (!url.startsWith('data:')) {
            // Regular URL - validate to prevent open redirect/malicious URL attacks
            // SECURITY: Validates protocol and prevents SSRF to private networks
            try {
                validateURL(url);
            } catch (validationError) {
                context.logger.error('[OpenExternal] URL validation failed', validationError as Error);
                return { success: false, error: plain('Invalid or unsafe URL') };
            }
        }

        context.logger.info('[OpenExternal] Opening URL');
        await openUrl(url, 'demo-builder-setup.html');

        context.logger.info('[OpenExternal] Successfully opened');
        return { success: true };
    } catch (error) {
        context.logger.error('[OpenExternal] Failed to open URL', error as Error);
        return { success: false, error: failureSentence(plain('The page could not be opened'), error) };
    }
}

// ============================================================================
// Handler Map Export (Step 3: Handler Registry Simplification)
// ============================================================================


/**
 * Lifecycle feature handler map
 * Maps message types to handler functions for wizard lifecycle operations
 *
 * Replaces LifecycleHandlerRegistry class with simple object literal.
 */
export const lifecycleHandlers = defineHandlers({
    // Core lifecycle handlers
    'ready': handleReady,
    'cancel': handleCancel,

    // Cancellation handlers
    'cancel-project-creation': handleCancelProjectCreation,

    // Project actions
    'openProject': handleOpenProject,
    'backToProject': handleBackToProject,
    'finishSetup': handleFinishSetup,

    // Utilities
    'log': handleLog,
    'openExternal': handleOpenExternal,
});
