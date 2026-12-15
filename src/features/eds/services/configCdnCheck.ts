/**
 * Is the published config.json served by the live CDN yet?
 *
 * The polling check every settings publish ends with (config sync, a reset, a content
 * republish), and the sentence that tells an agent what its answer means. Split from
 * `configSyncService.ts` (2026-12-14), which keeps the sync itself.
 *
 * @module features/eds/services/configCdnCheck
 */

import { sleep } from '@/core/utils/sleep';
import { TIMEOUTS } from '@/core/utils/timeoutConfig';
import type { Logger } from '@/types/logger';

/** Interval between CDN verification attempts (2 seconds) */
const CDN_VERIFY_INTERVAL = 2000;

/** Number of CDN verification attempts (10 attempts × 2s = ~20s total) */
const CDN_VERIFY_ATTEMPTS = 10;

/**
 * How long `verifyConfigOnCdn` polls before giving up, in seconds.
 *
 * DERIVED, never written by hand. It is quoted to agents in
 * `describeCdnPropagation`, and a number typed there from memory would drift
 * away from the loop the moment either constant above changed — telling an
 * agent we waited a length of time we did not.
 */
export const CDN_VERIFY_BUDGET_SECONDS = Math.round(
    (CDN_VERIFY_INTERVAL * CDN_VERIFY_ATTEMPTS) / 1000,
);

/**
 * Turn the `cdnVerified` flag into a sentence an agent can act on.
 *
 * We already poll the live CDN after every publish and record the answer; until
 * now it only reached the debug log, so an agent that published and then looked
 * at the site had no way to tell "not served yet" from "my work is gone". One
 * did exactly that, decided commits were being discarded, and filed a bug for a
 * defect that did not exist.
 *
 * This is a per-call fact rather than a standing caution about propagation
 * delay: it is true for THIS publish, and it arrives at the moment the agent is
 * about to go look.
 */
export function describeCdnPropagation(status: {
    cdnVerified?: boolean;
    cdnError?: string;
}): string {
    if (status.cdnError) {
        return (
            `The CDN publish itself failed (${status.cdnError}), so the site keeps serving ` +
            `the previous copy. This is not propagation delay — waiting will not fix it.`
        );
    }
    if (status.cdnVerified) {
        return 'Confirmed live on the CDN — the site is serving this publish now.';
    }
    return (
        `Published, but the CDN was still serving the previous copy after ` +
        `~${CDN_VERIFY_BUDGET_SECONDS}s of polling. That is normal propagation delay, not ` +
        `lost work — wait and re-check rather than re-applying the change. Git is the ` +
        `record of what was pushed; \`git log\` settles it.`
    );
}

/**
 * Verify config.json is accessible on the live CDN.
 *
 * After publishing via Helix Admin API, config.json needs time to propagate
 * to all CDN edge nodes globally. This function waits for propagation by
 * polling the live CDN URL with retries.
 *
 * We use a longer verification window (~20 seconds) because:
 * - Origin update is fast, but edge propagation takes time
 * - Different edge nodes may update at different rates
 * - User's browser may hit different edges than our verification
 *
 * @param repoOwner - GitHub repository owner
 * @param repoName - GitHub repository name
 * @param logger - Logger instance
 * @returns true if config.json is accessible and valid, false if verification timed out
 */
export async function verifyConfigOnCdn(
    repoOwner: string,
    repoName: string,
    logger: Logger,
): Promise<boolean> {
    const cdnUrl = `https://main--${repoName}--${repoOwner}.aem.live/config.json`;
    logger.debug(`[ConfigSync] Verifying CDN availability: ${cdnUrl}`);

    for (let attempt = 1; attempt <= CDN_VERIFY_ATTEMPTS; attempt++) {
        try {
            const response = await fetch(cdnUrl, {
                signal: AbortSignal.timeout(TIMEOUTS.QUICK),
            });

            if (response.ok) {
                // Verify it's valid JSON with expected commerce fields
                const content = await response.text();
                const json = JSON.parse(content);

                if (json.public?.default?.['commerce-endpoint']) {
                    // After first success, wait a bit more for edge propagation
                    if (attempt < 3) {
                        logger.debug(
                            `[ConfigSync] CDN returned valid config, waiting for edge propagation`,
                        );
                        await sleep(CDN_VERIFY_INTERVAL * 2);
                    }
                    logger.info(
                        `[ConfigSync] CDN verification successful (attempt ${attempt}/${CDN_VERIFY_ATTEMPTS})`,
                    );
                    return true;
                }

                logger.debug(
                    `[ConfigSync] CDN returned config but missing commerce-endpoint, retrying`,
                );
            } else {
                logger.debug(
                    `[ConfigSync] CDN returned ${response.status}, retrying (${attempt}/${CDN_VERIFY_ATTEMPTS})`,
                );
            }
        } catch (error) {
            logger.debug(
                `[ConfigSync] CDN verification attempt ${attempt}/${CDN_VERIFY_ATTEMPTS} failed: ${(error as Error).message}`,
            );
        }

        // Wait before next attempt (skip delay on last attempt)
        if (attempt < CDN_VERIFY_ATTEMPTS) {
            await sleep(CDN_VERIFY_INTERVAL);
        }
    }

    return false;
}

/**
 * Result of CDN verification for config.json
 */
export interface CdnVerificationResult {
    /** Whether config.json was verified on CDN */
    configVerified: boolean;
}

/**
 * Verify CDN resources are accessible (config.json)
 *
 * Note: Block library verification was removed because the library is served
 * from content.da.live (via DA.live APIs), not the public CDN. The config
 * references content.da.live URLs, so CDN verification is not applicable.
 *
 * @param repoOwner - GitHub repository owner
 * @param repoName - GitHub repository name
 * @param logger - Logger instance
 * @returns Verification result for config.json
 */
export async function verifyCdnResources(
    repoOwner: string,
    repoName: string,
    logger: Logger,
): Promise<CdnVerificationResult> {
    const configVerified = await verifyConfigOnCdn(repoOwner, repoName, logger);
    return { configVerified };
}
