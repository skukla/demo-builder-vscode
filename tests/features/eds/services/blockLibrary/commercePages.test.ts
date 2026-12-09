/**
 * The blocks the palette leaves out: the parts of each Commerce page, and the plumbing (EDS-71
 * step 4d, owner 2026-11-24: "only blocks an author places are in the palette").
 * Design: `.rptc/plans/block-library-without-universal-editor/overview.md` step 4d.
 */

import {
    blocksNotInPalette,
    commercePages,
    whyNotInPalette,
} from '@/features/eds/services/blockLibrary/commercePages';
import { loadShippedBlockExamples } from '@/features/eds/services/blockLibrary/shippedBlockExamples';

describe('the Commerce pages file', () => {
    it('names each page once, by title and by path', () => {
        const pages = commercePages();

        expect(new Set(pages.map((page) => page.title)).size).toBe(pages.length);
        expect(new Set(pages.map((page) => page.path)).size).toBe(pages.length);
    });

    it('leaves out every block a page is made of, and the plumbing, each with a reason', () => {
        expect([...blocksNotInPalette()]).toEqual(expect.arrayContaining([
            'commerce-order-status', 'commerce-cart', 'header', 'footer', 'modal',
        ]));
        expect(whyNotInPalette('commerce-cart')).toBe(
            'it is one of the blocks that make up the Cart Page (/cart); an author never places it alone',
        );
        expect(whyNotInPalette('header')).toMatch(/nav document/);
    });

    it('CONTROL: keeps the Commerce blocks authors place on their own pages', () => {
        for (const id of ['product-list-page', 'product-recommendations', 'targeted-block', 'fragment']) {
            expect(whyNotInPalette(id)).toBeUndefined();
        }
    });

    it('ships no example for a block the palette leaves out', () => {
        const leftOut = blocksNotInPalette();
        const shippedLeftOut = [...loadShippedBlockExamples()].flatMap(([source, examples]) =>
            [...examples.keys()].filter((id) => leftOut.has(id)).map((id) => `${source}/${id}`));

        expect(shippedLeftOut).toStrictEqual([]);
    });
});
