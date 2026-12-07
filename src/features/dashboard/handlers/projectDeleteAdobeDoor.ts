/**
 * The Adobe side of a project delete, as the delete is handed it (AB-87): the Integrations
 * screen's own Remove (`removeWithCleanup`) and the App Builder guard chain (`runGuards`), built
 * here because both are handler-layer, and handed into `runProjectDelete` by its two doors, the
 * batch window's handler and the agent's `delete_project`. One removal path, two doors.
 *
 * @module features/dashboard/handlers/projectDeleteAdobeDoor
 */

import { runGuards } from './appBuilderComponentGuards';
import { removeWithCleanup } from './appBuilderComponentRemove';
import { ServiceLocator } from '@/core/di/serviceLocator';
import type { AdobeRemovalDoor } from '@/features/projects-dashboard/services/adobeDeploymentRemoval';
import type { HandlerContext } from '@/types/handlers';

/**
 * The removal and its guards, for a delete run with `context` (the batch's non-switching state
 * manager, or the agent's headless context).
 *
 * @param context - the handler context the delete runs with
 * @returns the door `runProjectDelete` removes through
 */
export function projectDeleteAdobeDoor(context: HandlerContext): AdobeRemovalDoor {
    return {
        isSignedIn: () => ServiceLocator.getAuthenticationService().isAuthenticated(),
        guard: (project) => runGuards(context, project),
        remove: (project, id, report, { storefrontGoing }) =>
            removeWithCleanup(context, project, id, report, { projectGoing: true, storefrontGoing }),
    };
}
