/**
 * The project's signed Commerce client for a dashboard door, or the refusal in the SC's words.
 *
 * Shared by "Assign products", the attribute-set fix, the store preparation and the settings
 * change (`set_commerce_config`): each needs the sign-in, then Commerce, and each refuses the same
 * way when either is missing.
 *
 * @module features/dashboard/handlers/openProjectCommerce
 */

import { plainLine, type PlainText } from '@/core/utils/plainText';
import {
    openCommerce,
    type CommerceClient,
} from '@/features/project-creation/services/erpAssignProducts';
import type { Project } from '@/types/base';
import { ErrorCode } from '@/types/errorCodes';
import type { HandlerContext, HandlerResponse } from '@/types/handlers';

/**
 * Open the project's Commerce store. A refusal carries our sentence (`RestRefusal.shown`) on
 * screen and the agent's next step (`RestRefusal.refusal`) in `agentDetail`.
 *
 * @param project - the open project
 * @param verb - what the sign-in is needed for, in the refusal's words
 * @returns the client, or the answer to give
 */
export async function openProjectCommerce(
    context: HandlerContext,
    project: Project,
    verb: PlainText,
): Promise<{ commerce: CommerceClient } | { error: HandlerResponse }> {
    if (!context.authManager) {
        const error = plainLine`Adobe sign-in required to ${verb}.`;
        return { error: { success: false, error, code: ErrorCode.AUTH_REQUIRED } };
    }
    const commerce = await openCommerce(project, context.authManager, context.context?.secrets);
    if ('refusal' in commerce) {
        const { shown, refusal } = commerce;
        return {
            error: {
                success: false,
                error: shown,
                agentDetail: refusal,
                code: ErrorCode.CONFIG_INVALID,
            },
        };
    }
    return { commerce };
}
