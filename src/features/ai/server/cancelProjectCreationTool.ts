/**
 * `cancel_project_creation` — stop a project creation that is running.
 *
 * The agent's half of the wizard's Cancel: it dispatches the same
 * `cancel-project-creation` handler, with the project's name, because an agent call
 * has no panel and a fresh context each time (PL-104 fix 14). Every creation, from the
 * wizard or from `create_project`, `create_project_from_file` or `copy_project`, runs
 * through `runCreation`, which registers its stop by project folder.
 *
 * Stopping lets the creation's running step finish, starts no further step, and then
 * runs its cleanup (the half-built project folder, and an API Mesh this creation made),
 * as the wizard's Cancel does (F274). An Edge Delivery creation's storefront setup holds
 * the same stop: stopped there, setup removes the repository and DA.live site it created
 * (F275, `storefrontSetupStop.ts`). A storefront whose setup finished stays.
 */

import { z } from 'zod';
import { CREATING_NAME, creatingName } from './creatingName';
import { asText } from './mcpToolResult';
import type { McpToolServer } from './mcpToolServer';
import { dispatchHandler } from '@/core/handlers/dispatchHandler';
import { projectCreationHandlers } from '@/features/project-creation/handlers/ProjectCreationHandlerRegistry';
import type { HandlerContext } from '@/types/handlers';

/**
 * Register `cancel_project_creation`.
 * @param server     the MCP tool server
 * @param ctxFactory builds a headless HandlerContext per call
 */
export function registerCancelProjectCreationTool(
    server: McpToolServer,
    ctxFactory: () => HandlerContext,
): void {
    server.registerTool(
        'cancel_project_creation',
        {
            needsAuth: false,
            annotations: { readOnlyHint: false, destructiveHint: false },
            title: 'Cancel Project Creation',
            description:
                "Stop a project creation that is running, by the project name: one this agent started with create_project, create_project_from_file or copy_project, or one the user started in the wizard. The step running finishes, then what the creation made is removed as the wizard's Cancel does: during storefront setup, the repository and DA.live site it created; after it, the half-built project, while the finished storefront stays. Requires confirm:true",
            inputSchema: {
                projectName: z.string().describe(CREATING_NAME),
                confirm: z
                    .boolean()
                    .optional()
                    .describe(
                        'Must be true: stops the creation and removes the half-built project',
                    ),
            },
        },
        async (args: { projectName?: string; confirm?: boolean }) => {
            const projectName = creatingName(args?.projectName);
            if (!projectName) return asText({ error: 'projectName is required.' });
            if (args?.confirm !== true) {
                return asText({
                    error: 'cancel_project_creation requires confirm:true: it stops the creation and removes the half-built project. Ask the user to confirm.',
                });
            }
            const res = await dispatchHandler(
                projectCreationHandlers,
                ctxFactory(),
                'cancel-project-creation',
                { projectName },
            );
            const { message } = (res.data ?? {}) as { message?: string };
            // Read as a failure by the window, which said "done" without it (AI-91).
            return asText({ stopped: res.success, message, ...(!res.success && { success: false }) }, res.error);
        },
    );
}
