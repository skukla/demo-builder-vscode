/**
 * Mesh Check Helper Functions
 *
 * Extracted helper functions for mesh status checking operations.
 * Originally from checkHandler.ts, moved to services layer for proper separation.
 */

import { CommandExecutor } from '@/core/shell/commandExecutor';
import { demoBuilderNode } from '@/core/shell/demoBuilderNode';
import { saysNoMeshFound } from '@/core/shell/meshDeleteCommand';
import { getMeshStatusCategory, extractAndParseJSON } from '@/features/mesh/utils/meshHelpers';

/**
 * Service object structure from workspace config
 */
interface WorkspaceService {
    name?: string;
    code?: string;
    code_name?: string;
}

/**
 * API services configuration structure
 */
interface ApiServicesConfig {
    services?: {
        apiMesh?: {
            detection?: {
                namePatterns?: string[];
                codes?: string[];
                codeNames?: string[];
            };
        };
    };
}

/**
 * Mesh data structure from CLI response
 */
interface MeshData {
    meshId?: string;
    mesh_id?: string;  // Adobe CLI also uses snake_case in some responses
    meshStatus?: string;
    error?: string;
}

/**
 * Check if API Mesh service is enabled in workspace configuration
 *
 * @param services - Array of services from workspace config
 * @param config - Optional API services configuration (from sharedState)
 * @returns Object with enabled status
 */
export function checkApiMeshEnabled(
    services: unknown[],
    config?: ApiServicesConfig,
): { enabled: boolean } {
    // Use configuration for service detection with fallback to hardcoded values
    const meshConfig = config?.services?.apiMesh;
    const namePatterns = meshConfig?.detection?.namePatterns || ['API Mesh'];
    const codes = meshConfig?.detection?.codes || ['MeshAPI'];
    const codeNames = meshConfig?.detection?.codeNames || ['MeshAPI'];

    const hasMeshApi = (services as WorkspaceService[]).some((s) =>
        namePatterns.some((pattern: string) => s.name?.includes(pattern)) ||
        codes.some((code: string) => s.code === code) ||
        codeNames.some((codeName: string) => s.code_name === codeName),
    );

    return { enabled: hasMeshApi };
}

/**
 * Check if mesh exists and get its status
 *
 * @param commandExecutor - Command executor for running Adobe CLI commands
 * @returns Object with mesh existence status, meshId, status category, and optional endpoint/error
 */
export async function checkMeshExistence(
    commandExecutor: CommandExecutor,
): Promise<{
    meshExists: boolean;
    meshId?: string;
    meshStatus?: 'deployed' | 'error' | 'pending';
    endpoint?: string;
    error?: string;
}> {
    try {
        const { stdout, code } = await commandExecutor.execute('aio api-mesh get', { useNodeVersion: demoBuilderNode() });

        if (code !== 0) {
            // A failed command is "no mesh", whatever it said. This used to sort
            // the output into "no mesh found"/"unable to get mesh config" and
            // everything else, then answer both the same way — the branch could
            // not change the result. `fallbackMeshCheck` is where those messages
            // are actually told apart, because there they mean different things.
            return { meshExists: false };
        }

        // Parse JSON response using Step 2 helper
        const meshData = extractAndParseJSON<MeshData>(stdout);
        if (!meshData) {
            // Could not parse response - treat as no mesh
            return { meshExists: false };
        }

        const rawMeshStatus = meshData.meshStatus || '';
        const statusCategory = getMeshStatusCategory(rawMeshStatus);
        // Handle both camelCase (meshId) and snake_case (mesh_id) responses from Adobe CLI
        const meshId = meshData.meshId || meshData.mesh_id;

        // Map status category to result
        switch (statusCategory) {
            case 'deployed':
                return {
                    meshExists: true,
                    meshStatus: 'deployed',
                    meshId,
                    endpoint: undefined, // Endpoint is fetched separately in actual handler
                };

            case 'error':
                return {
                    meshExists: true,
                    meshStatus: 'error',
                    meshId,
                    endpoint: undefined,
                    error: meshData.error,
                };

            case 'pending':
                return {
                    meshExists: true,
                    meshStatus: 'pending',
                    meshId,
                    endpoint: undefined,
                };
        }
    } catch {
        // Command execution failed - treat as no mesh
        return { meshExists: false };
    }
}

/**
 * Fallback mesh check when workspace config download fails
 *
 * Uses `aio api-mesh get --active` to determine API status and mesh existence
 * Parses output/error patterns to categorize the state
 *
 * @param commandExecutor - Command executor for running Adobe CLI commands
 * @returns Object with API enabled status, mesh existence, and optional meshId
 * @throws Re-throws unknown errors that don't match known patterns
 */
export async function fallbackMeshCheck(
    commandExecutor: CommandExecutor,
): Promise<{
    apiEnabled: boolean;
    meshExists: boolean;
    meshId?: string;
    meshStatus?: 'deployed';
}> {
    try {
        const { stdout, stderr } = await commandExecutor.execute('aio api-mesh get --active', { useNodeVersion: demoBuilderNode() });
        const combined = `${stdout}\n${stderr}`;

        // "Unable to get mesh config" indicates API is NOT enabled
        const unableToGet = /unable to get mesh config/i.test(combined);
        if (unableToGet) {
            return {
                apiEnabled: false,
                meshExists: false,
            };
        }

        // Check for "No mesh found" without "unable to get" (API enabled, no mesh exists)
        const noMeshOnly = saysNoMeshFound(combined) && !unableToGet;
        if (noMeshOnly) {
            return {
                apiEnabled: true,
                meshExists: false,
            };
        }

        // If we got here without error, mesh exists
        // Match patterns: "Mesh ID:", "mesh_id:", "mesh-id:", etc.
        const meshIdMatch = /mesh[\s_-]?id\s*:\s*([a-z0-9-]+)/i.exec(combined);
        const meshId = meshIdMatch ? meshIdMatch[1] : undefined;

        return {
            apiEnabled: true,
            meshExists: true,
            meshId,
            meshStatus: 'deployed',
        };
    } catch (error) {
        // Build combined error message from all possible sources
        const err = error as { message?: string; stderr?: string; stdout?: string };
        const combined = `${err.message || ''}\n${err.stderr || ''}\n${err.stdout || ''}`;

        // Check for permission errors (API not enabled)
        const forbidden = /403|forbidden|not authorized|not enabled|no access|missing permission/i.test(combined);
        if (forbidden) {
            return {
                apiEnabled: false,
                meshExists: false,
            };
        }

        // "Unable to get mesh config" indicates API is NOT enabled
        const unableToGet = /unable to get mesh config/i.test(combined);
        if (unableToGet) {
            return {
                apiEnabled: false,
                meshExists: false,
            };
        }

        // Check for "No mesh found" (API enabled, just no mesh)
        const noMesh = saysNoMeshFound(combined);
        if (noMesh) {
            return {
                apiEnabled: true,
                meshExists: false,
            };
        }

        // Unknown error - rethrow
        throw error;
    }
}
