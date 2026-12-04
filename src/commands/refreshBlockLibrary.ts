/**
 * RefreshBlockLibraryCommand
 *
 * Dashboard action (EDS-only) that rebuilds the DA.live block list from the
 * storefront's code and pages — for when blocks were added to or removed from the
 * repository outside the AI promote flow and the list needs to catch up. Pages
 * already in the list are kept.
 *
 * The command owns UX only — the progress notification and the success/error
 * toasts. The whole rebuild sequence (extract params → build services → run the
 * library-only pipeline → retry once on DA.live token expiry) lives in the
 * shared, UI-free `refreshBlockLibraryHeadless` core, which the
 * `refresh_block_library` MCP tool also calls.
 *
 * Runs in the extension host (uses vscode-coupled services), NOT the MCP server.
 */

import { NO_PROJECT_LOADED } from './commandRefusals';
import { BaseCommand } from '@/core/base/baseCommand';
import { reportStep } from '@/core/utils/operationStepChannel';
import { plain, plainLine } from '@/core/utils/plainText';
import {
    refreshBlockLibraryHeadless,
    type RefreshBlockLibraryHeadlessDeps,
    type RefreshBlockLibraryHeadlessResult,
} from '@/features/eds/services/refreshBlockLibraryHeadless';

export class RefreshBlockLibraryCommand extends BaseCommand {
    /**
     * Helix seam, forwarded to the headless core. Production leaves it undefined and
     * the core builds the real service.
     *
     * It lives on the COMMAND because the command is this path's composition root —
     * the core takes no other collaborator from here. Without it the suite had to
     * `jest.mock` the Helix module purely so a construction it never asserts on would
     * not run (ADR-016's wall).
     */
    public helixService?: RefreshBlockLibraryHeadlessDeps['helixService'];

    public async execute(): Promise<RefreshBlockLibraryHeadlessResult> {
        const project = await this.stateManager.getCurrentProject();
        if (!project) {
            await this.showWarning(NO_PROJECT_LOADED);
            return { success: false, error: NO_PROJECT_LOADED };
        }

        // Run the shared, UI-free rebuild core inside the progress notification.
        // Each message arrives with its step: the dashboard's progress modal shows
        // the step with the message under it; the notification, its one line, the
        // step (progress vocabulary slice 2, owner 2026-10-16). The result is
        // captured from the task (not withProgress's return) so it survives regardless.
        let result: RefreshBlockLibraryHeadlessResult = { success: false };
        await this.withProgress('Refreshing block library', async (progress) => {
            result = await refreshBlockLibraryHeadless({
                project,
                context: this.context,
                logger: this.logger,
                stateManager: this.stateManager,
                helixService: this.helixService,
                onStep: (stage, message) => {
                    if (!reportStep(stage, message)) progress.report({ message: stage });
                },
            });
        });

        if (result.success) {
            await this.showSuccessMessage('Block library refreshed.');
            return result;
        }
        // The user cancelled the mid-pipeline DA.live re-auth — no error toast.
        if (result.cancelled) {
            return result;
        }
        await this.showError(
            result.error
                ? plainLine`Failed to refresh block library: ${result.error}`
                : plain('Failed to refresh block library.'),
        );
        // ...and the same reason to whoever is watching a progress modal (PL-59).
        return result;
    }
}
