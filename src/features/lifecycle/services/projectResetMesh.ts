/**
 * The mesh leg of a headless project reset: its last two steps, the access check and
 * the redeploy (`projectResetSteps`, which numbers them).
 *
 * Split out of `projectResetService.ts` on 2026-10-03, when the reset gained a
 * headless core for the `reset_project` agent tool and the service grew past its
 * size limit. Both doors — the SC's Reset button and the agent tool — reach this
 * through that core; nothing else calls it.
 *
 * @module features/lifecycle/services/projectResetMesh
 */

import type { CommandExecutor } from '@/core/shell/commandExecutor';
import { buildOrgTargetFromProjectAdobe, withOrgContext, type OrgContextTarget } from '@/core/shell/orgContextEnv';
import { OPERATION_STAGES } from '@/core/utils/operationStages';
import { notYetPlain, PlainError, plain, plainLine, plainName, plainOf, type PlainText } from '@/core/utils/plainText';
import { showPlainWarning } from '@/core/vscode/plainNotice';
import type { ReportStage } from '@/core/vscode/withOperationProgress';
import type { AuthenticationService } from '@/features/authentication/services/authenticationService';
import { meshDeploymentFailure } from '@/features/mesh/utils/errorFormatter';
import type { Project } from '@/types/base';
import type { HandlerContext, HandlerResponse } from '@/types/handlers';

// ==========================================================
// Mesh Redeployment
// ==========================================================

/*
 * What the SC reads when the reset finished and the mesh redeploy did not: the deploy's own
 * sentence (a known cause, else "Couldn't deploy the API Mesh."), with the CLI's words in the log.
 * An unreachable source's line stays word for word and unmarked, as the dashboard's deploy shows
 * it, address included (PL-124 slice 2c). `failure` is `meshDeploymentFailure`'s answer.
 */

/** The notification for a reset whose mesh redeploy failed. */
function redeployWarning(projectName: string, failure: Error): PlainText {
    const said = plainOf(failure);
    if (said) {
        return plainLine`"${plainName(projectName)}" reset successfully, but mesh redeployment failed: ${said} You can redeploy manually from the dashboard.`;
    }
    // The unreachable-source line ends in its own full stop (`unreachableSource`).
    return plainLine`"${plainName(projectName)}" reset successfully, but mesh redeployment failed: ${notYetPlain(failure.message)} You can redeploy manually from the dashboard.`;
}

/** The reset answer's `error` when its mesh redeploy failed; the storefront reset says the same. */
export function redeployError(failure: Error): PlainText {
    const said = plainOf(failure);
    if (said) return plainLine`Reset completed but mesh redeployment failed: ${said}`;
    return plainLine`Reset completed but mesh redeployment failed: ${notYetPlain(failure.message)}`;
}

/**
 * Ensure Adobe auth AND the correct org context before redeploying the mesh.
 * Uses the shared existing-project pre-flight so this flow can't drift from the
 * dashboard deploy command (auth-expiry → Sign In; wrong org → Switch IMS Org).
 */
async function ensureAdobeContext(
    project: Project,
    context: HandlerContext,
    logPrefix: string,
    authService: AuthenticationService,
): Promise<boolean> {

    const { ensureProjectAdobeContext } = await import(
        '@/features/authentication/services/ensureProjectAdobeContext'
    );
    const result = await ensureProjectAdobeContext({
        authManager: authService,
        project,
        logger: context.logger,
        logPrefix,
        warningMessage:
            plain('Your Adobe sign-in has expired. Sign in to redeploy the API Mesh, or skip to finish without redeploying.'),
    });

    return result.ready;
}

/**
 * Build the org-context target for the project's KNOWN org/project/workspace via
 * the shared builder (enriches org code/name from the cached org only on an id
 * match). Targets per-invocation env instead of mutating the global.
 */
async function buildProjectOrgTarget(
    project: Project,
    authService: AuthenticationService,
): Promise<OrgContextTarget> {
    const cachedOrg = authService.getCacheManager().getCachedOrganization();
    return buildOrgTargetFromProjectAdobe(project.adobe, cachedOrg);
}

/** Deploy the mesh under org-context targeting and persist the endpoint. */
async function runTargetedMeshDeploy(
    project: Project,
    meshPath: string,
    context: HandlerContext,
    logPrefix: string,
    report: ReportStage,
    commandManager: CommandExecutor,
): Promise<{ redeployed: boolean; earlyReturn?: HandlerResponse }> {
    report(OPERATION_STAGES.redeployingMesh.label);
    context.logger.info(`${logPrefix} Redeploying mesh`);

    try {
        // Create-or-update from REMOTE truth — the shared rule lives in
        // deployMeshCreateOrUpdate (one copy, was three).
        const { deployMeshCreateOrUpdate } = await import('@/features/mesh/services/meshRedeploy');
        const meshResult = await deployMeshCreateOrUpdate(
            meshPath,
            commandManager,
            context.logger,
            (stage, step) => report(OPERATION_STAGES.redeployingMesh.label, step || stage),
        );

        if (meshResult.success && meshResult.data?.endpoint) {
            const { updateMeshState } = await import('@/features/mesh/services/meshDeployBaseline');
            await updateMeshState(project, meshResult.data.endpoint);
            context.logger.info(`${logPrefix} Mesh redeployed: ${meshResult.data.endpoint}`);
            return { redeployed: true };
        }
        // The deploy's own sentence travels on, when it said one (`said`, slice 2c).
        if (meshResult.said) throw new PlainError(meshResult.said, meshResult.error ?? meshResult.said);
        throw new Error(meshResult.error || 'Mesh deployment failed');
    } catch (meshError) {
        // The CLI's own words reach the log here; the SC reads ours.
        context.logger.error(`${logPrefix} Mesh redeployment failed`, meshError as Error);
        project.status = 'ready';
        await context.stateManager.saveProject(project);

        const failure = meshDeploymentFailure(meshError);
        void showPlainWarning(redeployWarning(project.name, failure));

        return {
            redeployed: false,
            earlyReturn: { success: true, error: redeployError(failure) },
        };
    }
}

/** Handle mesh redeployment during project reset */
export async function handleMeshRedeployment(
    project: Project,
    context: HandlerContext,
    logPrefix: string,
    report: ReportStage,
    commandManager: CommandExecutor,
    authService: AuthenticationService,
): Promise<{ redeployed: boolean; earlyReturn?: HandlerResponse } | null> {
    const { getMeshComponentInstance } = await import('@/types/typeGuards');
    const meshComponent = getMeshComponentInstance(project);

    if (!meshComponent?.path) return null;

    // Its own step, as Reset's sign-in checks are, with what it checks under it.
    report(OPERATION_STAGES.checkingRequirements.label, 'Your Adobe sign-in and organization');
    const ready = await ensureAdobeContext(project, context, logPrefix, authService);

    if (!ready) {
        context.logger.info(`${logPrefix} Adobe context unavailable, skipping mesh redeploy`);
        return { redeployed: false };
    }

    // Target the project's KNOWN org/project/workspace via per-invocation env
    // instead of mutating the shared `aio` global with select* (racey).
    const target = await buildProjectOrgTarget(project, authService);
    return withOrgContext(target, () =>
        runTargetedMeshDeploy(
            project,
            meshComponent.path as string,
            context,
            logPrefix,
            report,
            commandManager,
        ),
    );
}
