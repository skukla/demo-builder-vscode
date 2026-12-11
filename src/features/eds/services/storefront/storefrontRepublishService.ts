/**
 * Storefront Republish Service
 *
 * Republishes config.json for EDS storefronts when configuration changes.
 * Reuses existing generateProjectConfigJson() and syncConfigToRemote() services.
 *
 * @module features/eds/services/storefront/storefrontRepublishService
 */

import * as fsPromises from 'fs/promises';
import * as path from 'path';
import type * as vscode from 'vscode';
import { generateProjectConfigJson } from '../configGenerator';
import { syncConfigToRemote } from '../configSyncService';
import type { PhaseProgressCallback } from '../types';
import { clearSettingsStep, leaveSettingsStep } from './codeStepRecord';
import { statusAfterPublish, updateStorefrontState } from './storefrontStalenessDetector';
import { catalogPagesPendingAfter } from './storeScopeChange';
import { COMPONENT_IDS } from '@/core/constants';
import { agentDetailOf, thenKnownCause } from '@/core/utils/failureSentence';
import { plain, type PlainText } from '@/core/utils/plainText';
import { STOREFRONT_JOBS, jobLine } from '@/core/utils/storefrontJobs';
import type { Project } from '@/types/base';
import type { Logger } from '@/types/logger';

// ==========================================================
// Types
// ==========================================================

/**
 * Parameters for republishing storefront config.json
 */
export interface RepublishParams {
    /** Project to republish config for */
    project: Project;
    /** VS Code secret storage for GitHub token */
    secrets: vscode.SecretStorage;
    /** Logger instance */
    logger: Logger;
    /**
     * Optional progress callback. Each line is "Publishing the settings: <what it is
     * doing>" (progress vocabulary slice 3): one job, one name, wherever it runs, so a
     * caller showing the "Publishing the settings" step shows only what follows it.
     */
    onProgress?: PhaseProgressCallback;
    /**
     * Ask for the DA.live sign-in before the CDN publish, when there is someone
     * to ask. Every storefront the extension sets up carries a site admin role,
     * and with that role every Helix admin call — the code publish included —
     * needs the DA.live session. The dashboard's Republish button asked; the
     * republish that runs inside an add, a deploy, a mesh deploy or a Configure
     * save did not, so on 2026-09-24 an add finished "done" while the CDN kept
     * the previous config.json and only the Debug Logs said so.
     *
     * The prompt's surface follows the operation's (the `ensureDaLiveAuth` rule,
     * owner 2026-09-20): the sign-in form in a modal-hosted operation, a modal
     * under an agent call, a notification with Sign In from a plain button. A
     * refusal does not stop the GitHub push; it names the reason on `cdnError`
     * and leaves the storefront STALE, so the Republish tile stays amber.
     *
     * Required, so the compiler asks every new caller (PL-104 fix 11): `null` only for a
     * caller with nobody to ask, or whose own door asked before the run started.
     */
    ensureDaLiveSession: (() => Promise<{ authenticated: boolean }>) | null;
    /**
     * Persist the project after the publish clears its stale flag.
     *
     * REQUIRED, not optional. This service used to set
     * `edsStorefrontStatusSummary = 'published'` in memory and leave saving to
     * the caller — and neither caller did it, while Configure (which sets the
     * OPPOSITE value) saves immediately. The manifest could go stale and never
     * come back: reopening the dashboard re-read `stale` from disk and the
     * Republish tile was amber again after a successful republish.
     *
     * Required so the compiler asks a future caller for it.
     */
    persist: (project: Project) => Promise<void>;
}

/**
 * Result of republish operation
 */
export interface RepublishResult {
    /** Whether the operation succeeded */
    success: boolean;
    /** What failed, for the SC; the raw words are in `agentDetail` and the log. */
    error?: PlainText;
    agentDetail?: string;
    /** Whether config.json was pushed to GitHub */
    githubPushed?: boolean;
    /** Whether config.json was published to CDN */
    cdnPublished?: boolean;
    /** Whether config.json was verified on CDN */
    cdnVerified?: boolean;
    /**
     * Why the CDN publish failed, when the GitHub push still succeeded. A
     * caller that reports a bare "republished successfully" while this is set
     * is telling the user the storefront is current when it is not.
     */
    cdnError?: PlainText;
}

/** What `cdnError` says when the SC declined (or nobody could answer) the sign-in. */
export const NO_DALIVE_SESSION_MESSAGE = plain(
    'No DA.live session — sign in to DA.live and republish from the dashboard.',
);

const NOT_WRITTEN = plain("The storefront's settings couldn't be written to this project.");
const NOT_REPUBLISHED = plain("The storefront's settings couldn't be republished.");

/** What the settings publish is doing, under its one name. */
const settingsLine = (detail: string): string => jobLine(STOREFRONT_JOBS.publishingSettings, detail);

// ==========================================================
// Parameter Extraction
// ==========================================================

/**
 * Extract republish parameters from a project
 *
 * @param project - Project to extract parameters from
 * @returns Parameters or error
 */
export function extractRepublishParams(project: Project):
    | {
          success: true;
          repoOwner: string;
          repoName: string;
          daLiveOrg: string;
          daLiveSite: string;
          componentPath: string;
      }
    | {
          success: false;
          error: PlainText;
      } {
    // Get EDS metadata from component instance
    const edsInstance = project.componentInstances?.[COMPONENT_IDS.EDS_STOREFRONT];
    const repoFullName = edsInstance?.metadata?.githubRepo as string | undefined;
    const daLiveOrg = edsInstance?.metadata?.daLiveOrg as string | undefined;
    // Legacy-first, repo fallback: `daLiveSite` metadata survives only on
    // unmigrated projects (the loader strips the redundant equal copy).
    const daLiveSite =
        (edsInstance?.metadata?.daLiveSite as string | undefined) ??
        (repoFullName ? repoFullName.split('/')[1] : undefined);
    const componentPath = edsInstance?.path;

    if (!repoFullName) {
        return {
            success: false,
            error: plain('EDS metadata missing - no GitHub repository configured'),
        };
    }

    const [repoOwner, repoName] = repoFullName.split('/');
    if (!repoOwner || !repoName) {
        return {
            success: false,
            error: plain('Invalid repository format'),
        };
    }

    if (!daLiveOrg || !daLiveSite) {
        return {
            success: false,
            error: plain('DA.live configuration missing'),
        };
    }

    if (!componentPath) {
        return {
            success: false,
            error: plain('EDS component path not found'),
        };
    }

    return {
        success: true,
        repoOwner,
        repoName,
        daLiveOrg,
        daLiveSite,
        componentPath,
    };
}

// ==========================================================
// Core Republish Implementation
// ==========================================================

/**
 * Record what the CDN now serves, and whether the store changed with it (EDS-44).
 *
 * The codes published before are read BEFORE `updateStorefrontState` replaces them,
 * which is why the comparison lives here and not in each caller: every config publish
 * — Configure, the dashboard, the agent, the mesh deploy's own republish — passes
 * through this function. A store change leaves the storefront `stale` until a
 * republish has replaced the product and category pages (`storeScopePages.ts`).
 */
function recordPublished(
    project: Project,
    publishedConfigs: Record<string, unknown>,
    logger: Logger,
): void {
    const previous = project.edsStorefrontState;
    updateStorefrontState(project, publishedConfigs);
    const state = project.edsStorefrontState;
    const pending = state ? catalogPagesPendingAfter(previous, state.envVars) : undefined;
    if (state && pending) {
        state.catalogPagesPending = pending;
        logger.info(
            `[StorefrontRepublish] The store changed (was ${pending.fromWebsiteCode || 'unset'}); ` +
                'its product and category pages are replaced on the next republish',
        );
    }
    project.edsStorefrontStatusSummary = pending ? 'stale' : statusAfterPublish(project);
}

/**
 * Republish storefront config.json
 *
 * This function:
 * 1. Extracts EDS metadata from project
 * 2. Generates config.json using current project configuration
 * 3. Writes config.json to component path
 * 4. Syncs config.json to GitHub and CDN
 * 5. Updates edsStorefrontState to track the new baseline
 *
 * Every door that republishes the settings ends here, so here is where the settings part of the
 * Republish step is written (a republish that did not land) and cleared (one the CDN took), PL-101.
 *
 * @param params - Republish parameters
 * @returns Republish result
 */
export async function republishStorefrontConfig(params: RepublishParams): Promise<RepublishResult> {
    const result = await publishSettings(params);
    const { project, persist, logger } = params;
    // Failed: saved here, since the failures return without saving. Not a storefront: nothing left.
    if (result.success || !extractRepublishParams(project).success) return result;
    leaveSettingsStep(project);
    try {
        await persist(project);
    } catch (error) {
        // The republish's own answer stands; the step is in memory until the next save.
        logger.warn(`[StorefrontRepublish] Could not save the Finish Setup step: ${(error as Error).message}`);
    }
    return result;
}

/** The republish itself; the published path saves the project, the failures do not. */
async function publishSettings(params: RepublishParams): Promise<RepublishResult> {
    const { project, secrets, logger, onProgress, persist, ensureDaLiveSession } = params;

    try {
        // Step 1: Extract EDS metadata
        onProgress?.(settingsLine('Reading the project settings'));
        logger.debug('[StorefrontRepublish] Starting republish for project:', project.name);

        const extractResult = extractRepublishParams(project);
        if (!extractResult.success) {
            return {
                success: false,
                error: extractResult.error,
            };
        }

        const { repoOwner, repoName, componentPath } = extractResult;

        // Step 2: Generate config.json
        onProgress?.(settingsLine('Building config.json'));
        logger.debug('[StorefrontRepublish] Generating config.json');

        // Snapshot the configs THIS publish is generated from, before the push.
        // Step 5 records these — not `project.componentConfigs` re-read later.
        // A concurrent Configure save reassigns that field while the push is in
        // flight, and reading it again recorded values that were never
        // published, permanently blinding staleness detection. See
        // `updateStorefrontState`.
        const publishedConfigs: Record<string, unknown> = structuredClone(
            project.componentConfigs ?? {},
        );

        const configResult = generateProjectConfigJson(project, logger);

        if (!configResult.success || !configResult.content) {
            return {
                success: false,
                error: configResult.error || plain('Failed to generate config.json'),
            };
        }

        // Step 3: Write config.json to component path
        //
        // A PLAIN OVERWRITE, DELIBERATELY. config.json is generated output — it is
        // derived entirely from the project's own configuration by `generateConfigJson`
        // above, and regenerating it is the whole job of a republish. It is not meant to
        // be hand-edited (owner, 2026-09-02), so there is nothing here for the ADR-013
        // hash-and-skip seam to protect and no user edit to preserve.
        //
        // That seam is scoped to the generated AI BUNDLE (`aiBundle/`), which lands in a
        // project people then edit. Reaching for it here would be applying the right rule
        // to the wrong file.
        onProgress?.(settingsLine('Writing config.json'));
        const configJsonPath = path.join(componentPath, 'config.json');

        try {
            await fsPromises.writeFile(configJsonPath, configResult.content, 'utf-8');
            logger.debug(`[StorefrontRepublish] Wrote config.json to ${configJsonPath}`);
        } catch (writeError) {
            logger.error('[StorefrontRepublish] Failed to write config.json', writeError as Error);
            return {
                success: false,
                error: thenKnownCause(NOT_WRITTEN, writeError),
                ...agentDetailOf(writeError),
            };
        }

        // Step 4: the DA.live session the CDN publish needs — asked for BEFORE the
        // push, so a declined sign-in is known when the CDN answer comes back.
        const session = ensureDaLiveSession ? await ensureDaLiveSession() : undefined;
        if (session && !session.authenticated) {
            logger.warn(
                '[StorefrontRepublish] No DA.live session — pushing to GitHub, the CDN publish will not land',
            );
        }

        // Step 5: Sync to GitHub and CDN
        onProgress?.(settingsLine('Pushing config.json, then publishing it'));
        logger.info(`[StorefrontRepublish] Syncing config.json to ${repoOwner}/${repoName}`);

        const syncResult = await syncConfigToRemote({
            componentPath,
            repoOwner,
            repoName,
            logger,
            secrets,
            // Its own lines ("Waiting for the CDN") are this job's too.
            onProgress: onProgress && ((line) => onProgress(settingsLine(line))),
        });

        if (!syncResult.success) {
            return {
                success: false,
                error: syncResult.error || plain('Failed to sync config.json to remote'),
                ...(syncResult.agentDetail ? { agentDetail: syncResult.agentDetail } : {}),
                githubPushed: syncResult.githubPushed,
                cdnPublished: syncResult.cdnPublished,
                cdnVerified: syncResult.cdnVerified,
            };
        }

        // A refused sign-in explains the 401 better than the 401 does.
        const cdnError =
            syncResult.cdnError && session?.authenticated === false
                ? NO_DALIVE_SESSION_MESSAGE
                : syncResult.cdnError;

        // Step 6: Update storefront state — only when the CDN actually took it.
        // A GitHub push the CDN did not publish leaves the storefront serving the
        // previous config.json, which is exactly what `stale` means; recording the
        // new baseline here would turn the Republish tile green over a storefront
        // that is not current, and nothing else would ever say so.
        if (cdnError) {
            project.edsStorefrontStatusSummary = 'stale';
            leaveSettingsStep(project);
            logger.warn(
                '[StorefrontRepublish] Republished to GitHub, but the CDN still serves the ' +
                    `previous config.json: ${cdnError}`,
            );
        } else {
            logger.debug('[StorefrontRepublish] Updating storefront state');
            recordPublished(project, publishedConfigs, logger);
            clearSettingsStep(project);
            logger.info('[StorefrontRepublish] Storefront config republished successfully');
        }
        // To DISK, not just memory — see `persist` on RepublishParams.
        await persist(project);

        return {
            success: true,
            githubPushed: syncResult.githubPushed,
            cdnPublished: syncResult.cdnPublished,
            cdnVerified: syncResult.cdnVerified,
            cdnError,
            ...(syncResult.agentDetail ? { agentDetail: syncResult.agentDetail } : {}),
        };
    } catch (error) {
        logger.error('[StorefrontRepublish] Republish failed:', error as Error);
        return {
            success: false,
            error: thenKnownCause(NOT_REPUBLISHED, error),
            ...agentDetailOf(error),
        };
    }
}
