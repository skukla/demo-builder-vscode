/**
 * EDS Reset — Repository Reset Helpers
 *
 * Functions for resetting a GitHub repository to template state and
 * re-installing block libraries and inspector tagging.
 *
 * Separated from edsResetService to keep the service file under 500 lines.
 *
 * @module features/eds/services/reset/edsResetRepoHelper
 */

import { installBlockCollections, type InstallBlockCollectionResult } from '../blockCollectionHelpers';
import type { GitHubFileOperations } from '../github/githubFileOperations';
import { generateInspectorTreeEntries, installInspectorTagging } from '../inspectorHelpers';
import { applyCanonicalCodePatches } from '../patches/codePatchPipelineHelpers';
import type { CodePatchResult } from '../patches/codePatchRegistry';
import { removeShadowingPlaceholderFiles, type OwnContentReader } from '../placeholderStubs';
import { installQuickEdit } from '../quickEditPublisher';
import { readRepoBoilerplate } from '../storefront/storefrontOrigin';
import { bringStorefrontUpToDate } from '../storefront/storefrontUpToDate';
import { resolveTemplateCommitSha } from '../templateCommitResolver';
import type { GitHubTreeInput } from '../types';
import { buildResetFileOverrides } from './edsResetFileOverrides';
import { type EdsResetParams } from './edsResetParams';
import { RESET_STEP } from '@/core/utils/resetStages';
import {
    getBlockLibrarySource,
    getBlockLibraryName,
    isBlockLibraryAvailableForPackage,
    projectBlockLibraries,
} from '@/features/components/services/blockLibraryLoader';
import type { Project } from '@/types/base';
import type { AddonSource } from '@/types/demoPackages';
import type { HandlerContext } from '@/types/handlers';
import type { Logger } from '@/types/logger';
import type { StorefrontBoilerplate } from '@/types/projectFile';

// ==========================================================
// Helpers
// ==========================================================

/**
 * Build the combined list of block library sources (built-in + custom) for a project.
 * Filters built-in libraries by package compatibility and logs the result.
 */
function collectLibrarySources(
    project: Project,
    effectiveBlockLibraries: string[],
    logger: Logger,
): Array<{ source: AddonSource; name: string }> {
    const allLibraries: Array<{ source: AddonSource; name: string }> = [];
    const packageId = project.selectedPackage ?? '';

    for (const libraryId of effectiveBlockLibraries) {
        if (!isBlockLibraryAvailableForPackage(libraryId, packageId)) {
            logger.info(
                `[EdsReset] Skipping block library '${libraryId}' — not available for package '${packageId}' (onlyForPackages)`,
            );
            continue;
        }
        const source = getBlockLibrarySource(libraryId);
        if (source) {
            allLibraries.push({ source, name: getBlockLibraryName(libraryId) || libraryId });
        } else {
            logger.warn(
                `[EdsReset] Block library '${libraryId}' selected but no source configured`,
            );
        }
    }

    for (const lib of project.customBlockLibraries ?? []) {
        allLibraries.push({ source: lib.source, name: lib.name });
    }

    logger.info(
        `[EdsReset] Installing blocks from: ${allLibraries.map((l) => `${l.source.owner}/${l.source.repo}`).join(', ')}`,
    );
    return allLibraries;
}

/** Step 2: Install block collections with inspector tagging merged into the same commit. */
async function installWithBlockLibraries(
    githubFileOps: GitHubFileOperations,
    repoOwner: string,
    repoName: string,
    allLibraries: Array<{ source: AddonSource; name: string }>,
    logger: Logger,
    inspectorEntries: GitHubTreeInput[],
    report: (step: number, message: string) => void,
): Promise<InstallBlockCollectionResult> {
    report(
        RESET_STEP.resettingCode,
        `Re-installing blocks from ${allLibraries.length} ${allLibraries.length === 1 ? 'library' : 'libraries'}`,
    );
    const blockResult = await installBlockCollections(
        githubFileOps,
        repoOwner,
        repoName,
        allLibraries,
        logger,
        inspectorEntries,
    );
    if (blockResult.success) {
        logger.info(
            `[EdsReset] Reinstalled ${blockResult.blocksCount} unique blocks from ${allLibraries.length - (blockResult.unreadLibraries?.length ?? 0)} libraries (+ inspector tagging)`,
        );
    } else {
        logger.warn(`[EdsReset] Block library reinstall failed: ${blockResult.error}`);
    }
    return blockResult;
}

/** Step 3: Install inspector tagging as a standalone commit (no block libraries present). */
async function installInspectorOnly(
    githubFileOps: GitHubFileOperations,
    repoOwner: string,
    repoName: string,
    selectedPackage: string | undefined,
    logger: Logger,
    report: (step: number, message: string) => void,
): Promise<void> {
    report(RESET_STEP.resettingCode, 'Installing the inspector');
    const inspectorResult = await installInspectorTagging(
        githubFileOps,
        repoOwner,
        repoName,
        selectedPackage,
        logger,
    );
    if (inspectorResult.success) {
        logger.info('[EdsReset] Inspector tagging installed (standalone)');
    } else {
        logger.warn(`[EdsReset] Inspector tagging skipped: ${inspectorResult.error}`);
    }
}

/**
 * Steps 2-3: Re-install block libraries and inspector tagging.
 *
 * Step 2 installs block libraries (with inspector entries merged into the same commit).
 * Step 3 runs only when no block libraries are configured — it is skipped in the Step 2 path.
 */
async function reinstallBlockLibraries(
    project: Project,
    repoOwner: string,
    repoName: string,
    githubFileOps: GitHubFileOperations,
    logger: Logger,
    report: (step: number, message: string) => void,
): Promise<void> {
    report(RESET_STEP.resettingCode, 'Preparing block libraries');

    // Generate inspector tree entries (always, for consistency with storefront setup)
    let inspectorEntries: GitHubTreeInput[] = [];
    try {
        inspectorEntries = await generateInspectorTreeEntries(
            githubFileOps,
            repoOwner,
            repoName,
            project.selectedPackage,
            logger,
        );
    } catch (error) {
        logger.warn(`[EdsReset] Inspector tagging skipped: ${(error as Error).message}`);
    }

    logger.info('[EdsReset] Block library config', {
        selectedBlockLibraries: project.selectedBlockLibraries,
        customBlockLibraries: project.customBlockLibraries?.map(
            (l) => `${l.source.owner}/${l.source.repo}`,
        ),
        package: project.selectedPackage,
    });

    const allLibraries = collectLibrarySources(
        project,
        projectBlockLibraries(project.selectedBlockLibraries, project.selectedPackage ?? ''),
        logger,
    );

    if (allLibraries.length > 0) {
        const result = await installWithBlockLibraries(
            githubFileOps,
            repoOwner,
            repoName,
            allLibraries,
            logger,
            inspectorEntries,
            report,
        );
        if (result.unreadLibraries?.length) {
            // The reset took their blocks out and could not put them back. Unrecorded, Check for
            // Updates offers them again; recorded, the missing folders would read as removed by hand
            // (EDS-85). Saved at the end of the reset. By repository: two libraries can share a name.
            const repoOf = ({ owner, repo }: AddonSource): string => `${owner}/${repo}`.toLowerCase();
            const unread = new Set(result.unreadLibraries.map((lib) => repoOf(lib.source)));
            project.installedBlockLibraries = project.installedBlockLibraries?.filter(
                (record) => !record.source || !unread.has(repoOf(record.source)),
            );
        }
    } else if (inspectorEntries.length > 0) {
        await installInspectorOnly(
            githubFileOps,
            repoOwner,
            repoName,
            project.selectedPackage,
            logger,
            report,
        );
    }
}

// ==========================================================
// Public API
// ==========================================================

/**
 * Step 1: Reset repository to template using bulk Git Tree operations.
 * Takes its file overrides from buildResetFileOverrides and pushes a single commit.
 * @param ownContent - the project's own DA.live content, read on a reset that keeps it
 * @returns Number of files reset and the template commit reset onto.
 */
export async function resetRepoToTemplate(
    params: EdsResetParams,
    context: HandlerContext,
    githubFileOps: GitHubFileOperations,
    report: (step: number, message: string) => void,
    ownContent: OwnContentReader,
): Promise<{
    filesReset: number;
    canonicalCodePatchResults?: CodePatchResult[];
    /** The template commit the repository now matches; absent when it could not be resolved. */
    templateCommitSha?: string;
    /** What the repository is built on now, read back after the reset (EDS-13f); absent when unread. */
    boilerplate?: StorefrontBoilerplate;
    /** Whether the build step's own fixes all landed (`bringStorefrontUpToDate`). */
    buildComplete: boolean;
    /** The commit the reset made; everything committed after it is checked on the site (`codeServed.ts`). */
    resetCommitSha: string;
    /** The settings the config.json in that commit was generated from. */
    publishedConfigs: Record<string, unknown>;
}> {
    const {
        repoOwner,
        repoName,
        daLiveOrg,
        daLiveSite,
        templateOwner,
        templateRepo,
        project,
        codePatches,
        codePatchSource,
    } = params;

    report(RESET_STEP.resettingCode, 'Resetting the repository');
    context.logger.info(`[EdsReset] Resetting repo using bulk tree operations`);

    // Determine the template revision to reset onto — the same commit project
    // creation records: the verified LKG for thin-layer storefronts, otherwise the
    // head of the template's branch (see resolveTemplateCommitSha for the LKG
    // fallback). An added demo resets to its source's own branch (D4: their code,
    // as it is); everything else uses `main`. The download is PINNED to the resolved
    // SHA, even for a branch reset, and that SHA is what the caller records as
    // `lastSyncedCommit`. Recording a head fetched separately from the download could
    // name a commit the repository does not match if the branch moved in between;
    // pinning makes the record exactly what was written.
    // When no SHA can be resolved the reset still proceeds from the branch (ADR-006 D1
    // proceed-and-warn) and returns no commit, so the old record is left alone.
    const templateBranch = project.demo?.source.branch ?? 'main';
    // An imported project goes back to its import's commit in its own repository (EDS-72), and
    // the update record is left alone: that commit is not one of the brand template's.
    const importCommit = project.importedFrom?.commit;
    const templateCommitSha = importCommit
        ? undefined
        : await resolveTemplateCommitSha(
              { templateOwner, templateRepo, codePatchSource, templateBranch },
              githubFileOps,
              context.logger,
          );
    const templateRef = importCommit ?? templateCommitSha ?? templateBranch;
    if (templateCommitSha) {
        context.logger.info(`[EdsReset] Pinning reset to ${templateCommitSha.substring(0, 7)}`);
    } else if (importCommit) {
        context.logger.info(`[EdsReset] Restoring the import, ${importCommit.substring(0, 7)}`);
    } else {
        context.logger.warn(
            `[EdsReset] Template commit unresolved — resetting from ${templateBranch}; synced commit not updated`,
        );
    }

    // Built once the template's revision is known: the label files read the template there.
    const template = { owner: templateOwner, repo: templateRepo, ref: templateRef };
    const { fileOverrides, stubPaths, publishedConfigs } =
        await buildResetFileOverrides(params, githubFileOps, template, context.logger, ownContent);

    // Canonical-phase code patches: apply BEFORE the bulk reset so patched
    // canonical files (`head.html`, `scripts/*.js`, etc.) land in the same
    // atomic Git Tree commit as `fileOverrides`. Block-targeting patches
    // run later in `executeEdsPipeline` after the block library install.
    // Non-fatal per ADR-006 D1; results are surfaced via the pipeline's
    // patchReport (callers pass it forward into `executeEdsPipeline`).
    let canonicalCodePatchResults: CodePatchResult[] | undefined;
    if (codePatches && codePatches.length > 0 && codePatchSource) {
        // Targets are read at the ref the reset commits, so a patched file is
        // the same version as the rest of the tree (EDS-51).
        canonicalCodePatchResults = await applyCanonicalCodePatches(
            fileOverrides,
            templateOwner,
            templateRepo,
            codePatches,
            codePatchSource,
            context.logger,
            templateRef,
        );
    }

    const resetResult = await githubFileOps.resetRepoToTemplate(
        templateOwner,
        templateRepo,
        repoOwner,
        repoName,
        fileOverrides,
        templateRef,
    );

    context.logger.info(
        `[EdsReset] Repository reset complete: ${resetResult.fileCount} files, commit ${resetResult.commitSha.substring(0, 7)}`,
    );
    report(RESET_STEP.resettingCode, `Reset ${resetResult.fileCount} files`);

    // The template's own label files hide the sheets the content copy writes at the
    // same paths (the B2B template's placeholders/checkout.json did, EDS-53). Only the
    // areas the source serves a sheet for: the label files above own the rest.
    await removeShadowingPlaceholderFiles(
        githubFileOps,
        { owner: repoOwner, repo: repoName, ref: resetResult.commitSha },
        stubPaths,
        context.logger,
    );

    await reinstallBlockLibraries(
        project,
        repoOwner,
        repoName,
        githubFileOps,
        context.logger,
        report,
    );

    // Bring the storefront up to Demo Builder's current fixes (EDS-62) and scripts — the
    // same step creation and a tested-boilerplate update run.
    // The code publish after it can miss these last commits (AEM's copy of the
    // repository lags a push), so the reset checks the site afterwards (`codeServed.ts`).
    //
    // Still non-fatal, but no longer silent. Reset is the path a user takes to
    // REPAIR a broken storefront, so a skip here mattered more than on create
    // and was the one reported least — the result was discarded entirely.
    // `report()` is the context-appropriate surface (UI progress or MCP output),
    // matching how the overlay-registration failure is surfaced on this path.
    const { smart404, current: buildComplete } = await bringStorefrontUpToDate(
        githubFileOps,
        repoOwner,
        repoName,
        params.byomOverlayUrl,
        context.logger,
        daLiveOrg,
        daLiveSite,
        { inspectorInstalled: true }, // installed with the block libraries above; loader → head.html
    );
    if (!smart404.installed && params.byomOverlayUrl) {
        context.logger.warn(
            `[EdsReset] Smart-404 handler not installed: ${smart404.reason ?? 'unknown reason'}`,
        );
        report(
            RESET_STEP.resettingCode,
            '⚠️ Smart-404 handler not installed — product pages may not recover on first visit',
        );
    }

    // Wire Quick Edit (Experience Workspace WYSIWYG dependency) into the
    // storefront's scripts/scripts.js + tools/quick-edit/quick-edit.js.
    // Brand-agnostic, idempotent, non-fatal. Mirrors the create path so a
    // reset reconciles Quick Edit wiring just like every other vendored file.
    await installQuickEdit(githubFileOps, repoOwner, repoName, context.logger);

    const boilerplate = await readRepoBoilerplate(githubFileOps, { owner: repoOwner, repo: repoName }, context.logger);

    return {
        ...(boilerplate.status === 'read' ? { boilerplate: boilerplate.value } : {}),
        filesReset: resetResult.fileCount,
        canonicalCodePatchResults,
        templateCommitSha,
        buildComplete,
        resetCommitSha: resetResult.commitSha,
        publishedConfigs,
    };
}
