/**
 * What a PERSON reads when a mesh deploy does not finish (PL-59 phase 2).
 *
 * One wording for both places a person meets it: the palette command's pop-ups and the
 * progress modal's failure view. The agent's wording, which names its tools, stays
 * with the `deploy_mesh` handler.
 *
 * A failed deploy's `error` is our sentence for it (`meshDeploymentFailure`): the known cause, an
 * unreachable source's address included. The command's own output is in Debug Logs.
 *
 * @module features/mesh/services/meshDeployWording
 */

import type { DeployMeshHeadlessResult } from './deployMeshHeadless';
import { plain, type PlainText } from '@/core/utils/plainText';
import { MESH_NOT_DEPLOYED } from '@/features/mesh/utils/errorFormatter';

const PERMISSION_FALLBACK = plain(
    'Your account lacks Developer or System Admin role for this organization. API Mesh deployment requires App Builder access. Contact your administrator to restore access.',
);

/**
 * @param result - a deploy that did not succeed
 * @returns the sentence to show a person
 */
export function meshFailureForPerson(result: DeployMeshHeadlessResult): PlainText {
    switch (result.blockedBy) {
        case 'auth':
            return plain('Sign-in failed or was cancelled. Please try again.');
        case 'org':
            return plain('Still signed into the wrong Adobe organization. Close any other Adobe browser tab, then try again.');
        case 'no-mesh':
            return plain('This project does not have an API Mesh component.');
        case 'permission':
            return result.error ?? PERMISSION_FALLBACK;
        default:
            return result.error ?? MESH_NOT_DEPLOYED;
    }
}
