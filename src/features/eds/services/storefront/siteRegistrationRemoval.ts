/**
 * A storefront's AEM Configuration Service record, removed once its repository is gone
 * (EDS-73).
 *
 * Creation registers the site at `/config/{owner}/sites/{repo}.json`
 * (`siteConfigRegistrar.ts`), keyed by the GitHub repository, so the record goes with the
 * repository and only with it: a kept repository keeps it. The record also holds the site's
 * access grants and publish keys, which go with it. Called from
 * `deleteStorefrontRepository`, so every door that deletes a storefront's repository
 * removes its record too.
 *
 * Believed only on a re-read, as every Configuration Service write in this extension is:
 * the service can answer success for a write that did not take effect.
 */

import type { DaLiveTokenProvider } from './storefrontTeardown';
import { plain, type PlainText } from '@/core/utils/plainText';
import type { ConfigServiceResult } from '@/features/eds/services/configService/configServiceRequest';
import { ConfigurationService } from '@/features/eds/services/configService/configurationService';
import type { TokenProvider } from '@/features/eds/services/daLive/daLiveApiClient';
import type { Logger } from '@/types/logger';

/** The two Configuration Service calls the removal makes. */
interface SiteRegistrationService {
    deleteSiteConfig(org: string, site: string): Promise<ConfigServiceResult>;
    readSiteRegistered(org: string, site: string): Promise<boolean | undefined>;
}

/**
 * Builds the Configuration Service client. `ConfigurationService` is stateless (its
 * credential arrives at construction), so ADR-015 leaves the default here, as
 * `storefrontCodeRemoval.ts` leaves `HelixService`; a test hands its own in.
 */
export type MakeConfigService = (
    tokenProvider: TokenProvider,
    logger: Logger
) => SiteRegistrationService;

/** What happened to the record: gone, or the SC's sentence for what may be left. */
export type SiteRegistrationRemoval =
    | { removed: true }
    | { removed: false; summary: PlainText; agentDetail?: string };

const NOT_DELETED = plain("The site's AEM configuration couldn't be deleted.");
const STILL_THERE = plain("The site's AEM configuration is still there after the delete.");
const NOT_CHECKED = plain(
    "The site's AEM configuration couldn't be checked after the delete. It may still be there.",
);

/**
 * Delete the site's Configuration Service record and confirm it is gone. Never throws: a
 * record left behind is answered, and the caller carries on.
 *
 * @param target - the GitHub owner and repository the record is keyed by
 * @param deps - the DA.live sign-in (the IMS bearer the service takes), the log, and the seam
 */
export async function removeSiteRegistration(
    target: { owner: string; repo: string },
    deps: {
        tokenProvider: DaLiveTokenProvider;
        logger: Logger;
        makeConfigService?: MakeConfigService;
    },
): Promise<SiteRegistrationRemoval> {
    const { owner, repo } = target;
    const { logger } = deps;
    const service = (deps.makeConfigService ?? ((tp, log) => new ConfigurationService(tp, log)))(
        deps.tokenProvider,
        logger,
    );

    const deleted = await service.deleteSiteConfig(owner, repo);
    if (!deleted.success) {
        logger.warn(
            `[Code Removal] ${owner}/${repo} site configuration not deleted: ${deleted.error}`,
        );
        // The service's own sentence when it has one (an admin-role refusal names its remedy).
        return {
            removed: false,
            summary: deleted.said ?? NOT_DELETED,
            ...(deleted.error ? { agentDetail: deleted.error } : {}),
        };
    }
    const registered = await service.readSiteRegistered(owner, repo);
    if (registered !== false) {
        logger.warn(
            `[Code Removal] ${owner}/${repo} site configuration not confirmed gone (${String(registered)})`,
        );
        return { removed: false, summary: registered ? STILL_THERE : NOT_CHECKED };
    }
    logger.info(`[Code Removal] ${owner}/${repo} site configuration deleted`);
    return { removed: true };
}
