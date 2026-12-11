/**
 * Configuration Service registration for storefront setup.
 *
 * Split out of `storefrontSetupPhase3`, which had grown to two unrelated jobs:
 * verifying code sync, and registering the site with the Configuration Service.
 * They share nothing beyond `repoInfo`/`edsConfig`, so the file was long for
 * structural reasons rather than intrinsic ones.
 *
 * This half owns the WIZARD'S WIRING of registration: the progress messages, the
 * `repoMode`-gated choice of whether to retry a 403, the admin-role pin, and the
 * PDP caveats a storefront must carry when its overlay could not be registered.
 *
 * The 409→update / 401→re-auth / 403→propagation-retry protocol itself lives in
 * `services/configService/siteConfigRegistrar`, shared with the repair command so the rules —
 * particularly "the status carried out is the UPDATE's own" — exist once.
 *
 * @module features/eds/handlers/configServiceRegistration
 */

import { announceConfigAccess, pinSiteAdmin } from '../services/configService/configAccessRecovery';
import { lostGrantsMessage } from '../services/configService/lostGrantsMessage';
import { buildSiteConfigParams } from '../services/configService/siteConfigParams';
import { registerSiteConfig } from '../services/configService/siteConfigRegistrar';
import { DaLiveAuthError } from '../services/types';
import {
    addPdpCaveat,
    BYOM_OVERLAY_REGISTRATION_FAILED_MESSAGE,
    byomRegistrationFailureMessage,
    surfaceOverlayRegistrationFailure,
} from './edsHelpers';
import type { StorefrontSetupStartPayload } from './storefrontSetup/storefrontSetupHandlers';
import type { RepoInfo, SetupServices } from './storefrontSetup/storefrontSetupTypes';
import { plain } from '@/core/utils/plainText';
import { STOREFRONT_JOBS } from '@/core/utils/storefrontJobs';
import { showPlainWarning } from '@/core/vscode/plainNotice';
import type { HandlerContext } from '@/types/handlers';
import type { Logger } from '@/types/logger';
import type { StorefrontSetupProgressPayload } from '@/types/webviewPayloads';

/**
 * Register site with Configuration Service.
 *
 * Folder mapping (deprecated by Adobe — see aem.live/developer/byom) is intentionally
 * NOT configured here. The CitiSignal storefront handles /products/{sku} routing
 * via client-side JavaScript; folder mapping is the wrong mechanism for SEO-sensitive
 * Commerce PDPs.
 */
export async function registerConfigurationService(
    context: HandlerContext,
    services: SetupServices,
    repoInfo: RepoInfo,
    edsConfig: StorefrontSetupStartPayload['edsConfig'],
    logger: Logger,
): Promise<void> {
    const { configurationService } = services;

    await context.sendMessage('storefront-setup-progress', {
        phase: 'site-config',
        message: STOREFRONT_JOBS.updatingSiteConfig,
        progress: 46,
    } satisfies StorefrontSetupProgressPayload);

    // Access state, to the log and the wizard both. The detail lives in
    // `configAccessRecovery` — this handler only needs the outcome.
    // The state is consumed inside the helper (it drives the wizard warning);
    // nothing downstream branches on it here.
    await announceConfigAccess(
        services.daLiveTokenProvider,
        { owner: repoInfo.repoOwner, repo: repoInfo.repoName },
        logger,
        (message) =>
            context.sendMessage('storefront-setup-progress', {
                phase: 'site-config',
                message,
                progress: 46,
            } satisfies StorefrontSetupProgressPayload),
    );

    // Same precedence the DA.live permission step uses: the IMS identity is the
    // one the Configuration Service authorizes, so it wins over the GitHub one.
    // `?? undefined` converts the GitHub user's null email to the absence the
    // downstream params expect.
    const setupUserEmail =
        (await services.daLiveAuthService.getUserEmail()) ||
        (edsConfig.githubAuth?.user?.email ?? undefined);

    try {
        const siteParams = buildSiteConfigParams(
            repoInfo.repoOwner,
            repoInfo.repoName,
            edsConfig.daLiveOrg,
            edsConfig.byomOverlayUrl,
        );
        const registration = await registerSiteConfig({
            configurationService,
            siteParams,
            tokenProvider: services.daLiveTokenProvider,
            logger,
            // New repos only: the Code Sync install just happened, so a 403 is
            // probably propagation. On an existing repo it is a real refusal and
            // waiting 135s only delays the message that explains it.
            retryOn403: edsConfig.repoMode === 'new',
            // Once more before the write becomes a Finish Setup step (PL-101).
            retryOnceOnFailure: true,
            onProgress: (message) =>
                context.sendMessage('storefront-setup-progress', {
                    phase: 'site-config',
                    message,
                    progress: 46,
                } satisfies StorefrontSetupProgressPayload),
        });

        // Losing the site's admin list is unrecoverable from inside the app, so it
        // gets said out loud on every path — not just the repair command's.
        if (registration.lostGrants?.length) {
            const done = registration.registered
                ? plain('The site configuration was written')
                : plain('The old site configuration was removed');
            showPlainWarning(lostGrantsMessage(registration.lostGrants, done));
        }

        if (registration.registered) {
            // Pinning an admin closes the admin API to anonymous callers, which is
            // what the browser-side smart-404 publisher is. The publish key that
            // keeps it working is re-minted by `registerSiteConfig` itself — the
            // write destroys it, so the re-mint belongs with the write.
            await pinSiteAdmin(
                services.daLiveTokenProvider,
                { owner: repoInfo.repoOwner, repo: repoInfo.repoName },
                setupUserEmail,
                logger,
            );
        } else {
            // Any reason, overlay or not: creation saves it as Repair the Site Configuration
            // (PL-101). A 403 is a refusal the SC must first fix in Site Access.
            repoInfo.siteConfigNotWritten = registration.statusCode === 403 ? { refused: true } : {};
            await context.sendMessage('storefront-setup-progress', {
                phase: 'site-config',
                message:
                    '⚠️ Configuration Service registration failed — DA.live preview may not work',
                progress: 47,
            } satisfies StorefrontSetupProgressPayload);
        }

        // Three outcomes, not two. Configured-and-registered is the only one that
        // is plain success; the other two both end with a storefront that cannot
        // serve a PDP and must say so.
        if (!edsConfig.byomOverlayUrl) {
            // No overlay was even attempted — BYOM turned off, or a URL that
            // failed validation. This branch did not exist: the check below was
            // gated on the URL being truthy, so this case fell through to
            // "Storefront setup completed successfully!"
            //
            // The reason arrives already computed (see the handler). Reading the
            // setting HERE, inside this try, turned any config-read failure into
            // a spurious "Configuration Service setup incomplete" warning.
            if (edsConfig.byomAbsentReason) addPdpCaveat(repoInfo, edsConfig.byomAbsentReason);
        } else if (!registration.registered) {
            // Record it, do not just warn: a toast is dismissible and the run
            // otherwise ends by announcing success for a storefront that cannot
            // serve PDPs. The status code picks the message — a 403 is an
            // account-role refusal that a reset cannot fix. Nothing here depends
            // on `repoMode`: an existing project hits this path exactly as a new
            // one does.
            addPdpCaveat(repoInfo, byomRegistrationFailureMessage(registration.statusCode));
            surfaceOverlayRegistrationFailure(
                logger,
                showPlainWarning,
                registration.statusCode,
            );
        }
    } catch (error) {
        if (error instanceof DaLiveAuthError) {
            if (error.lostGrants?.length) {
                showPlainWarning(
                    lostGrantsMessage(error.lostGrants, plain('The old site configuration was removed')),
                );
            }
            throw error;
        }
        logger.error(
            `[Storefront Setup] Configuration Service failed: ${(error as Error).message}`,
        );
        // The write did not land: creation saves it as Repair the Site Configuration (PL-101).
        repoInfo.siteConfigNotWritten = {};
        await context.sendMessage('storefront-setup-progress', {
            phase: 'site-config',
            message:
                '⚠️ Configuration Service setup incomplete — DA.live preview may need manual configuration',
            progress: 49,
        } satisfies StorefrontSetupProgressPayload);
        if (edsConfig.byomOverlayUrl) {
            addPdpCaveat(repoInfo, BYOM_OVERLAY_REGISTRATION_FAILED_MESSAGE);
            surfaceOverlayRegistrationFailure(logger, showPlainWarning);
        }
    }
}
