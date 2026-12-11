/**
 * Project Creation — the EDS phases.
 *
 * Post-clone metadata population (Phase 2 tail), config.json sync to GitHub +
 * CDN (Phase 5), and DA.live content setup with the B2B-readiness advisory
 * (Phase 5b). Extracted from `executor.ts` (2026-08-23 god-file
 * decomposition).
 *
 * @module features/project-creation/handlers/executorEdsPhase
 */

import * as fs from 'fs';
import * as path from 'path';
import type { ProgressTracker } from './shared';
import { COMPONENT_IDS } from '@/core/constants';
import { andList } from '@/core/utils/andList';
import { parseGitHubUrl } from '@/core/utils/githubUrlParser';
import { OPERATION_STAGES } from '@/core/utils/operationStages';
import { PlainError, plain } from '@/core/utils/plainText';
import { showPlainWarning } from '@/core/vscode/plainNotice';
import { buildCommerceEndpoints } from '@/features/ai/server/commerceEndpointsTool';
import { catalogMenuSiteFor } from '@/features/ai/server/storefrontPages';
import { projectBlockLibraries } from '@/features/components/services/blockLibraryLoader';
import { getGitHubServices } from '@/features/eds/handlers/edsServiceCache';
import { detectB2bReadiness } from '@/features/eds/services/b2bReadinessDetection';
import { writeBlocksNeedingExamples } from '@/features/eds/services/blockLibrary/examplesNeededRecord';
import { authoredSheetRefresh } from '@/features/eds/services/catalogMenu/authoredSheetRefresh';
import { syncConfigToRemote } from '@/features/eds/services/configSyncService';
import { readPatchesRelease } from '@/features/eds/services/patches/lkgReader';
import { writeBrokenLinks } from '@/features/eds/services/storefront/brokenLinksRecord';
import { replaceFinishSetup } from '@/features/eds/services/storefront/codeStepRecord';
import { describeScope, parseStorefrontConfigJson, scopesMatch } from '@/features/eds/services/storefront/servedStorefrontConfig';
import { otherProjectsPublishingTo } from '@/features/eds/services/storefront/sharedRepoProjects';
import { recordStorefrontBuilt } from '@/features/eds/services/storefront/storefrontChanges';
import { readRepoBoilerplate } from '@/features/eds/services/storefront/storefrontOrigin';
import { extractConfigParamsFromConfigs } from '@/features/eds/services/storefrontConfigParams';
import { resolveTemplateCommitSha } from '@/features/eds/services/templateCommitResolver';
import { ensureEdsContent } from '@/features/project-creation/services/edsContentSetup';
import { type StepFailure, stepFailureOf } from '@/features/project-creation/services/stepFailure';
import type { HandlerContext } from '@/types/handlers';
import type { ProjectImportedFrom } from '@/types/projectFile';
import type { ProjectCreationConfig } from '@/types/webviewRequests';

/**
 * The import path's hook before its bulk publish: refresh a live authored-pages sheet
 * (EDS-61, `authoredSheetRefresh.ts`), so a site whose published sheet is still live gets
 * it current before every page is previewed. Nothing without a project or a storefront.
 */
function authoredSheetHookFor(
    context: HandlerContext,
    project: import('@/types/base').Project | undefined,
): { beforeContentPublish?: () => Promise<void> } {
    const site = project ? catalogMenuSiteFor(context, project) : null;
    return project && site
        ? { beforeContentPublish: authoredSheetRefresh(project, site, context.logger, '[EDS Content]') }
        : {};
}

/**
 * What an imported project records (EDS-72 decisions 1 and 3): the import, with the commit setup
 * pushed the bundle's files as, so Reset can restore it. The bundle's path is this machine's and
 * stays out. Nothing when setup made no repository from a bundle.
 */
function importRecordOf(typedConfig: ProjectCreationConfig): ProjectImportedFrom | undefined {
    const made = typedConfig.edsConfig?.bundleImport;
    if (!typedConfig.importedFrom || !made) return undefined;
    const { bundlePath: _onThisMachine, ...importedFrom } = typedConfig.importedFrom;
    const { templateBase: _inLastSyncedCommit, patchesRelease: _inMetadata, ...record } = made;
    return { ...importedFrom, ...record };
}

/** Record the import on an imported project; any other project is left as it is. */
function recordImport(project: import('@/types/base').Project, typedConfig: ProjectCreationConfig): void {
    const imported = importRecordOf(typedConfig);
    if (imported) project.importedFrom = imported;
}

/**
 * What the wizard's storefront setup found, recorded on the project it made. Each only when
 * setup reported it: an edit runs no setup, and must not wipe the record.
 */
function recordWhatSetupFound(
    project: import('@/types/base').Project,
    edsConfig: NonNullable<ProjectCreationConfig['edsConfig']>,
): void {
    // Links to pages the source lacks too, kept on the project.
    if (edsConfig.brokenLinks?.length) writeBrokenLinks(project, edsConfig.brokenLinks);
    // The blocks the DA.live block list left on a placeholder: the Draft Examples tile's count.
    writeBlocksNeedingExamples(project, edsConfig.blocksNeedingExamples);
    // Built the way Demo Builder builds storefronts now: the "Needs reset" status reads it.
    if (typeof edsConfig.storefrontBuildComplete === 'boolean') {
        recordStorefrontBuilt(project, edsConfig.storefrontBuildComplete);
        // Setup built it: what it left to finish replaces the record (PL-101).
        replaceFinishSetup(project, {
            codeNotServed: edsConfig.codeNotServed,
            siteConfigNotWritten: edsConfig.siteConfigNotWritten,
        });
    }
}

/**
 * The template version updates count from. An imported project's code was built on the
 * sender's template commit, not today's: updates count from that one, or Adobe's changes made
 * in between are never offered (F252). Every other storefront asks the resolver.
 */
async function syncedCommitOf(
    edsConfig: NonNullable<ProjectCreationConfig['edsConfig']>,
    templateBranch: string | undefined,
    fileOperations: Parameters<typeof resolveTemplateCommitSha>[1],
    context: HandlerContext,
): Promise<string | undefined> {
    const senderBase = edsConfig.bundleImport?.templateBase;
    if (senderBase) return senderBase;
    return resolveTemplateCommitSha(
        { ...edsConfig, ...(templateBranch ? { templateBranch } : {}) },
        fileOperations,
        context.logger,
    );
}

/**
 * The patches release a thin-layer storefront was built from. An imported project's code was built
 * from the sender's release: recording today's would hide every release published in between
 * (F255). Every other storefront reads the release this session works from.
 */
async function patchesReleaseOf(
    edsConfig: NonNullable<ProjectCreationConfig['edsConfig']>,
    lkgSource: Parameters<typeof readPatchesRelease>[0],
    context: HandlerContext,
): Promise<string | undefined> {
    return edsConfig.bundleImport?.patchesRelease ?? readPatchesRelease(lkgSource, context.logger);
}

/**
 * Populate EDS-specific metadata on the component instance after cloning.
 */
export async function populateEdsMetadata(
    context: HandlerContext,
    project: import('@/types/base').Project,
    typedConfig: ProjectCreationConfig,
    isEdsStack: boolean,
): Promise<void> {
    const instanceKeys = Object.keys(project.componentInstances || {});
    context.logger.debug(
        `[Project Creation] Component instances after clone: [${instanceKeys.join(', ')}]`,
    );
    context.logger.debug(
        `[Project Creation] EDS metadata check: isEdsStack=${isEdsStack}, hasEdsConfig=${!!typedConfig.edsConfig}`,
    );

    if (!isEdsStack || !typedConfig.edsConfig) return;

    context.logger.debug(
        `[Project Creation] EDS config values: repoUrl=${typedConfig.edsConfig.repoUrl}, githubOwner=${typedConfig.edsConfig.githubOwner}, repoName=${typedConfig.edsConfig.repoName}`,
    );

    const edsInstance = project.componentInstances?.[COMPONENT_IDS.EDS_STOREFRONT];
    if (!edsInstance) {
        context.logger.warn(
            `[Project Creation] EDS instance NOT found for key "${COMPONENT_IDS.EDS_STOREFRONT}" - metadata NOT populated`,
        );
        return;
    }

    // Derive githubRepo from repoUrl or explicit owner/name
    const repoInfo = typedConfig.edsConfig.repoUrl
        ? parseGitHubUrl(typedConfig.edsConfig.repoUrl)
        : null;
    const githubRepo = repoInfo
        ? `${repoInfo.owner}/${repoInfo.repo}`
        : typedConfig.edsConfig.githubOwner && typedConfig.edsConfig.repoName
          ? `${typedConfig.edsConfig.githubOwner}/${typedConfig.edsConfig.repoName}`
          : undefined;

    // Fetch template commit SHA for future update detection. For thin-layer
    // packages this reads the patches-repo LKG; for legacy/forked packages
    // it falls through to template HEAD. The lkgSource — when set — is
    // persisted alongside so the update checker can compare against the
    // same LKG file the create flow consulted. Reset records through the
    // same resolver, so a reset storefront and a fresh one agree. An added demo's
    // code may live on a branch other than main; the update check and the
    // baseline commit both read that branch.
    const templateBranch = typedConfig.demo?.source.branch;
    const { fileOperations } = getGitHubServices(context.context.secrets);
    const lastSyncedCommit = await syncedCommitOf(typedConfig.edsConfig, templateBranch, fileOperations, context);
    // What the new repository was built on (EDS-13f), read from the repository
    // itself, so a shipped brand, a saved package and a colleague's demo all
    // answer the same way. A failed read records nothing rather than a guess.
    const [owner, repo] = (githubRepo ?? '').split('/');
    const boilerplateRead = owner && repo
        ? await readRepoBoilerplate(fileOperations, { owner, repo }, context.logger)
        : undefined;
    const boilerplate = boilerplateRead?.status === 'read' ? boilerplateRead.value : undefined;

    const templateOwner = typedConfig.edsConfig.templateOwner;
    const templateRepo = typedConfig.edsConfig.templateRepo;
    const lkgSource = typedConfig.edsConfig.codePatchSource
        ? {
              owner: typedConfig.edsConfig.codePatchSource.owner,
              repo: typedConfig.edsConfig.codePatchSource.repo,
              // Carry lkgFile when present (b2b case) so update checks against
              // multi-canonical patches repos read the right per-ledger file.
              ...(typedConfig.edsConfig.codePatchSource.lkgFile
                  ? { lkgFile: typedConfig.edsConfig.codePatchSource.lkgFile }
                  : {}),
          }
        : undefined;

    const patchesRelease = lkgSource
        ? await patchesReleaseOf(typedConfig.edsConfig, lkgSource, context)
        : undefined;

    edsInstance.metadata = {
        ...edsInstance.metadata,
        repoUrl: typedConfig.edsConfig.repoUrl,
        githubRepo,
        daLiveOrg: typedConfig.edsConfig.daLiveOrg,
        daLiveSite: typedConfig.edsConfig.daLiveSite,
        templateOwner,
        templateRepo,
        ...(templateBranch ? { templateBranch } : {}),
        lastSyncedCommit,
        ...(lkgSource ? { lkgSource } : {}),
        ...(patchesRelease ? { patchesRelease } : {}),
        ...(boilerplate ? { boilerplate } : {}),
    };
    recordWhatSetupFound(project, typedConfig.edsConfig);
    recordImport(project, typedConfig);
    await context.stateManager.saveProject(project);
    context.logger.debug(
        `[Project Creation] Populated EDS metadata for ${COMPONENT_IDS.EDS_STOREFRONT}: githubRepo=${edsInstance.metadata?.githubRepo}`,
    );
}

/**
 * Phase 5: Sync EDS config.json to GitHub and publish to CDN.
 */
export async function syncEdsConfigToRemote(
    context: HandlerContext,
    project: import('@/types/base').Project,
    typedConfig: ProjectCreationConfig,
    isEdsStack: boolean,
    edsComponentPath: string,
    progressTracker: ProgressTracker,
    /** The settings config.json was generated from, never the project's as they are now (EDS-76). */
    publishedConfigs: Record<string, unknown>,
): Promise<void> {
    const edsSetupCompleteForSync = !!typedConfig.edsConfig?.preflightComplete;

    if (!isEdsStack || !edsSetupCompleteForSync) {
        logPhase5SkipReason(context, isEdsStack, typedConfig);
        return;
    }

    // Republish's step for the same job (progress vocabulary, owner 2026-10-16).
    progressTracker(OPERATION_STAGES.publishingSettings.label, 92, 'Uploading settings');

    const repoUrl = typedConfig.edsConfig?.repoUrl;
    if (!repoUrl) {
        context.logger.warn('[Phase 5] No repo URL available, skipping config sync');
        return;
    }

    const repoInfo = parseGitHubUrl(repoUrl);
    if (!repoInfo) {
        context.logger.warn('[Phase 5] Could not parse repo URL, skipping config sync');
        return;
    }

    // A repository another project here already uses keeps its config.json: the file holds one
    // Commerce endpoint, and pushing this project's pointed the other's live storefront away from
    // its API mesh (owner, 2026-11-20: an agent's create onto Scratch 1028's repository did).
    const sharing = await otherProjectsPublishingTo(
        context.stateManager,
        `${repoInfo.owner}/${repoInfo.repo}`,
        project.path,
    );
    if (sharing.length > 0) {
        context.logger.info(
            `[Phase 5] Left config.json in ${repoInfo.owner}/${repoInfo.repo} as it is: ${andList(sharing)} also uses the repository`,
        );
        return;
    }

    validateConfigJson(edsComponentPath, project);

    context.logger.info(`[Phase 5] Syncing config.json to ${repoInfo.owner}/${repoInfo.repo}`);

    const syncResult = await syncConfigToRemote({
        componentPath: edsComponentPath,
        repoOwner: repoInfo.owner,
        repoName: repoInfo.repo,
        logger: context.logger,
        secrets: context.context.secrets,
        authManager: context.authManager,
        onProgress: (message) =>
            progressTracker(OPERATION_STAGES.publishingSettings.label, 94, message),
        verifyBlockLibrary: true,
    });

    if (!syncResult.success) {
        throw new PlainError(
            plain(
                'Commerce configuration failed: Could not sync config.json to GitHub. The storefront is live but Commerce features will not work.',
            ),
            `Commerce configuration failed: Could not sync config.json to GitHub. ` +
                `The storefront is live but Commerce features will not work. ` +
                // The raw words: creation's pause offers Retry by them (`classifyTransience`).
                `Error: ${syncResult.agentDetail ?? syncResult.error}`,
        );
    }

    context.logger.info(
        `[Phase 5] Config synced: GitHub=${syncResult.githubPushed}, CDN=${syncResult.cdnPublished}, ` +
            `BlockLibrary=${syncResult.blockLibraryVerified ?? 'n/a'}`,
    );

    const { updateStorefrontState } = await import(
        '@/features/eds/services/storefront/storefrontStalenessDetector'
    );
    updateStorefrontState(project, publishedConfigs);
    project.edsStorefrontStatusSummary = 'published';
    await context.stateManager.saveProject(project);
}

/**
 * Log reason for skipping Phase 5 config sync.
 */
function logPhase5SkipReason(
    context: HandlerContext,
    isEdsStack: boolean,
    typedConfig: ProjectCreationConfig,
): void {
    if (!isEdsStack) {
        context.logger.debug('[Phase 5] Skipped - not an EDS stack');
    } else if (!typedConfig.edsConfig) {
        context.logger.debug('[Phase 5] Skipped - edsConfig not set');
    } else if (!typedConfig.edsConfig.preflightComplete) {
        context.logger.debug('[Phase 5] Skipped - preflight not completed');
    }
}

/**
 * Validate config.json exists, is valid JSON and names the project's store before syncing.
 */
function validateConfigJson(edsComponentPath: string, project: import('@/types/base').Project): void {
    const configJsonPath = path.join(edsComponentPath, 'config.json');
    if (!fs.existsSync(configJsonPath)) {
        throw new PlainError(
            plain('Commerce configuration failed: config.json was not written.'),
            `Commerce configuration failed: config.json not found at ${configJsonPath}. ` +
                `Config generation may have failed in Phase 4.`,
        );
    }

    let configJson: unknown;
    try {
        configJson = JSON.parse(fs.readFileSync(configJsonPath, 'utf-8'));
    } catch (parseError) {
        throw new PlainError(
            plain('Commerce configuration failed: config.json is invalid JSON.'),
            `Commerce configuration failed: config.json is invalid JSON. ` +
                `Error: ${(parseError as Error).message}`,
        );
    }
    checkConfigJsonStore(configJson, project);
}

/**
 * The store config.json names must be the one the project's settings name, which is
 * also the one Demo Builder plans category pages for (`buildCommerceEndpoints`, the
 * catalog menu's own request). The product page service looks categories up with the
 * served file's headers, so a file naming another store makes every planned page a
 * 404 (EDS-120, EDS-114: beta.153 wrote an agent's file from the raw request).
 */
function checkConfigJsonStore(configJson: unknown, project: import('@/types/base').Project): void {
    const written = parseStorefrontConfigJson(configJson);
    if (!written) return;
    // The headers, not `.scope`: they carry the generator's fallback codes (base / default)
    // that a project with no store codes is written with, so such a project still matches.
    const plannedHeaders = buildCommerceEndpoints(project).headers;
    const planned = parseStorefrontConfigJson({ public: { default: { headers: plannedHeaders } } });
    if (!planned || scopesMatch(written.scope, planned.scope)) return;
    throw new PlainError(
        plain("The storefront's settings file names a different store than the project. It was not published."),
        `config.json names the store ${describeScope(written.scope)}; the project's settings name ` +
            `${describeScope(planned.scope)}. Not pushed.`,
    );
}

/**
 * Phase 5b: Ensure EDS content is set up (DA.live content for imports/creations).
 */
export async function setupEdsContent(
    context: HandlerContext,
    typedConfig: ProjectCreationConfig,
    isEdsStack: boolean,
    progressTracker: ProgressTracker,
    /** Receives the copy's broken links, recorded on the project. */
    project?: import('@/types/base').Project,
): Promise<StepFailure | undefined> {
    if (!isEdsStack || !typedConfig.edsConfig?.contentSource || !typedConfig.edsConfig?.repoUrl) {
        return undefined;
    }

    // B2B-readiness advisory (proceed-and-warn): a B2B-code storefront against a
    // backend without B2B enabled renders an empty B2B account experience. The
    // builder cannot enable B2B (no API — it's a backend prerequisite), so warn
    // only on a definitive negative; 'unknown' (older/SaaS schema) stays silent.
    if (typedConfig.edsConfig.templateRepo === 'boilerplate-b2b-template') {
        // Reuse the canonical config reader (same one componentConfigFiles /
        // catalogPrewarmService use) — the GraphQL endpoint is already collected
        // as a project config setting; don't re-derive it. meshEndpoint omitted so
        // we probe the raw Commerce GraphQL the backend exposes.
        const { commerceEndpoint } = extractConfigParamsFromConfigs(
            typedConfig.componentConfigs as
                | Record<string, Record<string, string | number | boolean | undefined>>
                | undefined,
            undefined,
            typedConfig.components?.backend,
        );
        if (commerceEndpoint && (await detectB2bReadiness(commerceEndpoint)) === 'disabled') {
            const msg = plain(
                'This B2B storefront is connected to a Commerce backend that does not have B2B enabled. The B2B account features (company, quotes, purchase orders, requisition lists) will not appear until B2B is enabled on the backend (Admin → Stores → Configuration → General → B2B Features → Enable Company).',
            );
            context.logger.warn(`[Phase 5b] ${msg}`);
            void showPlainWarning(msg);
        }
    }

    try {
        const contentCopied = await ensureEdsContent(
            {
                repoUrl: typedConfig.edsConfig.repoUrl,
                daLiveOrg: typedConfig.edsConfig.daLiveOrg,
                daLiveSite: typedConfig.edsConfig.daLiveSite,
                contentSource: typedConfig.edsConfig.contentSource,
                accountContentSource: typedConfig.edsConfig.accountContentSource,
                contentPatches: typedConfig.edsConfig.contentPatches,
                contentPatchSource: typedConfig.edsConfig.contentPatchSource,
                blockLibraries: projectBlockLibraries(
                    typedConfig.selectedBlockLibraries, typedConfig.selectedPackage ?? '',
                ),
                demoContentSource: project?.demo?.contentSource,
            },
            {
                logger: context.logger,
                secrets: context.context.secrets,
                extensionContext: context.context,
                onBrokenLinks: (links) => {
                    if (project) writeBrokenLinks(project, links);
                },
                onBlocksNeedingExamples: (ids) => {
                    if (project) writeBlocksNeedingExamples(project, ids);
                },
                ...authoredSheetHookFor(context, project),
            },
            // Reset's steps for the same work; they have no place in creation's own
            // count, because they run only when the storefront has no content yet.
            (stage, step) => progressTracker(stage, 95, step),
        );

        if (contentCopied) {
            context.logger.info('[Phase 5b] Storefront content populated and published');
            if (project) await context.stateManager.saveProject(project);
        }
        return undefined;
    } catch (error) {
        // It used to end here on a log line, and the run said "Project Created" over a
        // storefront with no pages. Now the run pauses on it (F307).
        context.logger.warn(`[Phase 5b] Content setup failed: ${(error as Error).message}`);
        return stepFailureOf(CONTENT_NOT_COPIED);
    }
}

const CONTENT_NOT_COPIED = plain(
    "The storefront's pages could not be copied. Check that DA.live and GitHub are signed in, then try again.",
);
