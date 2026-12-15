/**
 * Config Sync Service
 *
 * Syncs locally generated config.json to GitHub and publishes to Helix CDN.
 * Extracted from executor.ts post-mesh section for reuse in Phase 5 finalization.
 *
 * This service is responsible for the "sync to remote" step, which happens
 * AFTER config.json is generated locally with the mesh endpoint.
 *
 * @module features/eds/services/configSyncService
 */

import { promises as fsPromises } from 'fs';
import * as path from 'path';
import type * as vscode from 'vscode';
import { configAlreadyLive } from './configAlreadyLive';
import { verifyCdnResources } from './configCdnCheck';
import { knownGitHubPlain, knownHelixPlain } from './errorFormatters';
import { GitHubFileOperations } from './github/githubFileOperations';
import type { GitHubTokenService } from './github/githubTokenService';
import type { HelixCodePreview } from './helix/helixCapabilities';
import { HelixService } from './helix/helixService';
import { previewCodeRetryingOnce } from './helix/previewCodeRetryingOnce';
import type { PhaseProgressCallback } from './types';
import { agentDetailOf, knownCause, thenKnownCause } from '@/core/utils/failureSentence';
import { plain, type PlainText } from '@/core/utils/plainText';
import type { AuthenticationService } from '@/features/authentication/services/authenticationService';
import { getGitHubServices } from '@/features/eds/handlers/edsServiceCache';
import { levelLocalCopy } from '@/features/updates/services/localCopyLevel';
import type { Logger } from '@/types/logger';

// ==========================================================
// Types
// ==========================================================

/**
 * Parameters for syncing config.json to remote
 */
export interface ConfigSyncParams {
    /** Path to the EDS component directory containing config.json */
    componentPath: string;
    /** GitHub repository owner */
    repoOwner: string;
    /** GitHub repository name */
    repoName: string;
    /** Logger instance */
    logger: Logger;
    /** VS Code secret storage for GitHub token */
    secrets: vscode.SecretStorage;
    /** Authentication service for Adobe operations */
    authManager?: AuthenticationService;
    /** Optional progress callback for UI updates during CDN verification */
    onProgress?: PhaseProgressCallback;
    /** Whether to verify block library CDN availability in parallel */
    verifyBlockLibrary?: boolean;
    /**
     * Helix seam. Defaults to a service built from this call's logger and the
     * GitHub token it derives from `secrets`; production never passes it.
     *
     * `HelixService` is STATELESS — credentials arrive at construction and are
     * never mutated — so ADR-015 leaves the construction here. What it cost was
     * test design: a suite that cannot hand it in has to `jest.mock` the module,
     * which is the wall ADR-016 lists for this file. Typed to the one method this
     * function calls, so a test hands in one function rather than a stand-in for
     * the whole class.
     */
    makeHelix?: (logger: Logger, githubTokenService: GitHubTokenService) => HelixCodePreview;
    /** The local-copy refresh (EDS-133); the real one by default. */
    levelCopy?: typeof levelLocalCopy;
}

/**
 * Result of config sync operation
 */
export interface ConfigSyncResult {
    /** Whether the overall sync was successful */
    success: boolean;
    /** What failed, for the SC; the raw words behind it or `cdnError` are in `agentDetail` and the log. */
    error?: PlainText;
    agentDetail?: string;
    /** Whether config.json was pushed to GitHub */
    githubPushed: boolean;
    /** Whether config.json was published to Helix CDN */
    cdnPublished: boolean;
    /** Whether config.json was verified accessible on CDN */
    cdnVerified: boolean;
    /**
     * Why the CDN publish failed, when it did. The GitHub push can succeed
     * while this fails, which leaves the CDN serving a STALE config.json —
     * a real degradation that used to be reported as a clean success.
     */
    cdnError?: PlainText;
    /** Whether block library CDN was verified (if verifyBlockLibrary was true) */
    blockLibraryVerified?: boolean;
    /** GitHub and the live storefront had this config.json already: nothing was pushed or published. */
    unchanged?: boolean;
}

// ==========================================================
// Functions
// ==========================================================

const NOT_PUSHED = plain("The storefront's settings couldn't be saved to GitHub.");
const NOT_PUBLISHED = plain("Adobe didn't publish the new settings.");

/**
 * Sync locally generated config.json to GitHub and publish to Helix CDN.
 *
 * This function:
 * 1. Reads local config.json from the component path
 * 2. Pushes config.json to GitHub (creating or updating)
 * 3. Publishes config.json to Helix CDN via preview/publish API
 *
 * @param params - Sync parameters including paths and credentials
 * @returns Sync result with status for each operation
 */
export async function syncConfigToRemote(params: ConfigSyncParams): Promise<ConfigSyncResult> {
    const {
        componentPath,
        repoOwner,
        repoName,
        logger,
        secrets,
        authManager: _authManager,
        onProgress,
        makeHelix = (l: Logger, gh: GitHubTokenService) => new HelixService(l, gh),
    } = params;

    const result: ConfigSyncResult = {
        success: false,
        githubPushed: false,
        cdnPublished: false,
        cdnVerified: false,
    };

    try {
        // Step 1: Read local config.json
        const configJsonPath = path.join(componentPath, 'config.json');
        let configContent: string;

        try {
            configContent = await fsPromises.readFile(configJsonPath, 'utf-8');
            logger.debug(`[ConfigSync] Read local config.json (${configContent.length} bytes)`);
        } catch (_error) {
            const message = `Local config.json not found at ${configJsonPath}`;
            logger.error(`[ConfigSync] ${message}`);
            result.error = plain("The storefront's settings file (config.json) is missing from this project.");
            result.agentDetail = message;
            return result;
        }

        // Step 2: Push to GitHub
        // The SHARED instance: its validation cache is per-instance, so a fresh
        // one would re-validate against GitHub.
        const { tokenService: githubTokenService } = getGitHubServices(secrets);
        const githubFileOperations = new GitHubFileOperations(githubTokenService, logger);

        try {
            // Check if config.json already exists on GitHub (to get SHA for update)
            logger.debug(`[ConfigSync] Checking for existing config.json on GitHub`);
            const existingFile = await githubFileOperations.getFileContent(
                repoOwner,
                repoName,
                'config.json',
            );
            logger.debug(`[ConfigSync] Existing file SHA: ${existingFile?.sha || 'not found'}`);
            if (await configAlreadyLive(configContent, existingFile, repoOwner, repoName)) {
                logger.info('[ConfigSync] config.json unchanged on GitHub and already live; nothing to publish');
                await levelCopyAfterWrite(params, githubTokenService);
                return { ...result, success: true, cdnVerified: true, unchanged: true };
            }

            // Push config.json to GitHub
            logger.debug(
                `[ConfigSync] Pushing config.json to GitHub (${repoOwner}/${repoName})`,
            );
            await githubFileOperations.createOrUpdateFile(
                repoOwner,
                repoName,
                'config.json',
                configContent,
                'chore: sync config.json with mesh endpoint',
                existingFile?.sha,
            );

            result.githubPushed = true;
            logger.info(`[ConfigSync] config.json pushed to GitHub (${repoOwner}/${repoName})`);
        } catch (error) {
            logger.error(`[ConfigSync] Failed to push config.json to GitHub: ${(error as Error).message}`);
            result.error = thenKnownCause(NOT_PUSHED, error, knownGitHubPlain);
            Object.assign(result, agentDetailOf(error));
            return result;
        }

        // Step 3: Publish to Helix CDN
        // After pushing to GitHub, we must preview/publish via Helix Admin API
        // for the CDN to serve the updated config.json
        try {
            logger.debug(`[ConfigSync] Publishing config.json to Helix CDN`);

            // HelixService needs the GitHub token and, on a site with an admin role (every
            // storefront set up now), the DA.live session (`tryAdminBearer`), which callers ask
            // for first (`RepublishParams.ensureDaLiveSession`); a missing one answers 401. No
            // provider is passed: the session is a per-host singleton, registered at activation.
            const helixService = makeHelix(logger, githubTokenService);

            // A passing failure is tried once more, never left as a Republish step (PL-101).
            const target = { owner: repoOwner, repo: repoName, path: '/config.json' };
            await previewCodeRetryingOnce(helixService, target, logger);

            result.cdnPublished = true;
            logger.info(`[ConfigSync] config.json published to Helix CDN`);

            // Step 4: Verify CDN accessibility for config.json
            onProgress?.('Waiting for the CDN');

            const verification = await verifyCdnResources(repoOwner, repoName, logger);

            result.cdnVerified = verification.configVerified;

            if (!result.cdnVerified) {
                logger.warn(
                    `[ConfigSync] config.json published but CDN verification timed out - may need a few more seconds to propagate`,
                );
            }
        } catch (error) {
            // CDN publish failure is not fatal - GitHub push succeeded
            // Site may work with stale config until CDN is updated manually
            logger.warn(`[ConfigSync] Failed to publish config.json to CDN: ${(error as Error).message}`);
            // Surfaced, not swallowed. `success` still tracks the GitHub push —
            // callers depend on that — but the caller can no longer report a
            // clean republish while the CDN keeps serving the old config.
            result.cdnError = knownCause(error, knownHelixPlain) ?? NOT_PUBLISHED;
            Object.assign(result, agentDetailOf(error));
        }

        await levelCopyAfterWrite(params, githubTokenService);

        // Success if GitHub push succeeded (CDN publish is optional)
        result.success = result.githubPushed;
        return result;
    } catch (error) {
        logger.error(`[ConfigSync] Config sync failed: ${(error as Error).message}`);
        result.error = thenKnownCause(NOT_PUSHED, error);
        Object.assign(result, agentDetailOf(error));
        return result;
    }
}

/** The API write is a commit the local copy never pulls: bring it level (EDS-133). Never throws. */
async function levelCopyAfterWrite(params: ConfigSyncParams, tokens: GitHubTokenService): Promise<void> {
    const { componentPath, repoOwner, repoName, logger, levelCopy = levelLocalCopy } = params;
    const repo = `${repoOwner}/${repoName}`;
    await levelCopy({ storefrontPath: componentPath, repo, tokens, logger, logPrefix: '[ConfigSync]' });
}
