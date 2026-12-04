/**
 * The raw words an ERP ownership pass kept beside its sentences, to the log.
 *
 * Its own module so a door outside the ERP verbs (removing an integration) can log them without
 * importing `erpCall`, which imports the App Builder handlers back.
 *
 * @module features/dashboard/handlers/ownershipReasons
 */

import type { ApplyOwnershipOutcome } from '@/features/project-creation/services/erpOwnershipReconcile';
import type { HandlerContext } from '@/types/handlers';

/**
 * Log the raw words an ownership pass kept beside its sentences (`ApplyOwnershipOutcome`): its
 * failure's, its notes', and each fill's (a stop, or prices or a mapping that did not land). A
 * screen shows the sentences only, so without this the raw words would reach no one. Shared by
 * every door that runs the pass.
 */
export function logOwnershipReasons(context: HandlerContext, applied: ApplyOwnershipOutcome): void {
    const fills = applied.status === 'applied' ? applied.fills : [];
    const reasons = [
        ...(applied.status === 'failed' ? [applied.reason] : (applied.reasons ?? [])),
        ...fills.map((fill) => (fill.reason ? `${fill.name}: ${fill.reason}` : undefined)),
    ];
    for (const reason of reasons) if (reason) context.logger.warn(`[ERP] ${reason}`);
}
