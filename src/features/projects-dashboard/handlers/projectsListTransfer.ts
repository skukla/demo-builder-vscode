/**
 * Projects list: import a project from a file, copy one on this computer, export
 * one — each delegated to settingsTransferService (or the demo-bundle import).
 * Split from `dashboardHandlers.ts` by job (EDS-8, 2026-10-05), which re-exports
 * every handler.
 *
 * @module features/projects-dashboard/handlers/projectsListTransfer
 */

import { PROJECT_NOT_FOUND } from '@/core/handlers/projectCommandHelper';
import { notYetPlain, plain } from '@/core/utils/plainText';
import { validateProjectPath } from '@/core/validation/PathSafetyValidator';
import { narrateOutcomeToModal, progressSurfaceOf, pushOperationProgress } from '@/core/vscode/operationProgress';
import { withModalAsking } from '@/core/vscode/operationPrompt';
import { offerToShareBeforeExport } from '@/features/data-installer/handlers/privatePackPrompt';
import { importDemoBundle } from '@/features/eds/handlers/importStorefrontZipHandler';
import {
    copySettingsFromProject,
    exportProjectSettings,
    importSettingsFromUri,
    pickImportFile,
} from '@/features/projects-dashboard/services/settingsTransferService';
import type { MessageHandler, HandlerContext, HandlerResponse } from '@/types/handlers';

/** What the projects list sends when it starts an import in its progress window. */
export interface ImportFromFilePayload {
    id?: string;
    progress?: 'modal';
}

/**
 * Import a settings file or a demo bundle. From the projects list it runs in that screen's progress
 * window (walk F241, owner: "I get nothing"): the list had sent Import and never read the answer, so
 * a refusal reached Debug Logs only, and a bundle's repository and upload showed no progress. Each
 * step now goes to the window, a refusal ends it with the reason, and a dismissed picker ends
 * nothing (`cancelled`).
 */
export const handleImportFromFile: MessageHandler<ImportFromFilePayload> = narrateOutcomeToModal(
    async (context, payload) => {
        const picked = await pickImportFile(context);
        if (!picked) return { success: true, data: { success: false, error: 'cancelled' }, cancelled: true };
        const id = progressSurfaceOf(payload) === 'modal' ? payload?.id : undefined;
        const report = (stage: string, step?: string): void => {
            if (id) void pushOperationProgress({ id, state: 'running', stage, ...(step ? { step } : {}) });
        };
        // A demo bundle (Export's "Send a file") or the plain settings file.
        const result = picked.fsPath.toLowerCase().endsWith('.zip')
            ? await importDemoBundle(context, picked.fsPath, report)
            : await importSettingsFromUri(context, picked);
        const answer = result.data as { success?: boolean; error?: string } | undefined;
        if (id && answer?.success === false) {
            const error =
                answer.error === undefined ? plain('The file could not be imported.') : notYetPlain(answer.error);
            return { success: false, error };
        }
        return result;
    },
    (payload) => payload?.id,
);

/** What the projects list sends when it starts a copy in its modal. */
export interface CopyFromExistingPayload {
    id?: string;
    progress?: 'modal';
}

/**
 * Copy settings from an existing project. From the projects list, which project
 * is asked in that screen's modal; otherwise a QuickPick asks.
 */
export const handleCopyFromExisting: MessageHandler<CopyFromExistingPayload> = narrateOutcomeToModal(
    async (context, payload) => {
        const id = payload?.id;
        if (progressSurfaceOf(payload) !== 'modal' || !id) return copySettingsFromProject(context);
        const result = await withModalAsking(id, () => copySettingsFromProject(context));
        // The modal ends on the OUTER answer, so a copy that could not read the
        // project's settings must say so there rather than end on a tick.
        const copied = result.data as { success?: boolean; error?: string } | undefined;
        if (copied?.success === false && copied.error !== 'cancelled') {
            return { success: false, error: copied.error === undefined ? undefined : notYetPlain(copied.error) };
        }
        return result;
    },
    (payload) => payload?.id,
);

/**
 * Export project settings to a file
 */
export const handleExportProject: MessageHandler<{ projectPath: string }> = async (
    context: HandlerContext,
    payload?: { projectPath: string },
): Promise<HandlerResponse> => {
    if (!payload?.projectPath) {
        return {
            success: false,
            error: plain('No project path provided'),
        };
    }

    try {
        validateProjectPath(payload.projectPath);
    } catch {
        return {
            success: false,
            error: plain('Invalid project path'),
        };
    }

    const project = await context.stateManager.loadProjectFromPath(payload.projectPath);
    if (!project) {
        return {
            success: false,
            error: PROJECT_NOT_FOUND,
        };
    }

    // The file names its pack by reference: a private one is offered for sharing first, once.
    await offerToShareBeforeExport(context, project);
    return exportProjectSettings(context, project);
};
