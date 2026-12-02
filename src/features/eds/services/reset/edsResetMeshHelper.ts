/**
 * EDS Reset — API Mesh Redeployment Helpers
 *
 * Isolated from edsResetService.ts to keep that file within the 500-line limit.
 * Handles Adobe I/O auth re-validation and API Mesh deployment as the final
 * optional step (step 12) of the EDS reset pipeline.
 *
 * @module features/eds/services/reset/edsResetMeshHelper
 */

import type { EdsResetResult } from './edsResetParams';
import { CommandExecutor } from '@/core/shell/commandExecutor';
import { buildOrgTargetFromProjectAdobe, withOrgContext, type OrgContextTarget } from '@/core/shell/orgContextEnv';
import { agentDetailOf } from '@/core/utils/failureSentence';
import { plain, PlainError, plainLine } from '@/core/utils/plainText';
import { RESET_STEP } from '@/core/utils/resetStages';
import type { AuthenticationService } from '@/features/authentication/services/authenticationService';
import { redeployError } from '@/features/lifecycle/services/projectResetMesh';
import { updateMeshState } from '@/features/mesh/services/meshDeployBaseline';
import { deployMeshCreateOrUpdate } from '@/features/mesh/services/meshRedeploy';
import { meshDeploymentFailure } from '@/features/mesh/utils/errorFormatter';
import type { Project } from '@/types/base';
import type { HandlerContext } from '@/types/handlers';
import { getMeshComponentInstance } from '@/types/typeGuards';

/** ADR-015: what the mesh-redeploy step needs, supplied by the reset caller. */
export interface MeshRedeployDeps {
    commandManager: CommandExecutor;
    authManager: AuthenticationService;
}

// ==========================================================
// Helpers
// ==========================================================

/**
 * Deploy the API Mesh and persist the resulting endpoint to project state.
 * Returns null on success, or a partial-success EdsResetResult on failure.
 */
async function deployMeshAndPersist(
    meshComponent: NonNullable<ReturnType<typeof getMeshComponentInstance>>,
    project: Project,
    repoOwner: string,
    repoName: string,
    context: HandlerContext,
    report: (step: number, message: string) => void,
    filesReset: number,
    contentCopied: number,
    deps: MeshRedeployDeps,
): Promise<EdsResetResult | null> {
    report(RESET_STEP.redeployingMesh, 'Redeploying the mesh');
    context.logger.info(`[EdsReset] Redeploying mesh for ${repoOwner}/${repoName}`);

    try {
        // Create-or-update from REMOTE truth — the shared rule lives in
        // deployMeshCreateOrUpdate (one copy, was three). Runs inside the
        // caller's withOrgContext wrapper, so the probe targets the project's
        // workspace. meshComponent.path is non-null: redeployApiMesh checked.
        const meshDeployResult = await deployMeshCreateOrUpdate(
            meshComponent.path as string,
            deps.commandManager,
            context.logger,
            (msg, sub) => report(RESET_STEP.redeployingMesh, sub || msg),
        );

        if (meshDeployResult.success && meshDeployResult.data?.endpoint) {
            await updateMeshState(project, meshDeployResult.data.endpoint);
            await context.stateManager.saveProject(project);
            context.logger.info(`[EdsReset] Mesh redeployed: ${meshDeployResult.data.endpoint}`);
            return null; // Success
        }

        const raw = meshDeployResult.error || 'Mesh deployment failed';
        throw meshDeployResult.said ? new PlainError(meshDeployResult.said, raw) : new Error(raw);
    } catch (meshError) {
        context.logger.error('[EdsReset] Mesh redeployment error', meshError as Error);
        return {
            success: true,
            filesReset,
            contentCopied,
            meshRedeployed: false,
            // The sentence the other reset says for the same failure; the CLI's words are in the log.
            error: redeployError(meshDeploymentFailure(meshError)),
            ...agentDetailOf(meshError),
            errorType: 'MESH_REDEPLOY_FAILED',
        };
    }
}

// ==========================================================
// Public API
// ==========================================================

/**
 * Step 12: Redeploy API Mesh.
 *
 * Re-validates Adobe I/O auth before setting CLI context — the token may have
 * expired during the ~2-minute reset pipeline. Returns a partial-success result
 * if mesh failed (reset already completed), or null on success/skip.
 */
export async function redeployApiMesh(
    project: Project,
    repoOwner: string,
    repoName: string,
    context: HandlerContext,
    report: (step: number, message: string) => void,
    filesReset: number,
    contentCopied: number,
    deps: MeshRedeployDeps,
): Promise<EdsResetResult | null> {
    const meshComponent = getMeshComponentInstance(project);
    if (!meshComponent?.path) {
        return null;
    }

    const authService = deps.authManager;

    report(RESET_STEP.redeployingMesh, 'Checking Adobe access');
    const { ensureProjectAdobeContext } = await import(
        '@/features/authentication/services/ensureProjectAdobeContext'
    );
    const preflight = await ensureProjectAdobeContext({
        authManager: authService,
        project,
        logger: context.logger,
        logPrefix: '[EdsReset]',
        warningMessage:
            plain('Your Adobe sign-in has expired. Sign in to redeploy the API Mesh.'),
    });

    if (!preflight.ready) {
        const reason =
            preflight.blockedBy === 'org'
                ? plain("the project's Adobe organization is not the one you're signed into")
                : plain('Adobe sign-in required');
        context.logger.warn(`[EdsReset] Mesh redeployment skipped before deploy: ${reason}`);
        return {
            success: true,
            filesReset,
            contentCopied,
            meshRedeployed: false,
            error: plainLine`Reset completed but mesh redeployment skipped: ${reason}`,
            errorType: 'MESH_REDEPLOY_FAILED',
        };
    }

    // Target the project's KNOWN org/project/workspace via per-invocation
    // AIO_CONSOLE_* env instead of mutating the shared `aio` global with
    // select* (which races concurrent processes). The shared builder enriches
    // org code/name from the cached org on an id match (less leaky than ID-only).
    const target: OrgContextTarget = buildOrgTargetFromProjectAdobe(
        project.adobe,
        authService.getCacheManager().getCachedOrganization(),
    );

    return withOrgContext(target, () =>
        deployMeshAndPersist(
            meshComponent,
            project,
            repoOwner,
            repoName,
            context,
            report,
            filesReset,
            contentCopied,
            deps,
        ),
    );
}
