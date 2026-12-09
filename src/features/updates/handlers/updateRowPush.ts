/**
 * Push one Updates window row's status: the progress channel (Pattern B) the window's handlers
 * share.
 *
 * @module features/updates/handlers/updateRowPush
 */

import type { HandlerContext } from '@/types/handlers';
import type { UpdateRowStatus } from '@/types/pendingUpdates';

/** Push one row's status. A screen closed mid-run cannot be told; never the run's problem. */
export async function tellScreen(context: HandlerContext, status: UpdateRowStatus): Promise<void> {
    try {
        await context.sendMessage('updateRowStatus', status);
    } catch {
        // The window may have closed; what the row would say is on disk either way.
    }
}
