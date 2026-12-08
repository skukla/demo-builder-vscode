/**
 * The store list an agent's Edge Delivery creation records (EDS-123).
 *
 * config.json's analytics names the project's store from its saved store list. The wizard saves
 * one when the SC discovers the store, and a project file carries one; an agent's plain
 * create_project had neither, so its analytics kept the template's "Main Website". This reads the
 * list once, read-only, from an ACCS backend. A PaaS read needs admin credentials a creation does
 * not yet hold, so a PaaS creation keeps the template's values.
 *
 * @module features/ai/server/creationStoreList
 */

import { getStackById } from '@/features/components/services/demoPackageLoader';
import { commerceBackendOf } from '@/features/data-installer/services/commerceBackend';
import { readAccsStoreList } from '@/features/eds/services/storeStructureReader';
import type { CommerceStoreStructure } from '@/types/commerceStore';
import type { HandlerContext } from '@/types/handlers';

/** What the read needs from the creation. */
export interface StoreListRequest {
    stackId: string;
    accsEndpoint?: string;
    orgId?: string;
    /** The list a project file brought, which wins. */
    seeded?: CommerceStoreStructure;
}

/**
 * The store list for this creation, when one can be had without asking anyone. A failed read
 * leaves the template's analytics, and never stops the creation.
 *
 * @param ctx - the headless context, for its signed-in token and logger
 * @param request - the creation's stack, endpoint, organization and seeded list
 * @returns the list, or undefined when none is seeded and none could be read
 */
export async function storeListForCreation(
    ctx: HandlerContext,
    request: StoreListRequest,
): Promise<CommerceStoreStructure | undefined> {
    if (request.seeded) return request.seeded;
    if (!request.accsEndpoint) return undefined;
    const backend = getStackById(request.stackId)?.backend;
    if (commerceBackendOf({ componentSelections: { backend } }) !== 'accs') return undefined;
    try {
        // The token already held: an agent's creation never opens a sign-in for this.
        const inspection = await ctx.authManager?.getTokenManager().inspectToken();
        const read = await readAccsStoreList(
            request.accsEndpoint,
            request.orgId,
            inspection?.token,
        );
        if (read.success) return read.data;
        ctx.logger.warn(
            `[Create Project] Store list not read; config.json keeps the template's analytics: ${read.error}`,
        );
    } catch (err) {
        ctx.logger.warn(
            `[Create Project] Store list not read; config.json keeps the template's analytics: ${String(err)}`,
        );
    }
    return undefined;
}
