/**
 * Refresh Block Library Handler
 *
 * Handles the `refresh-block-library` message: the headless entry behind the
 * `refresh_block_library` MCP tool. Resolves the current project and runs the
 * shared {@link refreshBlockLibraryHeadless} core with NO UI callbacks, then
 * returns the ACTUAL rebuild result (not merely "dispatched"). The dashboard
 * kebab goes through `RefreshBlockLibraryCommand` (same core, with progress
 * notification + toasts) — this is the agent-facing path.
 */

import { stepPhaseReporter } from '@/core/utils/agentPhaseChannel';
import { plain } from '@/core/utils/plainText';
import { refreshBlockLibraryHeadless } from '@/features/eds/services/refreshBlockLibraryHeadless';
import { ErrorCode } from '@/types/errorCodes';
import type { MessageHandler } from '@/types/handlers';
import { isEdsProject } from '@/types/typeGuards';

/**
 * Handle 'refresh-block-library' — rebuild the current EDS project's DA.live
 * block list from the storefront's code and pages (`buildStorefrontBlockLibrary`).
 */
export const handleRefreshBlockLibraryHeadless: MessageHandler = async (context) => {
    const project = await context.stateManager.getCurrentProject();
    if (!project) {
        return { success: false, error: plain('No project loaded'), code: ErrorCode.PROJECT_NOT_FOUND };
    }
    if (!isEdsProject(project)) {
        return {
            success: false,
            error: plain('Block library refresh applies to EDS projects only'),
            code: ErrorCode.INVALID_OPERATION,
        };
    }

    const result = await refreshBlockLibraryHeadless({
        project,
        context: context.context,
        logger: context.logger,
        stateManager: context.stateManager,
        // Each step by its table name, for an agent's notification and chat
        // (a no-op outside an agent call), as every other flow names it.
        onStep: stepPhaseReporter(),
    });

    if (result.success) {
        return { success: true, data: { libraryPaths: result.libraryPaths ?? [] } };
    }
    return {
        success: false,
        error: result.error ?? plain('Block library refresh failed'),
        ...(result.agentDetail ? { agentDetail: result.agentDetail } : {}),
    };
};
