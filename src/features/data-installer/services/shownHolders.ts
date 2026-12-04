/**
 * The last list of what keeps part of a datapack in the store that each reader was handed, by project
 * (DI-40): what Remove Everything agrees to, and nothing else. An agent's answer agrees only to a list an
 * agent was handed, never to one a window showed. Kept in memory for a while: a reload forgets it, and the
 * next answer is then no answer.
 *
 * `handlers/removalAdded.ts` hands them out and reads them back; an agent's consent dialog names them
 * (`agentAlertCopy.ts`), as `shownClears.ts` serves Clear's.
 *
 * @module features/data-installer/services/shownHolders
 */

import type { RemovalHolder } from '../removalChanges';
import type { HeldBy } from './importRequest';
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

/** Newest last. */
const lists = new Map<string, CacheEntry<ShownHolders>>();
const keyOf = (to: HoldersReader, projectPath: string): string => `${to}:${projectPath}`;

/** Hand a list out, in place of the one before it; an empty one takes that away. */
export function handOut(to: HoldersReader, projectPath: string, list: ShownHolders): void {
    lists.delete(keyOf(to, projectPath));
    if (list.holders.length > 0)
        lists.set(keyOf(to, projectPath), createCacheEntry(list, CACHE_TTL.LONG));
}

/** The list this reader was handed for this project's datapack, while it lasts. */
export function handedTo(
    to: HoldersReader,
    projectPath: string,
    pack: DatapackId,
): ShownHolders | undefined {
    const entry = lists.get(keyOf(to, projectPath));
    if (!entry || isExpired(entry)) return undefined;
    const { name, version } = entry.value.pack;
    return name === pack.name && version === pack.version ? entry.value : undefined;
}

/** The newest list an agent was handed: what the answer it is about to give is about. */
export function newestForAgent(): ShownHolders | undefined {
    const entries = [...lists].filter(
        ([key, entry]) => key.startsWith('agent:') && !isExpired(entry),
    );
    return entries.pop()?.[1].value;
}

/** Forget every list (tests). */
export function forgetShownHolders(): void {
    lists.clear();
}
