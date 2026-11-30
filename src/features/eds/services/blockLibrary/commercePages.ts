/**
 * The blocks left out of the block palette (EDS-71 step 4d, owner 2026-11-24: "only blocks an
 * author places are in the palette"). Read from `src/features/eds/config/commerce-pages.json`.
 *
 * Most are the parts of a Commerce page: an order details page is nine blocks, and none of them
 * does anything placed alone. The storefront's starter content already has each page with its
 * blocks in place, so the palette offers none of them (offering the pages whole as DA.live
 * templates was built and dropped, owner 2026-11-29: few SCs would use them). `notInPalette` names
 * the other blocks an author never places (header, footer, modal), each with its reason. Blocks
 * are named, never matched by a prefix.
 *
 * @module features/eds/services/blockLibrary/commercePages
 */

import config from '@/features/eds/config/commerce-pages.json';

/** One Commerce page and the blocks it is made of. */
export interface CommercePage {
    /** The page's name, as the refusal to promote one of its blocks says it. */
    title: string;
    /** Where the page lives on Adobe's starter site. */
    path: string;
    /** The blocks the page is made of, each left out of the palette. */
    blocks: string[];
}

/** The Commerce pages file as read. */
export interface CommercePagesConfig {
    pages: CommercePage[];
    notInPalette: Record<string, string>;
}

const COMMERCE_PAGES: CommercePagesConfig = config;

/** The Commerce pages, in the file's order. */
export function commercePages(): CommercePage[] {
    return COMMERCE_PAGES.pages;
}

/**
 * Why the block is not in the palette, or undefined when it is: the page it is part of, or the
 * file's reason for a block an author never places.
 */
export function whyNotInPalette(blockId: string): string | undefined {
    const page = COMMERCE_PAGES.pages.find((entry) => entry.blocks.includes(blockId));
    if (page) {
        return `it is one of the blocks that make up the ${page.title} (${page.path}); `
            + 'an author never places it alone';
    }
    return COMMERCE_PAGES.notInPalette[blockId];
}

/** Every block the palette leaves out. */
export function blocksNotInPalette(): ReadonlySet<string> {
    return new Set([
        ...COMMERCE_PAGES.pages.flatMap((page) => page.blocks),
        ...Object.keys(COMMERCE_PAGES.notInPalette),
    ]);
}
