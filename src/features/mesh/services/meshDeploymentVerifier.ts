/**
 * Shared mesh deployment verification logic
 * Used by both project creation wizard and manual deploy command
 */

import { answeringEndpoint } from './meshEndpoint';
import type { CommandExecutor } from '@/core/shell/commandExecutor';
import { demoBuilderNode } from '@/core/shell/demoBuilderNode';
import { plain, type PlainText } from '@/core/utils/plainText';
import { sleep } from '@/core/utils/sleep';
import { TIMEOUTS } from '@/core/utils/timeoutConfig';
import { validateMeshId } from '@/core/validation/validators/AdobeResourceValidator';
import type { Logger } from '@/types/logger';
import { parseJSON } from '@/types/typeGuards';

/**
 * MeshDeploymentVerificationResult - Result from deployment verification polling
 *
 * Used by waitForMeshDeployment to track verification progress.
 * Uses 'deployed' boolean to indicate if the mesh is fully deployed.
 * This is an internal type, different from:
 * - MeshDeploymentResult (types.ts) - has 'success' field
 * - MeshVerificationResult (types.ts) - has 'exists' field
 */
export interface MeshDeploymentVerificationResult {
    deployed: boolean;
    meshId?: string;
    endpoint?: string;
    error?: string;
    /**
     * The failure in plain words, when its cause is known (PL-124 slice 2c): `error` is a string the
     * deploy hands on, so the sentence travels typed here and the deploy throws it as a PlainError.
     */
    said?: PlainText;
}

export interface VerificationOptions {
    /**
     * The executor every poll and describe runs through (ADR-015: this module
     * is logic, so its dependencies arrive). The deploy spine already holds
     * one and supplies it.
     */
    commandManager: CommandExecutor;
    maxRetries?: number;        // Calculated from timeout if not provided
    pollInterval?: number;      // Default: 10000ms (10 seconds)
    initialWait?: number;       // Default: 20000ms (20 seconds)
    onProgress?: (attempt: number, maxRetries: number, elapsedSeconds: number) => void;
    logger?: Logger;
}

/** Parsed mesh data from Adobe CLI response */
interface MeshGetResponse {
    meshStatus?: string;
    meshId?: string;
    mesh_id?: string;
    endpoint?: string;
    error?: string;
}

/**
 * Try to extract JSON from stdout and parse mesh data.
 * Returns parsed mesh data or undefined if no valid JSON found.
 * This is kept synchronous to avoid extra microtask ticks in the polling loop.
 */
function extractMeshData(stdout: string, logger?: Logger): MeshGetResponse | undefined {
    const jsonMatch = /\{[\s\S]*\}/.exec(stdout);
    if (!jsonMatch) return undefined;

    const meshData = parseJSON<MeshGetResponse>(jsonMatch[0]);
    if (!meshData) {
        logger?.warn('[Mesh Verification] Failed to parse mesh data');
        return undefined;
    }

    return meshData;
}

/**
 * Process parsed mesh data into a deployment verification result.
 * Only called when mesh data was successfully extracted.
 * Returns a final result if the status is terminal (deployed or error),
 * or undefined if polling should continue.
 */
async function processMeshStatus(
    meshData: MeshGetResponse,
    stdout: string,
    initialWait: number,
    pollInterval: number,
    attempt: number,
    commandManager: CommandExecutor,
    logger?: Logger,
): Promise<MeshDeploymentVerificationResult | undefined> {
    const meshStatus = meshData.meshStatus?.toLowerCase();
    logger?.info(`[Mesh Verification] Status: ${meshStatus || 'unknown'}`);

    if (meshStatus === 'deployed' || meshStatus === 'success') {
        const totalTime = Math.floor((initialWait + (attempt - 1) * pollInterval) / 1000);
        logger?.info(`[Mesh Verification] ✅ Verified deployment after ${totalTime}s`);

        const deployedMeshId = meshData.meshId || meshData.mesh_id;
        let deployedEndpoint: string | undefined;
        if (deployedMeshId) {
            const stated = await getEndpoint(deployedMeshId, commandManager, logger);
            // What Adobe states is not proof it answers there (2026-09-21) — ask.
            deployedEndpoint = stated ? await answeringEndpoint(stated) : undefined;
        } else {
            logger?.warn('[Mesh Verification] No meshId found in response, cannot retrieve endpoint');
        }

        return { deployed: true, meshId: deployedMeshId, endpoint: deployedEndpoint };
    }

    if (meshStatus === 'error' || meshStatus === 'failed') {
        logger?.trace('[Mesh Verification] Full API response:', stdout);
        const { extractMeshErrorSummary, formatAdobeCliError, knownMeshFailure } = await import('../utils/errorFormatter');
        const fullError = meshData.error || stdout || 'Mesh deployment failed with error status';
        const said = knownMeshFailure(fullError);
        // The SC reads the known cause in plain words; Adobe's own go to the log, and on beside the
        // sentence: an agent reads them, and creation decides Retry on them.
        const rawOf = said ? formatAdobeCliError : extractMeshErrorSummary;
        if (said) logger?.warn(`[Mesh Verification] The mesh failed: ${rawOf(fullError)}`);
        return { deployed: false, error: rawOf(fullError), ...(said ? { said } : {}) };
    }

    // Pending/building - continue polling
    return undefined;
}

/**
 * Poll Adobe I/O until mesh is fully deployed
 * Mesh deployment is asynchronous - command can succeed while mesh is still deploying
 * This function waits until Adobe confirms deployment is complete
 */
export async function waitForMeshDeployment(
    options: VerificationOptions,
): Promise<MeshDeploymentVerificationResult> {
    const pollInterval = options.pollInterval ?? TIMEOUTS.POLL.INTERVAL;
    const initialWait = options.initialWait ?? TIMEOUTS.POLL.INITIAL;

    // Calculate maxRetries from configured timeout if not provided
    // Formula: (totalTimeout - initialWait) / pollInterval
    const maxRetries = options.maxRetries ??
        Math.floor((TIMEOUTS.LONG - initialWait) / pollInterval);

    const { onProgress, logger, commandManager } = options;

    // Initial wait - mesh won't be ready immediately after update command
    logger?.info(`[Mesh Verification] Waiting ${initialWait / 1000}s for mesh provisioning`);
    await sleep(initialWait);

    for (let attempt = 1; attempt <= maxRetries; attempt++) {
        const elapsed = initialWait + (attempt - 1) * pollInterval;
        const elapsedSeconds = Math.floor(elapsed / 1000);

        onProgress?.(attempt, maxRetries, elapsedSeconds);

        if (attempt > 1) {
            await sleep(pollInterval);
        }

        logger?.info(`[Mesh Verification] Attempt ${attempt}/${maxRetries} (${elapsedSeconds}s elapsed)`);

        try {
            const verifyResult = await commandManager.execute('aio api-mesh get', {
                timeout: TIMEOUTS.NORMAL,
                configureTelemetry: false,
                useNodeVersion: demoBuilderNode(),
                enhancePath: true,
                shell: true,
            });

            if (verifyResult.code === 0) {
                const meshData = extractMeshData(verifyResult.stdout, logger);
                if (meshData) {
                    const result = await processMeshStatus(
                        meshData, verifyResult.stdout,
                        initialWait, pollInterval, attempt, commandManager, logger,
                    );
                    if (result) return result;
                }
            }
        } catch (verifyError) {
            logger?.warn('[Mesh Verification] Verification attempt failed', verifyError as Error);
            // Continue polling - transient errors are common
        }
    }

    const error = plain('Mesh deployment verification timed out. The mesh may still be deploying - check the Developer Console.');
    logger?.warn(`[Mesh Verification] ${error}`);
    return { deployed: false, error, said: error };
}

/**
 * Get mesh endpoint using aio api-mesh:describe
 */
async function getEndpoint(
    meshId: string,
    commandManager: CommandExecutor,
    logger?: Logger,
): Promise<string | undefined> {
    // SECURITY: Validate meshId before using in URL construction (defense-in-depth)
    validateMeshId(meshId);

    try {
        const result = await commandManager.execute(
            'aio api-mesh:describe',
            {
                timeout: TIMEOUTS.NORMAL,
                configureTelemetry: false,
                useNodeVersion: demoBuilderNode(),
                enhancePath: true,
            },
        );

        if (result.code === 0 && result.stdout) {
            // Parse the output to extract endpoint - try regex first (handles non-JSON output)
            const endpointMatch = /endpoint[:\s]+([^\s\n]+)/i.exec(result.stdout);
            if (endpointMatch && endpointMatch[1]) {
                return endpointMatch[1].trim();
            }

            // Try JSON parsing as fallback
            try {
                const meshData = parseJSON<{ endpoint?: string }>(result.stdout);
                if (meshData?.endpoint) {
                    return meshData.endpoint;
                }
            } catch {
                // Not JSON, continue to fallback
            }
        }

        // Fallback: construct endpoint from mesh ID
        if (meshId) {
            return `https://graph.adobe.io/api/${meshId}/graphql`;
        }

    } catch (error) {
        logger?.warn('[Mesh Verification] Could not retrieve endpoint', error as Error);
    }

    return undefined;
}

