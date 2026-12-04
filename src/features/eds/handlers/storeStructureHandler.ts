/**
 * Store Structure Handler
 *
 * Handles the `get-store-structure` message: the headless entry behind the
 * `get_store_structure` MCP tool. Resolves the current project and runs the
 * shared {@link readStoreStructure} core, returning the websites / store groups
 * / store views the Commerce backend actually has, plus whether the scope the
 * project is configured for resolves against them.
 *
 * The wizard's `discover-store-structure` handler answers the same question for
 * a form the user is still filling in, and reports through `sendMessage`. This
 * one is panel-free and returns its result directly, so an agent can call it.
 */

import { ensureAdobeIOAuth } from '@/core/auth/adobeAuthGuard';
import { plain, type PlainText } from '@/core/utils/plainText';
import { readStoreStructure } from '@/features/eds/services/storeStructureReader';
import { ErrorCode } from '@/types/errorCodes';
import type { MessageHandler } from '@/types/handlers';

/** A failed read as an answer: its sentence, and the raw words behind it for an agent. */
function notRead(failed: { error: PlainText; agentDetail?: string }) {
    const { error, agentDetail } = failed;
    return { success: false, error, ...(agentDetail ? { agentDetail } : {}) };
}

/**
 * Handle 'get-store-structure' — read the current project's Commerce store
 * hierarchy and check its configured scope against it.
 *
 * ACCS projects need an IMS token. Rather than deriving the backend type twice,
 * the read is attempted first and only the `authRequired` signal triggers
 * sign-in — so PaaS projects never see an Adobe prompt.
 */
export const handleGetStoreStructure: MessageHandler = async (context) => {
    const project = await context.stateManager.getCurrentProject();
    if (!project) {
        return { success: false, error: plain('No project found'), code: ErrorCode.PROJECT_NOT_FOUND };
    }

    // `secrets` on BOTH attempts: without it the PaaS branch is config-only, and a
    // project whose admin password has migrated reports "no credentials saved"
    // while the value sits one lookup away.
    const secrets = context.context?.secrets;
    const firstAttempt = await readStoreStructure(project, { ...(secrets ? { secrets } : {}) });
    if (firstAttempt.success) {
        return { success: true, data: firstAttempt.data };
    }
    if (!firstAttempt.authRequired) {
        return notRead(firstAttempt);
    }

    if (!context.authManager) {
        return {
            success: false,
            error: plain('Adobe sign-in required to read store structure.'),
            code: ErrorCode.AUTH_REQUIRED,
        };
    }

    const authResult = await ensureAdobeIOAuth({
        authManager: context.authManager,
        logger: context.logger,
        logPrefix: '[Store Structure]',
        projectContext: {
            organization: project.adobe?.organization,
            projectId: project.adobe?.projectId,
            workspace: project.adobe?.workspace,
        },
        warningMessage: plain('Adobe sign-in required to read store structure.'),
    });
    if (!authResult.authenticated) {
        return {
            success: false,
            error: plain('Adobe sign-in required to read store structure.'),
            code: ErrorCode.AUTH_REQUIRED,
        };
    }

    const inspection = await context.authManager.getTokenManager().inspectToken();
    if (!inspection.token) {
        return {
            success: false,
            error: plain('Adobe sign-in succeeded but no IMS token was available.'),
            code: ErrorCode.AUTH_REQUIRED,
        };
    }

    const retry = await readStoreStructure(project, {
        imsToken: inspection.token,
        ...(secrets ? { secrets } : {}),
    });
    if (retry.success) {
        return { success: true, data: retry.data };
    }
    return { ...notRead(retry), code: retry.authRequired ? ErrorCode.AUTH_REQUIRED : undefined };
};
