/**
 * Pages Demo Builder wrote into DA.live, and the proof that it did (EDS-24, EDS-61).
 *
 * ADR-013's rule, applied to DA.live pages: a page is removed only when its current
 * content matches the hash recorded when Demo Builder wrote it. A page whose content
 * moved is the SC's now. The hash is taken from a read AFTER the write, so the record
 * describes what DA.live actually stores rather than what was sent. The decision is the
 * shared rule `decideOwnedChange` (`@/core/utils/ownedChange`, datapack-engine step 04).
 *
 * @module features/eds/services/catalogMenu/ownedPages
 */

import { knownCause } from '@/core/utils/failureSentence';
import { decideOwnedChange } from '@/core/utils/ownedChange';
import type { PlainText } from '@/core/utils/plainText';
import { sha256 } from '@/core/utils/sha256';

/** The storefront's pages, by web path (`/nav`, `/categories/default`). */
export interface StorefrontPages {
    /**
     * Every page that could be a category page, by web path: no product or category
     * pages, fragments, drafts, nav or footer documents, and nothing that is not a page.
     */
    listPages(): Promise<string[]>;
    /** The page's DA.live source, or null when there is none. */
    read(path: string): Promise<string | null>;
    /** Write the source and preview+publish it. Throws on failure. */
    write(path: string, html: string): Promise<void>;
    /** Unpublish the page and delete its source. Throws on failure. */
    remove(path: string): Promise<void>;
}

/** The hash a page is recorded under: its stored source, trimmed. */
export function hashOf(content: string): string {
    return sha256(content.trim());
}

export const messageOf = (error: unknown): string => (error instanceof Error ? error.message : String(error));

/** Why a page could not be changed: the raw words for the log, and the cause in ours when it is known. */
export interface PageProblem {
    error: string;
    said?: PlainText;
}

/** What was thrown, as a {@link PageProblem}. */
export function problemOf(error: unknown): PageProblem {
    const said = knownCause(error);
    return { error: messageOf(error), ...(said ? { said } : {}) };
}

/** What removing a recorded page did. */
type OwnedPageRemoval = 'removed' | 'gone' | 'edited' | PageProblem;

/**
 * Remove a page only while it still holds what Demo Builder wrote.
 *
 * @param pages - the storefront's pages
 * @param path - the page's web path
 * @param hash - the hash recorded when it was written
 */
export async function removeOwnedPage(
    pages: StorefrontPages,
    path: string,
    hash: string,
): Promise<OwnedPageRemoval> {
    try {
        const current = await pages.read(path);
        const change = decideOwnedChange({
            recorded: hash,
            current: current === null ? undefined : hashOf(current),
            wanted: undefined,
        });
        if (change === 'gone') return 'gone';
        if (change !== 'remove') return 'edited';
        await pages.remove(path);
        return 'removed';
    } catch (error) {
        return problemOf(error);
    }
}
