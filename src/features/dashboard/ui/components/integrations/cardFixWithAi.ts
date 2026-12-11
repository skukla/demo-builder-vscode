/**
 * A failed card's Fix with AI (PL-139): offered in place of Retry when the recorded failure says
 * deploying again cannot help (`retryable: false`), it opens the SC's AI on the failure, titled as
 * the card's deploy window would have titled it (`useComponentOperation`'s "Couldn't Deploy …").
 *
 * @module features/dashboard/ui/components/integrations/cardFixWithAi
 */

import type { IntegrationCardModel } from './integrationCardModel';
import { webviewClient } from '@/core/ui/utils/WebviewClient';
import { plainLine, plainName } from '@/core/utils/plainText';
import type { FixOperationWithAiRequest } from '@/types/webviewRequests';

/**
 * Open the SC's AI on a failed card: its deploy's failure title and its recorded reason.
 *
 * @param model - the failed card
 */
export function fixCardWithAi(model: IntegrationCardModel): void {
    const request: FixOperationWithAiRequest = {
        failureTitle: plainLine`Couldn't Deploy ${plainName(model.name)}`,
        ...(model.failure ? { reason: model.failure } : {}),
    };
    webviewClient.postMessage('fixOperationWithAi', request);
}
