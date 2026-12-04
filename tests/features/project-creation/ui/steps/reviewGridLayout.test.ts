/**
 * The Final Review cards in a narrow window (PL-123).
 *
 * Found in the owner's walk, 2026-12-04: with the chat open and wide, the right-hand cards ran past
 * the window's edge and nothing scrolled to them.
 *
 * Read from the STYLESHEET, because jsdom resolves no layout: a rendering test would pass either way.
 */

import { mediaBody, ruleFor } from '../../../../helpers/cssRules';

describe('the Final Review cards', () => {
    it('sit two across, neither wider than its half', () => {
        const grid = ruleFor('.review-grid');

        expect(grid).toContain('grid-template-columns: repeat(2, minmax(0, 1fr));');
        expect(grid).toMatch(/overflow-wrap:\s*anywhere;/);
    });

    it('take a row each in a narrow window', () => {
        const narrow = ruleFor('.review-grid', mediaBody('(max-width: 679px)'));

        expect(narrow).toContain('grid-template-columns: minmax(0, 1fr);');
    });
});
