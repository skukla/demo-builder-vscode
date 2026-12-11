/**
 * Publish code, trying once more before the run that asked leaves a Finish Setup step.
 *
 * PL-101 slice 4b. A config.json publish that fails records Republish the Storefront:
 * the reset's own publish, and `configSyncService`'s, which creation and every settings
 * republish go through. A failure that clears on a second try is a step the SC never
 * has to do.
 * `previewCode` already retries a 400 itself (Helix's code mirror catching up), so what
 * reaches this is a failure it throws at once: a 5xx, a timeout, a dropped connection.
 *
 * Two failures are thrown straight through, because both need the SC and a second try
 * changes nothing: a 403 (`DaLiveAuthError`, the credential was refused) and the admin
 * API's 401 ({@link ADMIN_API_401_MESSAGE}, no DA.live session the site accepts).
 *
 * @module features/eds/services/helix/previewCodeRetryingOnce
 */

import { DaLiveAuthError } from '../types';
import { ADMIN_API_401_MESSAGE } from './helixAdminErrors';
import type { HelixCodePreview } from './helixCapabilities';
import { sleep } from '@/core/utils/sleep';
import { TIMEOUTS } from '@/core/utils/timeoutConfig';
import type { Logger } from '@/types/logger';

/** What to publish: the repository and the path, on Helix's default branch. */
interface CodePublishTarget {
    owner: string;
    repo: string;
    path: string;
}

/** A refusal the SC must fix: trying again with the same credential cannot help. */
function needsTheSc(error: unknown): boolean {
    return error instanceof DaLiveAuthError || (error as Error).message === ADMIN_API_401_MESSAGE;
}

/**
 * Publish `target`'s code; on a failure that is not a refusal, wait
 * {@link TIMEOUTS.SITE_WRITE_RETRY_DELAY} and publish once more.
 *
 * @param helix - the Helix service
 * @param target - what to publish
 * @param logger - logger
 * @throws a refusal at once, or the second try's failure
 */
export async function previewCodeRetryingOnce(
    helix: HelixCodePreview,
    target: CodePublishTarget,
    logger: Logger,
): Promise<void> {
    const { owner, repo, path } = target;
    try {
        await helix.previewCode(owner, repo, path);
    } catch (error) {
        if (needsTheSc(error)) throw error;
        logger.info(
            `[Helix] Publishing ${path} for ${owner}/${repo} failed (${(error as Error).message}); ` +
                `trying once more in ${TIMEOUTS.SITE_WRITE_RETRY_DELAY / 1000}s`,
        );
        await sleep(TIMEOUTS.SITE_WRITE_RETRY_DELAY);
        await helix.previewCode(owner, repo, path);
    }
}
