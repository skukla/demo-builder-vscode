/**
 * The last list of what keeps part of a datapack in the store that each reader was handed (DI-40): what
 * Remove Everything agrees to, and nothing else. An agent's answer agrees only to a list an agent was
 * handed, never to one a window showed. Kept in memory for a while: a reload forgets it, and the
 * next answer is then no answer.
 *
 * `handlers/removalAdded.ts` hands them out and reads them back; an agent's consent dialog names them
 * (`agentAlertCopy.ts`), as `shownClears.ts` serves Clear's.
 *
 * @module features/data-installer/services/shownHolders
 */

import type { RemovalHolder } from '../removalChanges';
import { type HeldBy, isSamePack } from './importRequest';
import { type CacheEntry, createCacheEntry, isExpired } from '@/core/cache/cacheUtils';
import { CACHE_TTL } from '@/core/utils/timeoutConfig';
import type { DatapackId } from '@/types/datapack';

/** A list somebody was shown: what it named, and everything it would take. */
export interface ShownHolders {
    pack: DatapackId;
    holders: RemovalHolder[];
    agreed: HeldBy[];
}

export type HoldersReader = 'agent' | 'window';

/** One each, the newest: an agent's consent dialog names that list, so no other may be agreed to. */
const lists = new Map<HoldersReader, CacheEntry<ShownHolders & { projectPath: string }>>();

function newest(to: HoldersReader): (ShownHolders & { projectPath: string }) | undefined {
    const entry = lists.get(to);
    return entry && !isExpired(entry) ? entry.value : undefined;
}

/** Hand a list out, in place of the one before it; an empty one takes away that project's. */
export function handOut(to: HoldersReader, projectPath: string, list: ShownHolders): void {
    if (list.holders.length > 0)
        lists.set(to, createCacheEntry({ ...list, projectPath }, CACHE_TTL.LONG));
    else if (newest(to)?.projectPath === projectPath) lists.delete(to);
}

/** The list this reader was handed last, when it is of this project's datapack. */
export function handedTo(
    to: HoldersReader,
    projectPath: string,
    pack: DatapackId,
): ShownHolders | undefined {
    const list = newest(to);
    return list?.projectPath === projectPath && isSamePack(list.pack, pack) ? list : undefined;
}

/**
 * The SC's changes were saved into another datapack, which is what the uninstall takes now: a list shown for
 * the one before is of it, so a Retry of a stopped uninstall still has its answer.
 */
export function followSave(projectPath: string, from: DatapackId, to: DatapackId): void {
    for (const entry of lists.values()) {
        const list = entry.value;
        if (list.projectPath === projectPath && isSamePack(list.pack, from)) list.pack = to;
    }
}

/** The newest list an agent was handed: what the answer it is about to give is about. */
export const newestForAgent = (): ShownHolders | undefined => newest('agent');

/** Forget every list (tests). */
export function forgetShownHolders(): void {
    lists.clear();
}
