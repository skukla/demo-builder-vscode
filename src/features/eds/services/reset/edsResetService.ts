/**
 * EDS Reset Service
 *
 * Shared service for resetting EDS projects to template state.
 * Used by both dashboard and projects-dashboard handlers to eliminate code duplication.
 *
 * The reset workflow:
 * 1. Reset repo to template (Git Tree API)
 * 2. Install block libraries
 * 3. Install inspector tagging
 * 4. Sync code to CDN
 * 5. Configure site permissions
 * 6. Update Configuration Service
 * 7. Publish config.json to CDN
 * 8. Clear + copy demo content to DA.live
 * 9. Create block library in DA.live
 * 10. Apply EDS settings
 * 11. Purge cache + publish content; then unpublish the pages left over from before
 *     (EDS-33: nothing is unpublished until the republish is done, so the site stays up);
 *     category pages + catalog menu re-written (EDS-24)
 * 12. (Optional) Redeploy API Mesh
 *
 * This file is the orchestration only. The steps live beside it: the repo reset
 * (`edsResetRepoHelper`), steps 4-5 (`edsResetCodeSyncStep`), 6-7
 * (`edsResetConfigStep`), 8-11 (`edsResetContentStep`) and the last steps with
 * the result (`edsResetFinalize`).
 *
 * @module features/eds/services/reset/edsResetService
 */

import { getGitHubServices } from '../../handlers/edsHelpers';
import { ConfigurationService } from '../configService/configurationService';
import { lostGrantsMessage } from '../configService/lostGrantsMessage';
import { DaLiveContentOperations } from '../daLive/daLiveContentOperations';
import type { TokenProvider } from '../daLive/daLiveOrgOperations';
import { knownGitHubPlain } from '../errorFormatters';
import { brokenLinksSentence } from '../storefront/brokenLinksRecord';
import { replaceFinishSetup } from '../storefront/codeStepRecord';
import { recordStorefrontBuilt } from '../storefront/storefrontChanges';
import { migrateStorefrontNamingIfNeeded } from '../storefront/storefrontNameMigration';
import { GitHubAppNotInstalledError } from '../types';
import { putBackCatalogMenu, takeOutCatalogMenu } from './edsResetCatalogMenu';
import { confirmResetCodeServed, republishCodeIfMissed, syncCodeAndPermissions } from './edsResetCodeSyncStep';
import {
    publishConfigAndRegisterSite,
    type ConfigStepServices,
} from './edsResetConfigStep';
import { runContentPipeline } from './edsResetContentStep';
import {
    finalizeReset,
    levelResetCopy,
    recordBoilerplate,
    recordPatchesRelease,
    recordSyncedCommit,
} from './edsResetFinalize';
import type { MeshRedeployDeps } from './edsResetMeshHelper';
import type { EdsResetParams, EdsResetProgress, EdsResetResult } from './edsResetParams';
import { takeOutProductPages, withLeftoverPages, withPageSentences } from './edsResetProductPages';
import { resetRepoToTemplate } from './edsResetRepoHelper';
import { forImportedProject } from './importedProjectReset';
import { withLostAdmins } from './resetCaveats';
import { agentDetailOf, thenKnownCause } from '@/core/utils/failureSentence';
import { plain, plainJoin, plainLine, plainName, type PlainText } from '@/core/utils/plainText';
import { RESET_BASE_STEPS, RESET_STEP, resetStageLabel } from '@/core/utils/resetStages';
import type { HandlerContext } from '@/types/handlers';
import type { Logger } from '@/types/logger';

/**
 * What a reset that threw says: the step it stopped at, as its progress named it, then the cause when
 * it is known. Only the first step is GitHub's alone, so only there is GitHub's table read.
 */
function stoppedAt(step: number, error: unknown): PlainText {
    const label = resetStageLabel(step);
    const where = label ? plainLine`The reset stopped at "${plainName(label)}".` : plain("The reset couldn't start.");
    return step === RESET_STEP.resettingCode
        ? thenKnownCause(where, error, knownGitHubPlain)
        : thenKnownCause(where, error);
}

/** Map an unknown caught error to a structured EdsResetResult. */
function handleResetError(error: unknown, step: number, logger: Logger): EdsResetResult {
    if (error instanceof GitHubAppNotInstalledError) {
        logger.info(`[EdsReset] GitHub App not installed: ${error.message}`);
        return {
            success: false,
            error: error.plain,
            errorType: 'GITHUB_APP_NOT_INSTALLED',
            errorDetails: { owner: error.owner, repo: error.repo, installUrl: error.installUrl },
        };
    }
    logger.error('[EdsReset] Reset failed', error as Error);
    return { success: false, error: stoppedAt(step, error), ...agentDetailOf(error) };
}

/**
 * Execute EDS project reset
 *
 * Resets the repository contents to match the template without deleting the repo.
 * This preserves the repo URL, settings, webhooks, and GitHub App installation.
 *
 * @param params - Reset parameters
 * @param context - Handler context with services
 * @param tokenProvider - Token provider for DA.live operations
 * @param onProgress - Optional progress callback
 * @returns Reset result
 */
export async function executeEdsReset(
    requested: EdsResetParams,
    context: HandlerContext,
    tokenProvider: TokenProvider,
    deps: MeshRedeployDeps,
    onProgress?: (progress: EdsResetProgress) => void,
    /**
     * Service seam for the config step, forwarded verbatim to
     * {@link publishConfigAndRegisterSite}. Production never passes it — see
     * {@link ConfigStepServices} for why it exists.
     */
    services?: ConfigStepServices,
): Promise<EdsResetResult> {
    // An imported project resets to its import, in its own repository (EDS-72 decision 1).
    const params = forImportedProject(requested);
    const { redeployMesh = false } = params;

    const baseSteps = RESET_BASE_STEPS;
    const totalSteps = redeployMesh ? baseSteps + 1 : baseSteps;
    let atStep = 0;
    const report = (step: number, message: string) => {
        atStep = step;
        onProgress?.({ step, totalSteps, message });
    };

    const { tokenService: githubTokenService, fileOperations: githubFileOps } =
        getGitHubServices(context.context.secrets);
    const daLiveContentOps = new DaLiveContentOperations(tokenProvider, context.logger);

    let filesReset = 0;
    let contentCopied = 0;
    // Said at the end, however the reset ends: nothing in the app can give these admins back.
    const lost: string[] = [];
    let configWritten = false;

    try {
        // Step 0: One-time DA/repo name migration for storefronts created on
        // pre-`7979493b` builds where the DA site name doesn't match the
        // GitHub repo name. No-op when they already match. Mutates
        // params.daLiveSite and project metadata in place when it runs so
        // the rest of the pipeline uses the new (matching) name.
        // Same seam as the config step below: one Config Service, one place to
        // supply it. `RegistrarConfigService` declares both methods, so it satisfies
        // the migration's narrower `MigrationConfigService` too.
        const configServiceForMigration =
            services?.configService ?? new ConfigurationService(tokenProvider, context.logger);
        const migrationResult = await migrateStorefrontNamingIfNeeded(
            params,
            params.project,
            daLiveContentOps,
            configServiceForMigration,
            context.logger,
        );
        lost.push(...(migrationResult.lostGrants ?? []));
        if (migrationResult.error) {
            const { error, agentDetail } = migrationResult;
            return withLostAdmins({ success: false, error, ...(agentDetail ? { agentDetail } : {}) }, lost, configWritten);
        }
        if (migrationResult.lostGrants?.length) {
            report(
                0,
                `⚠️ ${lostGrantsMessage(migrationResult.lostGrants, plain('Storefront name migration completed'))}`,
            );
        }

        // Step 1: Reset repo to template
        const repoResetResult = await resetRepoToTemplate(
            params,
            context,
            githubFileOps,
            report,
            daLiveContentOps.sourceOps,
        );
        filesReset = repoResetResult.filesReset;

        // Steps 4-5: Sync code to CDN + configure permissions
        const { codeError } = await syncCodeAndPermissions(
            params,
            context,
            githubTokenService,
            tokenProvider,
            report,
        );

        const siteConfig = await publishConfigAndRegisterSite(
            params,
            githubTokenService,
            tokenProvider,
            context.logger,
            report,
            services,
        );
        configWritten = siteConfig.configWritten;
        lost.push(...(siteConfig.lostGrants ?? []));
        // The first publish failed; the site is registered now (owner, 2026-10-22).
        const codeNotPublished = await republishCodeIfMissed(
            params,
            codeError,
            { githubTokenService, tokenProvider, logger: context.logger },
            report,
        );

        // Out before the content is re-copied: category pages (EDS-24), product pages (EDS-26).
        const clients = { daLiveContentOps, githubFileOps, githubTokenService, tokenProvider };
        const catalogMenuSite = await takeOutCatalogMenu(params, context, clients, report);
        const productPages = await takeOutProductPages(
            params,
            context,
            { ...clients, daLiveContentOps: daLiveContentOps.sourceOps },
            report,
        );

        // Steps 8-11: Content Pipeline (with DA.live re-auth retry)
        const content = await runContentPipeline(
            params,
            repoResetResult,
            daLiveContentOps,
            githubFileOps,
            githubTokenService,
            tokenProvider,
            context,
            report,
        );
        contentCopied = content.contentCopied;
        const catalogMenu = await putBackCatalogMenu(params, catalogMenuSite, context.logger, report);
        // After the content copy, so AEM has had minutes to catch up with the last commits.
        const served = await confirmResetCodeServed(
            params,
            repoResetResult.resetCommitSha,
            { githubFileOps, githubTokenService, tokenProvider, logger: context.logger },
            report,
        );
        recordSyncedCommit(params.project, repoResetResult.templateCommitSha, context.logger);
        await recordPatchesRelease(params.project, context.logger);
        recordBoilerplate(params.project, repoResetResult.boilerplate);
        // Built the way Demo Builder builds storefronts now: no "Needs reset" (saved below).
        // Code the site does not serve yet is Republish's to fix, as its warning says, not a
        // reason to reset again (walk F208).
        recordStorefrontBuilt(params.project, repoResetResult.buildComplete);
        // What the reset left to finish replaces the record: a clean reset leaves no step (PL-101).
        replaceFinishSetup(params.project, {
            codeNotServed: served.files,
            codeNotPublished: codeNotPublished !== undefined,
            ...(siteConfig.configWritten
                ? {}
                : { siteConfigNotWritten: { refused: siteConfig.refused === true } }),
            settingsNotPublished: siteConfig.settingsNotPublished === true,
        });

        // Every write to the repository is done: bring the local copy up to it (EDS-133).
        await levelResetCopy(params, githubTokenService, context.logger);

        // Steps 11-12: CDN verification + optional mesh redeploy + state persistence
        const result = await finalizeReset(
            params,
            context,
            report,
            filesReset,
            contentCopied,
            deps,
            configWritten,
            repoResetResult.publishedConfigs,
        );
        const sentences = { catalogMenu, productPages };
        const withSentences = withPageSentences(result, sentences);
        // The same object when there is nothing to add, as withPageSentences keeps it.
        const warned = content.pipelineWarnings.length > 0
            ? { ...withSentences, pipelineWarnings: content.pipelineWarnings }
            : withSentences;
        const notOnSite = plainJoin([codeNotPublished, served.sentence].filter((line) => line !== undefined));
        const withCode = notOnSite ? { ...warned, codeNotPublished: notOnSite } : warned;
        const linksNote = brokenLinksSentence(content.brokenLinks);
        const withLinks = linksNote ? { ...withCode, brokenLinks: linksNote } : withCode;
        return withLostAdmins(withLeftoverPages(withLinks, content.leftoverPages), lost, configWritten);
    } catch (error) {
        return withLostAdmins(handleResetError(error, atStep, context.logger), lost, configWritten);
    }
}
