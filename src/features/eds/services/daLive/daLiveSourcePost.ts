/**
 * One file written to a DA.live site's source: the POST every copy uses.
 *
 * The page copy (`daLiveFileCopy`), the sheet write (`daLiveSpreadsheetCopy`) and
 * the account stub pages (`daLiveAccountChrome`) each held this block. It goes
 * through the shared client, so 5xx and network retries live there; the factory
 * rebuilds the one-shot FormData for each attempt from the reusable blob, and a
 * rate limit is handed back rather than retried.
 *
 * @module features/eds/services/daLive/daLiveSourcePost
 */

import type { DaLiveApiClient } from './daLiveApiClient';

/** POST a blob to a DA.live source URL as its `data` field, and hand back the answer. */
export function postSourceBlob(
    apiClient: DaLiveApiClient,
    token: string,
    destUrl: string,
    blob: Blob,
): Promise<Response> {
    return apiClient.fetchWithRetry(
        destUrl,
        () => {
            const formData = new FormData();
            formData.append('data', blob);
            return {
                method: 'POST',
                headers: { Authorization: `Bearer ${token}` },
                body: formData,
            };
        },
        { rateLimit: 'return' },
    );
}
