/**
 * Start, stop and restart a project's demo, for the dashboard's tile and the agent's tools.
 *
 * Each answers whether it did. The commands tell the SC what went wrong and their caller nothing, so
 * every call answered "done", a start that crashed included (AI-91). The project's status can't say it
 * alone: it is read from whether the demo's terminal is open, which it is after a crash. So the port is
 * asked too.
 *
 * @module features/dashboard/handlers/demoLifecycleHandlers
 */

import { sendDemoStatusUpdate } from './meshStatusHelpers';
import { ServiceLocator } from '@/core/di/serviceLocator';
import { executeCommandForWorkingProject } from '@/core/handlers/projectCommandHelper';
import { plain, plainLine, type PlainText } from '@/core/utils/plainText';
import { TIMEOUTS } from '@/core/utils/timeoutConfig';
import { surfaceShowsItself } from '@/core/vscode/surfaceShowsItself';
import type { Project } from '@/types/base';
import { ErrorCode } from '@/types/errorCodes';
import {
    defineHandlers,
    type HandlerContext,
    type HandlerResponse,
    type MessageHandler,
} from '@/types/handlers';
import { getProjectFrontendPort, isEdsProject } from '@/types/typeGuards';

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
function refuseLifecycleOnEds(project: Project, verb: PlainText): HandlerResponse | undefined {
    if (!isEdsProject(project)) return undefined;
    return {
        success: false,
        error: plainLine`EDS storefronts have no local server to ${verb}: they are served from the Edge Delivery CDN.`,
        // Tool names are an agent's words, never the screen's (PL-124 slice 5).
        agentDetail:
            'Use get_project_urls for the live and preview URLs, open_url to view the site, or sync_storefront / republish to push changes.',
    };
}

/** Is something listening on the project's port? The start command records the port it used. */
async function portInUse(project: Project): Promise<boolean> {
    const port = getProjectFrontendPort(project);
    return port !== undefined && !(await ServiceLocator.getCommandExecutor().isPortAvailable(port));
}

/** The demo's terminal is open and its port answers: one without the other is not a demo. */
const isUp = async (project: Project): Promise<boolean> =>
    project.status === 'running' && portInUse(project);

/**
 * Run one of the commands, and answer whether it did.
 *
 * @param context - the handler's context; its stateManager answers for the working project
 * @param verb - what was asked for, for the sentence
 * @param commandId - the command
 * @param landed - asked of the project after it, and its status before
 */
async function runLifecycle(
    context: HandlerContext,
    verb: PlainText,
    commandId: string,
    landed: (after: Project, before: Project['status']) => Promise<boolean>,
): Promise<HandlerResponse> {
    const project = await context.stateManager.getCurrentProject();
    if (!project) {
        return {
            success: false,
            error: plain('No project is open.'),
            code: ErrorCode.PROJECT_NOT_FOUND,
        };
    }
    const refusal = refuseLifecycleOnEds(project, verb);
    if (refusal) return refusal;
    const before = project.status;
    // The tile already shows the transition: the command's own notification
    // would be a second, slower copy of it (PL-59 R5).
    await surfaceShowsItself(async () => {
        await executeCommandForWorkingProject(context, commandId);
    });
    // Update demo status only (don't re-check mesh)
    setTimeout(() => sendDemoStatusUpdate(context), TIMEOUTS.DEMO_STATUS_UPDATE_DELAY);
    const after = (await context.stateManager.getCurrentProject()) ?? project;
    if (await landed(after, before)) return { success: true };
    return { success: false, error: plainLine`The demo did not ${verb}.` };
}

/** Handle 'startDemo' message - Start demo server */
export const handleStartDemo: MessageHandler = (context) =>
    runLifecycle(context, plain('start'), 'demoBuilder.startDemo', isUp);

/**
 * Handle 'stopDemo' message - Stop demo server. One that was not up has nothing to stop, whatever else
 * is on its port.
 */
export const handleStopDemo: MessageHandler = (context) =>
    runLifecycle(
        context,
        plain('stop'),
        'demoBuilder.stopDemo',
        async (after, before) => before !== 'running' || !(await portInUse(after)),
    );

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
export const handleRestartDemo: MessageHandler = (context) =>
    runLifecycle(context, plain('restart'), 'demoBuilder.restartDemo', isUp);

/** The demo's messages, part of the dashboard's map. */
export const demoLifecycleHandlers = defineHandlers({
    startDemo: handleStartDemo,
    stopDemo: handleStopDemo,
    restartDemo: handleRestartDemo,
});
