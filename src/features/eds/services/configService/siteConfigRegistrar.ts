/**
 * The Configuration Service site-registration state machine, with no UI attached.
 *
 * Extracted from `configServiceRegistration` when the repair path needed the same
 * behaviour. Registration is not a single write: it is a small protocol —
 * 409 means the site exists and the write becomes an update, 401 means the
 * DA.live session died mid-run, and 403 may mean the admin role is still
 * propagating from a Code Sync install (30–90s) rather than a real refusal. Three
 * callers now drive it:
 *
 * - the wizard (`configServiceRegistration`), reporting into the setup progress
 *   stream, retrying a 403 only for a brand-new repo;
 * - the repair command (`repairSiteConfigHeadless`), reporting into a progress
 *   notification, retrying a 403 always — a repair runs *because* someone just
 *   granted the role, so propagation is the expected case rather than the
 *   unlikely one;
 * - the reset path (`edsResetService`), same 403 policy as the repair and for the
 *   same reason: a reset is what someone runs to fix a broken storefront. It had
 *   its own retry helper (`configServiceRetry`, now deleted) that handled only
 *   the 403, so it got no 409 or 401 handling at all until it moved here.
 *
 * Copying the protocol into each caller would have meant three places to get
 * the 409-carries-the-update's-status rule right. That rule already caused one
 * bug (a 500 on the update reported as "not authorized" with a Code Sync deep
 * link), so it lives in exactly one function.
 *
 * @module features/eds/services/configService/siteConfigRegistrar
 */

import { registerPublishKey, type PublishKeyTokenProvider } from '../pdp/publishKeyRegistrar';
import { DaLiveAuthError } from '../types';
import type { ConfigServiceResult } from './configServiceRequest';
import type { buildSiteConfigParams, SiteRegistrationParams } from './siteConfigParams';
import { plain, type PlainText } from '@/core/utils/plainText';
import { sleep } from '@/core/utils/sleep';
import { countLine } from '@/core/utils/storefrontJobs';
import { TIMEOUTS } from '@/core/utils/timeoutConfig';
import type { Logger } from '@/types/logger';

/**
 * The two Config Service calls this registrar makes, out of a class with many.
 *
 * Declared structurally rather than as `ConfigurationService` so callers can hand
 * in exactly what gets used. The real service satisfies it, so every production
 * caller is unchanged — and a suite that wants to drive the registrar no longer
 * has to `jest.mock` the service module to stop a construction it never asserts
 * on (ADR-016's mock wall, listed for the suites that reach this function).
 */
export interface RegistrarConfigService {
    registerSite(params: SiteRegistrationParams): Promise<ConfigServiceResult>;
    updateSiteConfig(params: SiteRegistrationParams): Promise<ConfigServiceResult>;
}

/**
 * Backoff between registration retries on a 403.
 *
 * Attempts land at +30s, +45s, +60s — the last at ~135s after the first try,
 * past the documented 30–90s admin-role propagation window.
 */
export const CONFIG_SERVICE_PROPAGATION_DELAYS_MS: readonly number[] = [
    TIMEOUTS.CONFIG_SERVICE_RETRY_DELAY, // 30s
    TIMEOUTS.CONFIG_SERVICE_RETRY_DELAY * 1.5, // 45s
    TIMEOUTS.CONFIG_SERVICE_RETRY_DELAY * 2, // 60s
];

/** The site config payload, exactly as {@link buildSiteConfigParams} produces it. */
type SiteParams = ReturnType<typeof buildSiteConfigParams>;

/**
 * @property registered - whether the site config is in place after this call
 * @property statusCode - the status of the call that FAILED, absent on success
 */
export interface SiteRegistrationOutcome {
    registered: boolean;
    statusCode?: number;
    /** The message from the call that FAILED — the update's, not the handled 409's. */
    error?: string;
    /** The same, when it is a sentence of ours for the SC rather than the service's words. */
    said?: PlainText;
    /** Masked addresses whose grants no update of this call could restore, its retries included. */
    lostGrants?: string[];
}

export interface RegisterSiteConfigParams {
    configurationService: RegistrarConfigService;
    siteParams: SiteParams;
    /**
     * DA.live token source, used to re-mint the site's publish key after the write.
     *
     * Required, not optional: every caller already holds one (it is what they
     * construct `configurationService` with), and an optional parameter is how the
     * two callers that forgot this call went unnoticed. The compiler should be the
     * thing that remembers.
     */
    tokenProvider: PublishKeyTokenProvider;
    logger: Logger;
    /**
     * Retry a 403 on the propagation backoff (~135s total).
     *
     * The wizard passes `true` only for a new repo, where the Code Sync install
     * just happened. A repair passes `true` unconditionally: it is invoked right
     * after a grant, so waiting is the whole point.
     */
    retryOn403: boolean;
    /**
     * Write once more, after {@link TIMEOUTS.SITE_WRITE_RETRY_DELAY}, when the write failed
     * for any reason but a 403 (PL-101 slice 4b).
     *
     * Creation and reset pass `true`: a failure there becomes a Finish Setup step, and one
     * that clears on a second try is a step the SC never has to do. A 403 is never retried
     * this way, since no admin role is the SC's to fix ({@link retryOn403} waits out
     * propagation, which is a different question). The repair command passes `false`: it
     * is the SC's own retry.
     */
    retryOnceOnFailure: boolean;
    /** Surface progress to whatever UI the caller owns. Never used for control flow. */
    onProgress?: (message: string) => void | Promise<void>;
}

/**
 * Register a site and leave it with a working publish key.
 *
 * The key re-mint lives HERE rather than beside each caller because the write
 * this function performs is what destroys it: `apiKeys` lives inside the site
 * config document, and every path below is a delete-then-re-register. Of the four
 * callers that write the config, two re-minted and two did not (reset and rename,
 * measured 2026-08-15) — so a reset, the thing people run to REPAIR a storefront,
 * silently killed runtime PDP self-heal instead.
 *
 * `registerPublishKey` never throws and reports its own failures, so a key that
 * cannot be minted costs PDP self-heal and never the registration itself.
 *
 * @throws DaLiveAuthError on 401 — the session must be re-established before any
 *   retry could mean anything, and that is the caller's job.
 */
export async function registerSiteConfig(
    params: RegisterSiteConfigParams,
): Promise<SiteRegistrationOutcome> {
    const lost: LostGrants = [];
    let outcome = await writeSiteConfig(params, lost);
    if (params.retryOnceOnFailure && !outcome.registered && outcome.statusCode !== 403) {
        params.logger.info(
            `[ConfigService] Site config write failed (${outcome.statusCode ?? 'no answer'}); ` +
                `trying once more in ${TIMEOUTS.SITE_WRITE_RETRY_DELAY / 1000}s`,
        );
        await sleep(TIMEOUTS.SITE_WRITE_RETRY_DELAY);
        outcome = await writeSiteConfig(params, lost);
    }
    if (outcome.registered) {
        // Keyed by the GitHub pair: Helix API keys are per code repo, and
        // `codeOwner`/`codeRepo` say so unambiguously where `org`/`site` do not.
        await registerPublishKey(
            params.tokenProvider,
            { owner: params.siteParams.codeOwner, repo: params.siteParams.codeRepo },
            params.logger,
        );
    }
    return lost.length > 0 ? { ...outcome, lostGrants: lost } : outcome;
}

/**
 * The admins lost so far in one call. An update that loses some and then ends in a 403 is tried
 * again, and the try that succeeds knows nothing of them (EDS-96). A list, not a set: the addresses
 * are masked, and two people can have the same one.
 */
type LostGrants = string[];

/**
 * The registration protocol itself — 409 becomes an update, 401 throws, 403 may
 * be admin-role propagation worth waiting out.
 */
async function writeSiteConfig(
    params: RegisterSiteConfigParams,
    lost: LostGrants,
): Promise<SiteRegistrationOutcome> {
    const { configurationService, siteParams, logger, retryOn403 } = params;

    const first = await configurationService.registerSite(siteParams);
    if (first.success) {
        logger.info('[ConfigService] Site registered');
        return { registered: true };
    }

    const handled = await applyRegistrationResult(first, params, lost);
    // The 409→update outcome, or the original failure when nothing handled it.
    const outcome = handled ?? {
        registered: false,
        statusCode: first.statusCode,
        error: first.error,
        said: first.said,
    };
    if (outcome.registered) return outcome;

    // Retry on the RESOLVED status, not the first response's. A site that already
    // exists answers 409, so its real refusal shows up on the UPDATE — checking
    // `first.statusCode` meant the propagation retry never ran for an existing
    // site, which is every reset and every edit.
    if (outcome.statusCode === 403 && retryOn403) {
        const retried = await retryWhilePropagating(params, lost);
        // The outcome, verbatim — not a fresh literal, and with no `?? 403`
        // fallback. The fallback could only ever have fired on a resolved
        // failure carrying its own status (exhaustion already returns 403 via
        // `last`), stamping 403 on unrelated errors and sending the user off to
        // grant themselves a role they already hold.
        return retried;
    }

    logger.warn(`[ConfigService] Registration failed: ${outcome.error ?? first.error}`);
    return outcome;
}

/**
 * Resolve the two cases that mean something other than "it failed".
 *
 * @returns the outcome on 409→update, `null` when the caller must decide
 * @throws DaLiveAuthError on 401
 */
async function applyRegistrationResult(
    result: ConfigServiceResult,
    { configurationService, siteParams, logger }: RegisterSiteConfigParams,
    lost: LostGrants,
): Promise<SiteRegistrationOutcome | null> {
    if (result.statusCode === 409) {
        logger.info('[ConfigService] Site config exists, updating');
        const update = await configurationService.updateSiteConfig(siteParams);
        if (update.grantsRestored === false) lost.push(...(update.lostGrants ?? []));
        // The UPDATE's 401 throws too. Checking only the first response meant an
        // existing site — every reset and every edit, since those always 409 —
        // reported a dead session as a registration failure, and all three
        // surfaces then prescribed a reset instead of a sign-in.
        if (update.statusCode === 401) {
            throw sessionEnded(update.error, lost);
        }
        if (!update.success) {
            logger.warn(`[ConfigService] Site config update warning: ${update.error}`);
        }
        // The status carried out is the UPDATE's own. Reporting the handled 409
        // instead is how a 403 on the update once picked the wrong user-facing
        // message — and a 500 picked the Code Sync deep link.
        return {
            registered: update.success,
            statusCode: update.success ? undefined : update.statusCode,
            error: update.success ? undefined : update.error,
            said: update.success ? undefined : update.said,
        };
    }
    if (result.statusCode === 401) throw sessionEnded(result.error, lost);
    return null;
}

/**
 * The DA.live session ended. A write before it may have destroyed the admin list; the throw is the
 * only way out, so the lost admins ride on it.
 */
function sessionEnded(error: string | undefined, lost: LostGrants): DaLiveAuthError {
    const ended = new DaLiveAuthError(
        plain('Configuration Service authentication failed'),
        `Configuration Service authentication failed: ${error}`,
    );
    if (lost.length > 0) ended.lostGrants = lost;
    return ended;
}

/**
 * Retry while the admin role propagates.
 *
 * Per aem.live/docs/config-service-setup the Code Sync installer is granted the
 * admin role, but propagation across Adobe identity systems takes 30–90s. A 403
 * (not 401) confirms the token itself is accepted and only the role is missing,
 * which is what makes waiting worth doing.
 */
async function retryWhilePropagating(
    params: RegisterSiteConfigParams,
    lost: LostGrants,
): Promise<SiteRegistrationOutcome> {
    const { configurationService, siteParams, logger, onProgress } = params;
    const delays = CONFIG_SERVICE_PROPAGATION_DELAYS_MS;
    // Carries the last refusal out, so an exhausted loop reports the status it
    // actually saw rather than a bare `{ registered: false }`.
    let last: SiteRegistrationOutcome = { registered: false, statusCode: 403 };

    for (let attempt = 0; attempt < delays.length; attempt++) {
        const delayMs = delays[attempt];
        logger.info(
            `[ConfigService] 403 — retrying after ${delayMs / 1000}s ` +
                `(attempt ${attempt + 1}/${delays.length}). Waiting for admin-role propagation`,
        );
        // The line under the caller's step: the attempts are a count, never a
        // position (progress vocabulary slice 8).
        await onProgress?.(
            `Waiting for Configuration Service access: ${countLine(attempt + 1, delays.length, 'attempt')}`,
        );
        await sleep(delayMs);

        const retry = await configurationService.registerSite(siteParams);
        if (retry.success) {
            logger.info('[ConfigService] Site registered');
            return { registered: true };
        }

        const handled = await applyRegistrationResult(retry, params, lost);
        const outcome = handled ?? {
            registered: false,
            statusCode: retry.statusCode,
            error: retry.error,
            said: retry.said,
        };
        if (outcome.registered) return outcome;

        // Judge the RESOLVED status, as above. Returning on any handled result
        // ended the loop after one attempt for an existing site, because its 403
        // always arrives via the 409→update branch.
        if (outcome.statusCode !== 403) {
            logger.warn(`[ConfigService] Registration failed: ${outcome.error ?? retry.error}`);
            return outcome;
        }
        last = outcome;
    }

    return last;
}
