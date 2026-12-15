/**
 * The reset's last steps: optional CDN verification, optional mesh redeploy, the
 * project record (synced commit, boilerplate, storefront state) and the result.
 *
 * Extracted from `edsResetService` (EDS-8, 2026-10-08) so that file keeps only the
 * orchestration.
 *
 * @module features/eds/services/reset/edsResetFinalize
 */

import { verifyCdnResources } from '../configCdnCheck';
import { statusAfterPublish, updateStorefrontState } from '../storefront/storefrontStalenessDetector';
import { redeployApiMesh, type MeshRedeployDeps } from './edsResetMeshHelper';
import type { EdsResetParams, EdsResetResult } from './edsResetParams';
import { COMPONENT_IDS } from '@/core/constants';
import { plain, plainJoin } from '@/core/utils/plainText';
import { RESET_STEP } from '@/core/utils/resetStages';
import { writeBoilerplateBase } from '@/features/updates/services/boilerplateBase';
import { levelLocalCopy, type LevelLocalCopyInput } from '@/features/updates/services/localCopyLevel';
import { recordPatchesReleaseOn } from '@/features/updates/services/templateSyncRelease';
import type { Project } from '@/types/base';
import type { HandlerContext } from '@/types/handlers';
import type { Logger } from '@/types/logger';
import type { StorefrontBoilerplate } from '@/types/projectFile';

/**
 * Record the template commit the repository was reset onto as the storefront's
 * `lastSyncedCommit` — the commit "Check for Updates" compares against. Called only
 * once the reset's own work has succeeded; the save that persists it is the one the
 * reset already makes. An unresolved commit leaves the old record in place rather
 * than writing `undefined` over it.
 */
export function recordSyncedCommit(project: Project, commitSha: string | undefined, logger: Logger): void {
    if (!commitSha || !project.componentInstances?.[COMPONENT_IDS.EDS_STOREFRONT]?.metadata) {
        logger.warn('[EdsReset] Synced template commit not recorded — update checks may be stale');
        return;
    }
    // The recorded Adobe base described the code this reset replaced; the next check finds
    // the source's again (EDS-56).
    writeBoilerplateBase(project, undefined);
    const metadata = project.componentInstances[COMPONENT_IDS.EDS_STOREFRONT].metadata;
    if (metadata) metadata.lastSyncedCommit = commitSha;
}

/**
 * Record the patches release the reset built from, as the storefront's version. One it cannot
 * read leaves the old record: the next update check then compares by commit, as it always could.
 */
export async function recordPatchesRelease(project: Project, logger: Logger): Promise<void> {
    const metadata = project.componentInstances?.[COMPONENT_IDS.EDS_STOREFRONT]?.metadata;
    if (metadata) await recordPatchesReleaseOn(metadata, logger);
}

/**
 * Record what the repository is built on now (EDS-13f), read back after the
 * reset wrote it. Unread leaves the old record: a failed read is not news.
 */
export function recordBoilerplate(project: Project, boilerplate: StorefrontBoilerplate | undefined): void {
    const metadata = project.componentInstances?.[COMPONENT_IDS.EDS_STOREFRONT]?.metadata;
    if (boilerplate && metadata) metadata.boilerplate = boilerplate;
}

/**
 * The reset wrote to GitHub through its API, a run of commits the project's local copy never
 * pulls: one reset left a copy 12 behind, and its next push was refused (EDS-133). Bring it level
 * when nothing of a person's would be lost; otherwise it is left, with the reason in the log.
 */
export async function levelResetCopy(
    params: EdsResetParams,
    tokens: LevelLocalCopyInput['tokens'],
    logger: Logger,
): Promise<void> {
    const storefrontPath = params.project.componentInstances?.[COMPONENT_IDS.EDS_STOREFRONT]?.path;
    if (!storefrontPath) return;
    const repo = `${params.repoOwner}/${params.repoName}`;
    await levelLocalCopy({ storefrontPath, repo, tokens, logger, logPrefix: '[EdsReset]' });
}

/** What the SC reads when step 7 could not write the site configuration. */
const CONFIG_NOT_WRITTEN = plain(
    'The site configuration could not be written, so product detail pages will not load. Run "Demo Builder: Repair Site Configuration" to finish it.',
);

/**
 * Final steps: optional CDN verification, optional mesh redeploy, and state persistence.
 */
export async function finalizeReset(
    params: EdsResetParams,
    context: HandlerContext,
    report: (step: number, message: string) => void,
    filesReset: number,
    contentCopied: number,
    deps: MeshRedeployDeps,
    /** False when step 7 could not write the site config — see below. */
    configWritten: boolean,
    /** The settings config.json was generated from, never the project's as they are now (EDS-76). */
    publishedConfigs: Record<string, unknown>,
): Promise<EdsResetResult> {
    const { repoOwner, repoName, project, verifyCdn = false, redeployMesh = false } = params;
    // Before the mesh: one that can't be redeployed ends the reset, and config.json is published by now.
    updateStorefrontState(project, publishedConfigs);
    project.edsStorefrontStatusSummary = statusAfterPublish(project);

    if (verifyCdn) {
        report(RESET_STEP.checkingSettings, 'Checking the settings');
        const verification = await verifyCdnResources(repoOwner, repoName, context.logger);
        if (verification.configVerified) {
            report(RESET_STEP.checkingSettings, 'Settings checked');
            context.logger.info('[EdsReset] config.json verified on CDN');
        } else {
            report(RESET_STEP.checkingSettings, 'Waiting for the settings');
            context.logger.warn(
                '[EdsReset] config.json CDN verification timed out - may need more time to propagate',
            );
        }
    }

    if (redeployMesh) {
        const meshResult = await redeployApiMesh(
            project,
            repoOwner,
            repoName,
            context,
            report,
            filesReset,
            contentCopied,
            deps,
        );
        // Partial success. A config write that also failed rides on its error: it used to
        // be dropped here, and the reset said only that the mesh was not redeployed.
        if (meshResult) {
            if (configWritten) return meshResult;
            const error = meshResult.error ? plainJoin([meshResult.error, CONFIG_NOT_WRITTEN]) : CONFIG_NOT_WRITTEN;
            return { ...meshResult, error };
        }
    }

    await context.stateManager.saveProject(project);
    context.logger.info('[EdsReset] EDS project reset successfully');
    // Rides out on a SUCCESSFUL result, like MESH_REDEPLOY_FAILED: the reset did
    // the rest of its work, and calling it a failure would send the user to re-run
    // something that mostly worked. But it must not be silent — the storefront
    // cannot serve product pages until this one write lands.
    return {
        success: true,
        filesReset,
        contentCopied,
        meshRedeployed: redeployMesh,
        ...(configWritten
            ? {}
            : {
                  errorType: 'CONFIG_WRITE_FAILED',
                  error: CONFIG_NOT_WRITTEN,
              }),
    };
}
