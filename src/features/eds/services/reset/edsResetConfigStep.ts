/**
 * Reset steps 6-7: publish `config.json` to the CDN, then register the site.
 *
 * Extracted from `edsResetService` to keep that file to orchestration. This step
 * carries most of the reset's error nuance, and all of it is load-bearing —
 * see the comments inline.
 *
 * @module features/eds/services/reset/edsResetConfigStep
 */

import {
    surfaceOverlayRegistrationFailure,
    byomRegistrationFailureMessage,
} from '../../handlers/edsHelpers';
import { logConfigAccessState } from '../configService/configAccessRecovery';
import { ConfigurationService } from '../configService/configurationService';
import { lostGrantsMessage } from '../configService/lostGrantsMessage';
import { buildSiteConfigParams } from '../configService/siteConfigParams';
import {
    registerSiteConfig,
    type RegistrarConfigService,
} from '../configService/siteConfigRegistrar';
import type { TokenProvider } from '../daLive/daLiveOrgOperations';
import type { GitHubTokenService } from '../github/githubTokenService';
import type { HelixCodePreview } from '../helix/helixCapabilities';
import { HelixService } from '../helix/helixService';
import { previewCodeRetryingOnce } from '../helix/previewCodeRetryingOnce';
import { DaLiveAuthError } from '../types';
import type { EdsResetParams } from './edsResetParams';
import { plain } from '@/core/utils/plainText';
import { RESET_STEP } from '@/core/utils/resetStages';
import { STOREFRONT_JOBS } from '@/core/utils/storefrontJobs';
import type { Logger } from '@/types/logger';

/**
 * Service seam. Defaults to the two services this step builds from the credentials
 * it is given; production never passes it.
 *
 * Both are STATELESS — credentials arrive at construction and are never mutated —
 * so ADR-015 leaves the construction here. What it cost was test design: a suite
 * that cannot hand them in has to `jest.mock` both modules, which is the wall
 * ADR-016 lists for this file.
 *
 * Helix arrives as a FACTORY rather than an instance, deliberately. The property
 * this step's suite pins is that the DA.live tokenProvider reaches the Helix
 * CONSTRUCTOR — without it the CDN keeps serving a stale config.json (401, seen
 * live 2026-08-15). An instance seam would make that property untestable, because
 * construction is what carries the token. The factory keeps it assertable without
 * a module mock.
 */
export interface ConfigStepServices {
    makeHelix?: (
        logger: Logger,
        githubTokenService: GitHubTokenService,
        tokenProvider: TokenProvider
    ) => HelixCodePreview;
    configService?: RegistrarConfigService;
}

/** What steps 6-7 did, as the reset needs it for its result and its Finish Setup steps. */
export interface ConfigStepResult {
    /** The site configuration was written. */
    configWritten: boolean;
    /** Masked addresses whose admin grants could not be handed back. */
    lostGrants?: string[];
    /** The write was refused (403): the caller holds no admin role on the site's configuration. */
    refused?: true;
    /** config.json was not published, so the live site still serves the previous settings. */
    settingsNotPublished?: true;
}

/**
 * Steps 6-7: Publish config.json to CDN and register site with Configuration Service.
 *
 * Step 6 (config.json publish) runs before Config Service registration so the bulk
 * code sync (previewCode '/*') has fully settled before we write to the Config Service.
 * The bulk sync is async on Helix's side and can race with a Config Service write if
 * we register immediately after.
 *
 * Step 7 (Config Service registration) runs after all code sync operations to avoid
 * a race where Helix's async bulk processing overwrites or clears the Config Service entry.
 *
 * UNVERIFIED (noted 2026-10-22): no measurement of that race is recorded anywhere;
 * the order is kept on the owner's decision, not on evidence. What IS measured is
 * the cost of it — a site with no config refuses the code publish ("config for site
 * not found", scratch-1022) — so the reset publishes the code again after this step
 * when the first publish failed (`republishCodeIfMissed` in `edsResetCodeSyncStep`).
 */
export async function publishConfigAndRegisterSite(
    {
        repoOwner,
        repoName,
        daLiveOrg,
        byomOverlayUrl,
    }: Pick<EdsResetParams, 'repoOwner' | 'repoName' | 'daLiveOrg' | 'byomOverlayUrl'>,
    githubTokenService: GitHubTokenService,
    tokenProvider: TokenProvider,
    logger: Logger,
    report: (step: number, message: string) => void,
    /** Service seam — see {@link ConfigStepServices}. Production never passes it. */
    services?: ConfigStepServices,
): Promise<ConfigStepResult> {
    // Reported on the RESULT, not just the progress line. Steps 8-11 overwrite
    // that line within seconds, so a run that skipped this write used to end with
    // '"<project>" reset successfully' — repo rewritten, PDPs dead, user misled.
    //
    // Deliberately uninitialised: every route below assigns it, so an initial value
    // could never be observed (a mutation run proved the `true` that used to sit here
    // was dead).
    let configWritten: boolean;
    let lostGrants: string[] | undefined;
    // What the reset leaves as Finish Setup steps (PL-101): said on the result, never only logged.
    let refused = false;
    let settingsNotPublished = false;
    const leftovers = () => ({
        ...(refused ? { refused: true as const } : {}),
        ...(settingsNotPublished ? { settingsNotPublished: true as const } : {}),
    });

    // Step 6: Publish config.json to CDN.
    // The tokenProvider IS required. A comment here used to claim the GitHub
    // token sufficed; that stopped being true once storefront setup began
    // pinning a site admin, which sets `requireAuth: "auto"` and makes Helix
    // admin refuse anything but the DA.live bearer. Without it this 401s and
    // the CDN keeps serving a stale config.json (seen live 2026-08-15).
    report(RESET_STEP.publishingCodeAndSettings, 'Publishing the settings');
    logger.info(`[EdsReset] Publishing config.json to CDN for ${repoOwner}/${repoName}`);
    const makeHelix =
        services?.makeHelix ??
        ((l: Logger, gh: GitHubTokenService, tp: TokenProvider) => new HelixService(l, gh, tp));
    const helixServiceForCode = makeHelix(logger, githubTokenService, tokenProvider);
    try {
        // Once more before the settings become a Finish Setup step (PL-101); a refusal is not retried.
        await previewCodeRetryingOnce(
            helixServiceForCode,
            { owner: repoOwner, repo: repoName, path: '/config.json' },
            logger,
        );
        logger.info('[EdsReset] config.json published to CDN');
        report(RESET_STEP.publishingCodeAndSettings, 'Settings published');
    } catch (configError) {
        logger.warn(`[EdsReset] Failed to publish config.json: ${(configError as Error).message}`);
        report(RESET_STEP.publishingCodeAndSettings, 'Settings publish failed');
        settingsNotPublished = true;
    }

    // Step 7: Update Configuration Service with current content source.
    // Folder mapping is intentionally NOT configured — deprecated by Adobe
    // (see aem.live/developer/byom). CitiSignal handles /products/{sku} via client-side routing.
    report(RESET_STEP.publishingCodeAndSettings, STOREFRONT_JOBS.updatingSiteConfig);
    // Same telegraph as the create path: state access before the write that
    // depends on it, so a reset log explains itself.
    await logConfigAccessState(tokenProvider, { owner: repoOwner, repo: repoName }, logger);
    const configService =
        services?.configService ?? new ConfigurationService(tokenProvider, logger);
    try {
        // The SAME protocol the wizard runs — 409→update, 401→re-auth, 403→wait
        // out admin-role propagation. This path used to have its own retry helper
        // that handled only the 403, so a reset (the path used to REPAIR a broken
        // storefront) got no 409 or 401 handling at all.
        const outcome = await registerSiteConfig({
            configurationService: configService,
            siteParams: buildSiteConfigParams(repoOwner, repoName, daLiveOrg, byomOverlayUrl),
            // Carries the publish-key re-mint. Before it moved into the registrar
            // this path wrote the config — destroying the key — and never minted a
            // new one, so every reset silently killed runtime PDP self-heal.
            tokenProvider,
            logger,
            retryOn403: true,
            // Once more before the write becomes a Finish Setup step (PL-101).
            retryOnceOnFailure: true,
            onProgress: (message) => report(RESET_STEP.publishingCodeAndSettings, message),
        });
        lostGrants = outcome.lostGrants;
        if (lostGrants?.length) {
            report(RESET_STEP.publishingCodeAndSettings, `⚠️ ${lostGrantsMessage(lostGrants, plain('Site configuration updated'))}`);
        }
        const configResult = {
            success: outcome.registered,
            statusCode: outcome.statusCode,
            error: outcome.registered
                ? undefined
                : (outcome.error ?? `registration failed (${outcome.statusCode ?? 'unknown'})`),
        };
        configWritten = configResult.success;
        refused = !configResult.success && configResult.statusCode === 403;
        if (configResult.success) {
            logger.info('[EdsReset] Configuration Service updated');
            report(RESET_STEP.publishingCodeAndSettings, 'Site config updated');
        } else if (byomOverlayUrl) {
            // The overlay rides in this same config write. A failure here leaves
            // PDPs resolving against da.live (404). Log-only helper (headless-safe);
            // report() is the context-appropriate surface (UI progress or MCP tool
            // output).
            //
            // Both lines come from the SAME helper — literally, not by paraphrase.
            // A hand-written copy of the 403 advice lived here and had already
            // drifted from the constant once (it still said "re-install the
            // GitHub App", the remedy the constant was written to replace). Two
            // remedy texts one line apart is the drift, not the fix for it.
            surfaceOverlayRegistrationFailure(logger, undefined, configResult.statusCode);
            report(RESET_STEP.publishingCodeAndSettings, `⚠️ ${byomRegistrationFailureMessage(configResult.statusCode)}`);
        } else {
            logger.warn(`[EdsReset] Configuration Service update warning: ${configResult.error}`);
        }
    } catch (configError) {
        // A dead DA.live session gets its own message, but NOT a rethrow.
        //
        // Rethrowing aborted the run at step 7 — after `resetRepoToTemplate` has
        // already wiped the repo and before the content pipeline copies anything
        // back — and skipped `handlePipelineAuthRetry`, the only re-auth recovery
        // in the reset. That left a half-reset storefront and a bare error.
        //
        // Continuing is strictly better: the pipeline re-authenticates and
        // finishes the reset, and the one write that was missed has a command of
        // its own. The BYOM branch below must not run for this — "reset the
        // storefront" repeats the same write with the same dead session.
        if (configError instanceof DaLiveAuthError) {
            logger.warn(`[EdsReset] DA.live session expired before the site config write`);
            report(
                RESET_STEP.publishingCodeAndSettings,
                '⚠️ Your DA.live session expired before the site configuration was written. ' +
                    'The reset will continue — afterwards, sign in and run ' +
                    '"Demo Builder: Repair Site Configuration" to finish it.',
            );
            return { configWritten: false, lostGrants: configError.lostGrants, ...leftovers() };
        }
        if (byomOverlayUrl) {
            // Same constant as the branch above. "Reset again" lived here and is
            // exactly the advice this batch exists to replace — a reset repeats
            // the same write with the same identity.
            surfaceOverlayRegistrationFailure(logger);
            report(RESET_STEP.publishingCodeAndSettings, `⚠️ ${byomRegistrationFailureMessage()}`);
        } else {
            logger.warn(
                `[EdsReset] Configuration Service update skipped: ${(configError as Error).message}`,
            );
        }
        configWritten = false;
    }

    return { configWritten, lostGrants, ...leftovers() };
}
