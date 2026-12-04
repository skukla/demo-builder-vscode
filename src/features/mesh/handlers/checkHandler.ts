/**
 * Mesh Check Handler
 *
 * Handles the check-api-mesh message:
 * - Checks if API Mesh is enabled for workspace
 * - Detects existing mesh instances
 * - Uses multi-layer detection approach
 */

import { promises as fsPromises } from 'fs';
import * as path from 'path';
import {
    checkApiMeshEnabled,
    checkMeshExistence,
    fallbackMeshCheck,
} from '../services/meshCheckHelpers';
import { ServiceLocator } from '@/core/di/serviceLocator';
import { buildOrgTargetFromProjectAdobe, withOrgContext, type OrgContextTarget } from '@/core/shell/orgContextEnv';
import { agentDetailOf, failureSentence } from '@/core/utils/failureSentence';
import { plain, type PlainText } from '@/core/utils/plainText';
import { validateWorkspaceId } from '@/core/validation/validators/AdobeResourceValidator';
import { ensureAuthenticated, getEndpoint } from '@/features/mesh/handlers/shared';
import { ErrorCode } from '@/types/errorCodes';
import { HandlerContext } from '@/types/handlers';
import { parseJSON } from '@/types/typeGuards';

/**
 * Type for workspace configuration structure
 */
type WorkspaceConfig = {
    project?: {
        workspace?: {
            details?: {
                services?: unknown[];
            };
        };
    };
};

/**
 * Extract services array from workspace config
 *
 * Uses early returns to avoid deep optional chaining per SOP §4.
 * Returns empty array if any level is missing.
 *
 * @param config - Parsed workspace configuration
 * @returns Array of services or empty array
 */
function getWorkspaceServices(config: WorkspaceConfig | null): unknown[] {
    if (!config?.project) return [];
    if (!config.project.workspace) return [];
    if (!config.project.workspace.details) return [];
    return config.project.workspace.details.services ?? [];
}

/**
 * Handler: check-api-mesh
 *
 * Check if API Mesh exists for workspace
 * Uses multi-layer approach:
 * - Layer 1: Download workspace config (most reliable)
 * - Layer 2: Check mesh status via CLI
 *
 * SECURITY: Validates workspaceId parameter to prevent command injection attacks.
 * workspaceId is used in Adobe CLI commands, so validation is critical to prevent
 * malicious input like $(rm -rf /) from being executed in the shell.
 *
 * @param context - Handler context with logger and extension context
 * @param payload - Optional workspaceId (validated; defaults to the current
 *                  project's workspace) and optional projectId
 * @returns Result object with mesh availability status and details
 */
type MeshCheckResult = {
    success: boolean;
    apiEnabled: boolean;
    meshExists: boolean;
    meshId?: string;
    meshStatus?: 'deployed' | 'not-deployed' | 'pending' | 'error';
    endpoint?: string;
    error?: PlainText;
    agentDetail?: string;
    code?: ErrorCode;
};

export async function handleCheckApiMesh(
    context: HandlerContext,
    payload: { workspaceId?: string; projectId?: string },
): Promise<MeshCheckResult> {
    const { projectId } = payload;

    // The wizard supplies the workspace explicitly — create/edit mode can target a
    // workspace that is not (yet) the one stored on the project — so the payload
    // always wins. Agents reach this through the no-arg `check_mesh` MCP tool and
    // supply nothing; without this fallback that tool could only ever return
    // "Invalid workspace ID: must be a non-empty string". An explicit empty string
    // stays a caller bug: `??` leaves it in place and the guard below rejects it.
    const project = await context.stateManager.getCurrentProject();
    const workspaceId = payload.workspaceId ?? project?.adobe?.workspace;

    if (!workspaceId) {
        return {
            success: false,
            apiEnabled: false,
            meshExists: false,
            error: plain('There is no Adobe workspace to check for an API Mesh.'),
            agentDetail: 'Pass workspaceId, or open a project that has an Adobe workspace configured.',
            code: ErrorCode.MESH_CONFIG_INVALID,
        };
    }

    // SECURITY: Validate workspaceId to prevent command injection
    try {
        validateWorkspaceId(workspaceId);
    } catch (validationError) {
        context.logger.error('[API Mesh] Invalid workspace ID provided', validationError as Error);
        return {
            success: false,
            apiEnabled: false,
            meshExists: false,
            error: plain("The Adobe workspace ID isn't valid."),
            ...agentDetailOf(validationError),
            code: ErrorCode.MESH_CONFIG_INVALID,
        };
    }

    context.logger.debug(`[API Mesh] Checking workspace ${workspaceId}`);

    // PRE-FLIGHT: Check authentication before any Adobe CLI operations
    const { authenticated, ...refusal } = await ensureAuthenticated(context, plain('check mesh status'));
    if (!authenticated) {
        return {
            success: false,
            apiEnabled: false,
            meshExists: false,
            // Carried through so the AGENT is told which sign-in to offer;
            // defaultShape returns a failure whole when it has more than error/code.
            ...refusal,
        };
    }

    // Target the project/workspace via per-invocation AIO_CONSOLE_* env instead
    // of mutating the shared `aio` global with selectWorkspace (which races
    // concurrent processes). The Adobe CLI commands (workspace download,
    // api-mesh get) need the project/workspace context; env targeting supplies
    // it WITHOUT clobbering other processes. The explicit --workspaceId flag is
    // kept on the download command.
    //
    // Resolve targeting context. projectId may come from the payload (wizard
    // edit/create mode); the org is only known from the current project, so we
    // always read it from there (falling back to the project for projectId too).
    // `project` was already read above to resolve the workspace.
    const effectiveProjectId = projectId ?? project?.adobe?.projectId;
    const effectiveOrgId = project?.adobe?.organization;

    if (!effectiveProjectId) {
        context.logger.warn(
            '[Mesh Setup] Missing projectId - cannot target workspace context, check may fail',
        );
    }

    // Build the target via the shared builder so org code/name are enriched from
    // the cached org on an id match (less leaky than ID-only). The workspace is
    // the one resolved above (payload first), so it's supplied explicitly rather
    // than left to the builder's own project.adobe.workspace read.
    const cachedOrg = ServiceLocator.getAuthenticationService()
        .getCacheManager()
        .getCachedOrganization();
    const target: OrgContextTarget = buildOrgTargetFromProjectAdobe(
        { organization: effectiveOrgId, projectId: effectiveProjectId, workspace: workspaceId },
        cachedOrg,
    );

    return withOrgContext(target, () => runMeshCheck(context, workspaceId));
}

/**
 * Run the multi-layer mesh check under the active org-context targeting.
 * Extracted so {@link handleCheckApiMesh} can wrap it in withOrgContext.
 */
async function runMeshCheck(
    context: HandlerContext,
    workspaceId: string,
): Promise<MeshCheckResult> {
    const commandManager = ServiceLocator.getCommandExecutor();

    try {
        // LAYER 1: Download workspace configuration (most reliable)
        context.debugLogger.trace('[API Mesh] Layer 1: Downloading workspace config');

        // Use extension's global storage instead of OS temp for better control and isolation
        const extensionTempPath = path.join(context.context.globalStorageUri.fsPath, 'temp');
        await fsPromises.mkdir(extensionTempPath, { recursive: true });

        const tempDir = await fsPromises.mkdtemp(path.join(extensionTempPath, 'aio-workspace-'));
        const configPath = path.join(tempDir, 'workspace-config.json');

        context.debugLogger.trace('[API Mesh] Using temp path', { tempDir });

        try {
            await commandManager.execute(
                `aio console workspace download "${configPath}" --workspaceId ${workspaceId}`,
            );

            const configContent = await fsPromises.readFile(configPath, 'utf-8');
            const config = parseJSON<WorkspaceConfig>(configContent);
            if (!config) {
                throw new Error('Failed to parse workspace configuration');
            }
            const services = getWorkspaceServices(config);

            context.debugLogger.trace('[API Mesh] Workspace services', { services });

            // Check if API Mesh service is enabled (extracted helper)
            const { enabled: apiEnabled } = checkApiMeshEnabled(
                services,
                context.sharedState.apiServicesConfig,
            );

            // Cleanup temp directory
            await fsPromises.rm(tempDir, { recursive: true, force: true });

            if (!apiEnabled) {
                context.logger.warn('[API Mesh] API Mesh API not found in workspace services');
                context.debugLogger.debug('[API Mesh] Available services', {
                    serviceNames: (services as { name?: string; code?: string }[]).map(
                        (s) => s.name || s.code,
                    ),
                });
                // API absent: the deploy path auto-subscribes the API Mesh API
                // (subscribeRequiredApis); no manual Console-UI remediation needed.
                return {
                    success: true,
                    apiEnabled: false,
                    meshExists: false,
                };
            }

            context.logger.debug('[API Mesh] API enabled, checking for existing mesh');

            // Check mesh existence using extracted helper
            const meshCheck = await checkMeshExistence(commandManager);

            if (!meshCheck.meshExists) {
                context.logger.debug('[API Mesh] API enabled, no mesh exists yet');
                return {
                    success: true,
                    apiEnabled: true,
                    meshExists: false,
                };
            }

            // Mesh exists - fetch endpoint and track state
            const endpoint = meshCheck.meshId
                ? await getEndpoint(context, meshCheck.meshId)
                : undefined;

            // Track that mesh existed before this session (prevent deletion on cancel)
            context.sharedState.meshExistedBeforeSession = workspaceId;

            // Handle mesh status based on category
            switch (meshCheck.meshStatus) {
                case 'deployed':
                    context.logger.debug(`[API Mesh] Mesh deployed: ${meshCheck.meshId}`);
                    return {
                        success: true,
                        apiEnabled: true,
                        meshExists: true,
                        meshId: meshCheck.meshId,
                        meshStatus: 'deployed',
                        endpoint,
                    };

                case 'error':
                    context.logger.warn(
                        '[API Mesh] Existing mesh is in error state - will attempt recovery via update',
                    );
                    if (meshCheck.error) {
                        context.debugLogger.trace(
                            '[API Mesh] Error details:',
                            meshCheck.error.substring(0, 500),
                        );
                    }
                    return {
                        success: true,
                        apiEnabled: true,
                        meshExists: true,
                        meshId: meshCheck.meshId,
                        meshStatus: 'error',
                        endpoint,
                        error: plain('Mesh is in error state from a previous deployment. Deployment will attempt automatic recovery.'),
                    };

                case 'pending':
                    context.logger.debug('[API Mesh] Mesh exists but is still provisioning');
                    return {
                        success: true,
                        apiEnabled: true,
                        meshExists: true,
                        meshId: meshCheck.meshId,
                        meshStatus: 'pending',
                        endpoint,
                        error: plain('Mesh is currently being provisioned. This could take up to 2 minutes.'),
                    };

                default:
                    // Fallback: meshExists but no status (shouldn't happen)
                    context.logger.warn('[API Mesh] Mesh exists but status is unknown');
                    return {
                        success: true,
                        apiEnabled: true,
                        meshExists: false,
                        error: plain('Unable to determine mesh status. Try refreshing or check Adobe Console.'),
                    };
            }
        } catch (configError) {
            context.debugLogger.debug('[API Mesh] Layer 1 failed, falling back to Layer 2', {
                error: String(configError),
            });
            // Cleanup temp directory on error
            try {
                await fsPromises.rm(tempDir, { recursive: true, force: true });
            } catch {
                // Ignore cleanup errors
            }

            // FALLBACK: Layer 1 failed, use Layer 2 to check both API status and mesh existence
            context.logger.debug('[API Mesh] Layer 2 (fallback): Checking API status and mesh');

            try {
                // Use fallback helper to check API/mesh status
                const fallbackResult = await fallbackMeshCheck(commandManager);

                if (!fallbackResult.apiEnabled) {
                    context.logger.warn('[API Mesh] API Mesh API not enabled');
                    return {
                        success: true,
                        apiEnabled: false,
                        meshExists: false,
                    };
                }

                if (!fallbackResult.meshExists) {
                    context.logger.debug(
                        '[API Mesh] API enabled, no mesh exists yet (fallback check)',
                    );
                    return {
                        success: true,
                        apiEnabled: true,
                        meshExists: false,
                    };
                }

                // Mesh exists
                context.logger.debug('[API Mesh] Existing mesh found (fallback check)', {
                    meshId: fallbackResult.meshId,
                });
                return {
                    success: true,
                    apiEnabled: true,
                    meshExists: true,
                    meshId: fallbackResult.meshId,
                    meshStatus: fallbackResult.meshStatus,
                    endpoint: undefined,
                };
            } catch (meshError) {
                // Unknown error from fallback - log and continue to outer catch
                context.logger.warn(
                    '[API Mesh] Fallback check failed with unknown error',
                    meshError as Error,
                );
                throw meshError;
            }
        }
    } catch (error) {
        context.logger.error('[API Mesh] Check failed', error as Error);
        return {
            success: false,
            apiEnabled: false,
            meshExists: false,
            error: failureSentence(plain("Couldn't check the API Mesh"), error),
            ...agentDetailOf(error),
            code: ErrorCode.UNKNOWN,
        };
    }
}
