/**
 * MeshSetupService
 *
 * Handles API Mesh configuration and deployment during project creation.
 * Phase 3: Generate mesh .env + Deploy to Adobe I/O (or link existing mesh)
 *
 * Supports retry on failure with user interaction via meshPhase progress state.
 */

import { ProgressTracker } from '../handlers/shared';
import type { CommandExecutor } from '@/core/shell/commandExecutor';
import { demoBuilderNode } from '@/core/shell/demoBuilderNode';
import { OPERATION_STAGES as S } from '@/core/utils/operationStages';
import { PlainError, plain, plainOf } from '@/core/utils/plainText';
import { jobLine } from '@/core/utils/storefrontJobs';
import { TIMEOUTS } from '@/core/utils/timeoutConfig';
import type { AuthenticationService } from '@/features/authentication/services/authenticationService';
import { deployMeshComponent } from '@/features/mesh/services/meshDeployment';
import { extractAndParseJSON } from '@/features/mesh/utils/meshHelpers';
import { generateComponentEnvFile } from '@/features/project-creation/helpers/envFileGenerator';
import { ProjectSetupContext } from '@/features/project-creation/services/ProjectSetupContext';
import type { Project } from '@/types/base';
import type { TransformedComponentDefinition } from '@/types/components';
import type { Logger } from '@/types/logger';
import { getMeshComponentInstance, getMeshComponentId } from '@/types/typeGuards';
import type { MeshPhaseState } from '@/types/webview';

/** Maximum number of mesh deployment retry attempts */
const MAX_MESH_ATTEMPTS = 3;

/** User decision for mesh retry flow */
export type MeshUserDecision = 'retry' | 'cancel';

export interface MeshSetupContext {
    setupContext: ProjectSetupContext;
    meshDefinition?: TransformedComponentDefinition;
    progressTracker: ProgressTracker;
    onMeshCreated?: (workspace: string | undefined) => void;
    /** Send mesh phase state for UI display */
    onMeshPhaseUpdate?: (meshPhase: MeshPhaseState) => void;
    /** Wait for user decision on retry/cancel (resolves with 'retry' or 'cancel') */
    waitForMeshDecision?: () => Promise<MeshUserDecision>;
    /** ADR-015: collaborators supplied by the handler that starts mesh setup. */
    commandManager: CommandExecutor;
    authManager: AuthenticationService;
}

export interface MeshApiConfig {
    meshId?: string;
    endpoint?: string;
    meshStatus?: string;
    workspace?: string;
}

/**
 * Determine if we should configure an existing mesh (vs deploy new one)
 *
 * @param meshConfig - Mesh config from wizard (meshId, endpoint from workspace check)
 * @param existingEndpoint - Endpoint already set on component instance (if any)
 * @returns True if workspace has existing mesh that should be linked
 */
export function shouldConfigureExistingMesh(
    meshConfig: MeshApiConfig | undefined,
    existingEndpoint: string | undefined,
): boolean {
    const hasExistingMesh = Boolean(meshConfig?.meshId && meshConfig?.endpoint);
    const notAlreadyConfigured = !existingEndpoint; // Skip if endpoint already set
    return hasExistingMesh && notAlreadyConfigured;
}

/**
 * Fetch mesh info from Adobe I/O when deployment result is incomplete.
 */
async function fetchMeshInfoFromDescribe(
    logger: Logger,
    commandManager: CommandExecutor,
): Promise<{ meshId?: string; endpoint?: string }> {
    try {
        const describeResult = await commandManager.execute('aio api-mesh:describe', {
            timeout: TIMEOUTS.NORMAL,
            configureTelemetry: false,
            useNodeVersion: demoBuilderNode(),
            enhancePath: true,
        });

        if (describeResult.code === 0) {
            const meshData = extractAndParseJSON<{
                meshId?: string;
                mesh_id?: string;
                meshEndpoint?: string;
                endpoint?: string;
            }>(describeResult.stdout);

            if (meshData) {
                return {
                    meshId: meshData.meshId || meshData.mesh_id,
                    endpoint: meshData.meshEndpoint || meshData.endpoint,
                };
            }
        }
    } catch (_describeError) {
        logger.warn('[Project Creation] Could not fetch mesh info, continuing without it');
    }
    return {};
}

/**
 * Handle successful mesh deployment: resolve mesh info, update project state.
 */
async function handleMeshDeploySuccess(params: {
    meshDeployResult: { data?: { meshId?: string; endpoint?: string } };
    apiMeshConfig: MeshApiConfig | undefined;
    startTime: number;
    attempt: number;
    setupContext: ProjectSetupContext;
    project: Project;
    meshComponent: import('@/types/base').ComponentInstance;
    meshComponentId: string;
    onMeshCreated?: (workspace: string | undefined) => void;
    updateMeshPhase: (state: Partial<MeshPhaseState> & { status: MeshPhaseState['status'] }) => void;
    logger: Logger;
    /** ADR-015: passed down from the caller's MeshSetupContext. */
    commandManager: CommandExecutor;
}): Promise<void> {
    const {
        meshDeployResult, apiMeshConfig, startTime, attempt,
        setupContext, project, meshComponent, meshComponentId,
        onMeshCreated, updateMeshPhase, logger,
    } = params;

    const finalElapsed = Math.floor((Date.now() - startTime) / 1000);

    if (onMeshCreated) {
        onMeshCreated(setupContext.config.adobe?.workspace);
    }

    // Get mesh info - prefer from deployment result, fall back to wizard config
    let meshId = meshDeployResult.data?.meshId || apiMeshConfig?.meshId;
    let endpoint = meshDeployResult.data?.endpoint || apiMeshConfig?.endpoint;

    // If mesh info is incomplete, fetch it from Adobe I/O
    if (!meshId || !endpoint) {
        const describeInfo = await fetchMeshInfoFromDescribe(logger, params.commandManager);
        meshId = meshId || describeInfo.meshId;
        endpoint = endpoint || describeInfo.endpoint;
    }

    // Update component instance
    meshComponent.status = 'deployed';
    meshComponent.metadata = { meshId: meshId || '', meshStatus: 'deployed' };
    if (!project.componentInstances) {
        project.componentInstances = {};
    }
    project.componentInstances[meshComponentId] = meshComponent;

    updateMeshPhase({
        status: 'success',
        attempt,
        maxAttempts: MAX_MESH_ATTEMPTS,
        elapsedSeconds: finalElapsed,
        endpoint,
        message: 'Mesh deployed successfully',
    });

    await updateProjectMeshState(project, logger, endpoint);
    logger.info(`[Project Creation] Phase 3 complete: Mesh deployed${endpoint ? ' at ' + endpoint : ''}`);
}

/** Line 2 under creation's one mesh step: "Checking the mesh is live: Waiting for Adobe". */
function underDeploy(stage: string, step?: string): string {
    if (!step) return stage;
    return stage === S.deployingMesh.label ? step : jobLine(stage, step);
}

/**
 * Deploy a new mesh and update project state
 *
 * Supports retry on failure when onMeshPhaseUpdate and waitForMeshDecision are provided.
 * Shows mesh deployment progress UI and allows user to retry or cancel on failure.
 */
export async function deployNewMesh(
    context: MeshSetupContext,
    apiMeshConfig: MeshApiConfig | undefined,
): Promise<void> {
    const {
        setupContext,
        meshDefinition,
        progressTracker,
        onMeshCreated,
        onMeshPhaseUpdate,
        waitForMeshDecision,
    } = context;
    const { project, logger } = setupContext;
    const meshComponent = getMeshComponentInstance(project);
    const meshComponentId = getMeshComponentId(project);

    if (!meshComponent?.path || !meshDefinition || !meshComponentId) {
        return;
    }

    // Generate mesh .env BEFORE deployment (mesh needs commerce URLs from .env)
    progressTracker(S.deployingMesh.label, 70, S.generatingMeshConfig.label);
    logger.info('[Project Creation] Phase 3: Configuring and deploying API Mesh');

    await generateComponentEnvFile(
        meshComponent.path,
        meshComponentId,
        meshDefinition,
        setupContext,
    );
    logger.debug('[Project Creation] Mesh .env generated');

    // Bounded pre-deploy subscribe: ensure the API Mesh API (+ baseline) is
    // subscribed on the shared App Builder project BEFORE the first mesh deploy
    // of this brand-new project. Runs once (idempotent), before the retry loop.
    // Surfaced to the user: this is where the mesh's API access is provisioned
    // now that the Add-Integration modal defers all subscription to the build.
    progressTracker(S.deployingMesh.label, 72, S.subscribingApis.label);
    const { ensureMeshApiSubscribed } = await import(
        '@/features/app-builder/services/ensureMeshApiSubscribed'
    );
    await ensureMeshApiSubscribed({
        project,
        authService: context.authManager,
        logger,
    });

    // Helper to update mesh phase state
    const updateMeshPhase = (state: Partial<MeshPhaseState> & { status: MeshPhaseState['status'] }) => {
        if (onMeshPhaseUpdate) {
            onMeshPhaseUpdate({
                attempt: 1,
                maxAttempts: MAX_MESH_ATTEMPTS,
                elapsedSeconds: 0,
                ...state,
            });
        }
    };

    // Self-detect an existing mesh so a redeploy uses the update strategy.
    // The Create Project pre-flight no longer supplies meshId, so describe the
    // workspace mesh here (deployNewMesh already runs inside withOrgContext, so
    // describe is org-targeted). Without this, a workspace that already has a
    // mesh would wrongly `create` and fail.
    const { meshId: describedMeshId } = await fetchMeshInfoFromDescribe(
        logger,
        context.commandManager,
    );
    const existingMeshId = apiMeshConfig?.meshId ?? describedMeshId;

    // Retry loop for mesh deployment
    let attempt = 0;
    const startTime = Date.now();

    while (attempt < MAX_MESH_ATTEMPTS) {
        attempt++;
        const elapsedSeconds = Math.floor((Date.now() - startTime) / 1000);

        // Update progress and mesh phase
        progressTracker(S.deployingMesh.label, 75);
        updateMeshPhase({
            status: 'deploying',
            attempt,
            maxAttempts: MAX_MESH_ATTEMPTS,
            elapsedSeconds,
            message: 'Deploying mesh to Adobe I/O',
        });

        try {
            const meshDeployResult = await deployMeshComponent(
                meshComponent.path,
                context.commandManager,
                logger,
                (message: string, subMessage?: string) => {
                    const elapsed = Math.floor((Date.now() - startTime) / 1000);
                    progressTracker(S.deployingMesh.label, 80, underDeploy(message, subMessage));
                    updateMeshPhase({
                        status: 'verifying',
                        attempt,
                        maxAttempts: MAX_MESH_ATTEMPTS,
                        elapsedSeconds: elapsed,
                        message: subMessage || message,
                    });
                },
                existingMeshId,
            );

            if (meshDeployResult.success) {
                await handleMeshDeploySuccess({
                    commandManager: context.commandManager,
                    meshDeployResult, apiMeshConfig, startTime, attempt,
                    setupContext, project, meshComponent, meshComponentId,
                    // "Created" only when it was: an update of a mesh already in the
                    // workspace is not this creation's to delete if creation then fails.
                    // The wizard also guards this (meshExistedBeforeSession); the
                    // agent's create_project has no such check (2026-10-16).
                    onMeshCreated: existingMeshId ? undefined : onMeshCreated,
                    updateMeshPhase, logger,
                });
                return; // Success, exit the retry loop
            } else {
                throw meshDeployResult.said ? new PlainError(meshDeployResult.said) : new Error(meshDeployResult.error || 'Mesh deployment failed');
            }
        } catch (meshError) {
            const errorElapsed = Math.floor((Date.now() - startTime) / 1000);
            // Adobe's and the CLI's own words: the log keeps them, the SC reads the sentence (PL-124 2c).
            logger.error(`[Project Creation] Mesh deployment attempt ${attempt}/${MAX_MESH_ATTEMPTS} failed`, meshError as Error);

            const { meshDeploymentFailure } = await import('@/features/mesh/utils/errorFormatter');
            const failed = meshDeploymentFailure(meshError);
            // A plain sentence, or an unreachable source's line as the dashboard shows it (unmarked).
            const errorMessage = plainOf(failed) ?? failed.message;

            // If we have retry capability and haven't exhausted attempts, ask user
            if (waitForMeshDecision && attempt < MAX_MESH_ATTEMPTS) {
                updateMeshPhase({
                    status: 'error',
                    attempt,
                    maxAttempts: MAX_MESH_ATTEMPTS,
                    elapsedSeconds: errorElapsed,
                    errorMessage,
                    message: 'Mesh deployment failed',
                });

                logger.debug('[Project Creation] Waiting for user decision (retry or cancel)');
                const decision = await waitForMeshDecision();

                if (decision === 'cancel') {
                    logger.debug('[Project Creation] User cancelled mesh deployment');
                    throw new PlainError(plain('Mesh deployment cancelled by user'));
                }

                // User chose retry, continue to next iteration
                logger.debug(`[Project Creation] User chose to retry mesh deployment (attempt ${attempt + 1}/${MAX_MESH_ATTEMPTS})`);
                continue;
            }

            // No retry capability or max attempts reached - throw the error
            updateMeshPhase({
                status: 'error',
                attempt,
                maxAttempts: MAX_MESH_ATTEMPTS,
                elapsedSeconds: errorElapsed,
                errorMessage,
                message: attempt >= MAX_MESH_ATTEMPTS
                    ? `Mesh deployment failed after ${MAX_MESH_ATTEMPTS} attempts`
                    : 'Mesh deployment failed',
            });

            throw failed;
        }
    }

    // Should not reach here, but just in case
    throw new Error(`Mesh deployment failed after ${MAX_MESH_ATTEMPTS} attempts`);
}

/**
 * Link an existing mesh to the project (no deployment needed)
 */
export async function linkExistingMesh(
    context: MeshSetupContext,
    meshConfig: MeshApiConfig,
): Promise<void> {
    const { setupContext, meshDefinition, progressTracker } = context;
    const { project, logger } = setupContext;
    const meshComponent = getMeshComponentInstance(project);
    const meshComponentId = getMeshComponentId(project);

    progressTracker(S.deployingMesh.label, 75, 'Updating the existing mesh');
    logger.info('[Project Creation] Phase 3: Configuring and deploying API Mesh');

    // Generate mesh .env file (needed for deployment)
    if (meshComponent?.path && meshDefinition && meshComponentId) {
        await generateComponentEnvFile(
            meshComponent.path,
            meshComponentId,
            meshDefinition,
            setupContext,
        );
        logger.debug('[Project Creation] Mesh .env generated');

        // CRITICAL: Deploy/update the mesh with the configuration from the cloned repository
        // Even if a mesh exists in the workspace, we need to update it with our mesh.json
        // This ensures the mesh has the correct schema (e.g., CATALOG_SERVICE_ENDPOINT vs ADOBE_CATALOG_SERVICE_ENDPOINT)
        logger.debug('[Mesh Setup] Deploying mesh configuration to Adobe I/O');
        
        const meshDeployResult = await deployMeshComponent(
            meshComponent.path,
            context.commandManager,
            logger,
            (message: string, subMessage?: string) => {
                progressTracker(S.deployingMesh.label, 78, underDeploy(message, subMessage));
            },
            meshConfig.meshId, // Pass existing mesh ID to enable update strategy
        );

        if (!meshDeployResult.success) {
            // Deployment failed - throw error to trigger cleanup. The CLI's words are the raw
            // message, for the log; the SC reads the sentence, as a new mesh's deploy says it (PL-124).
            const raw = `Mesh deployment failed: ${meshDeployResult.error || 'Unknown error'}`;
            const { meshDeploymentFailure } = await import('@/features/mesh/utils/errorFormatter');
            throw meshDeploymentFailure(meshDeployResult.said ? new PlainError(meshDeployResult.said, raw) : raw);
        }

        // Update mesh config with deployment result
        meshConfig = {
            ...meshConfig,
            meshId: meshDeployResult.data?.meshId || meshConfig.meshId,
            endpoint: meshDeployResult.data?.endpoint || meshConfig.endpoint,
            meshStatus: 'deployed',
        };

        logger.debug('[Project Creation] Mesh deployment complete');
    }

    // Preserve existing component properties (like path from Phase 1 cloning)
    // Note: endpoint is stored in meshState (authoritative), not componentInstance
    if (meshComponentId) {
        if (!project.componentInstances) {
            project.componentInstances = {};
        }
        project.componentInstances[meshComponentId] = {
            ...meshComponent, // Preserve path if component was cloned
            id: meshComponentId,
            name: 'Commerce API Mesh',
            type: 'dependency',
            subType: 'mesh',
            status: 'deployed',
            lastUpdated: new Date(),
            metadata: {
                meshId: meshConfig.meshId,
                meshStatus: meshConfig.meshStatus,
            },
        };
    }

    // Update meshState with endpoint as single source of truth
    // See docs/architecture/state-ownership.md
    await updateProjectMeshState(project, logger, meshConfig.endpoint);

    logger.info('[Project Creation] Phase 3 complete: Existing mesh linked');
}

/**
 * Update project mesh state after deployment/linking
 *
 * Sets meshState with envVars from componentConfigs, source hash, endpoint, and timestamp.
 * The endpoint is stored in meshState as the single source of truth.
 * See docs/architecture/state-ownership.md for details.
 *
 * Staleness detection (comparing local vs deployed) happens later via detectMeshChanges().
 *
 * @param project - The project to update
 * @param logger - Logger instance
 * @param endpoint - The mesh endpoint URL (optional)
 */
async function updateProjectMeshState(project: Project, logger: Logger, endpoint?: string): Promise<void> {
    const { updateMeshState } = await import('@/features/mesh/services/meshDeployBaseline');

    await updateMeshState(project, endpoint);
    logger.debug('[Project Creation] Updated mesh state after deployment');
}
