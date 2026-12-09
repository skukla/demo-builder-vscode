/**
 * The Open row: one row at every width a window has with the chat open (PL-123).
 *
 * Owner, 2026-12-03: "One row always, but I don't want a ton of text wrapping on the tiles because
 * then it makes the tiles super tall."
 *
 * Read from the STYLESHEET, because jsdom resolves no layout: a rendering test would pass either way.
 * The widths were measured in a browser, on a Mac: six titles need 680px, five cards side by side
 * 1116px and six 1328px, the page's own 8px scrollbar counted.
 */

import { mediaBody, ruleFor } from '../../../../helpers/cssRules';

const FIVE = mediaBody('(min-width: 680px) and (max-width: 1115px)');
const SIX = mediaBody('(min-width: 680px) and (max-width: 1327px)');
const NO_SECOND_LINE = mediaBody('(min-width: 680px) and (max-width: 899px)');

const five = ruleFor('.dashboard-card-row:not(.dashboard-card-row--six)', FIVE);
const six = ruleFor('.dashboard-card-row--six', SIX);

/** The `--open-*` values a range sets, by name. */
function openValues(rule: string): Record<string, string> {
    return Object.fromEntries(
        [...rule.matchAll(/(--open-[\w-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2]])
    );
}

describe('the Open row on a narrow window', () => {
    it.each([
        ['a storefront project', five, 5],
        ['a local demo, running or not', six, 6],
    ])(
        'keeps one row for %s, each column at least as wide as its title',
        (_label, rule, columns) => {
            expect(rule).toMatch(/display:\s*grid;/);
            expect(rule).toContain(
                `grid-template-columns: repeat(${columns}, minmax(max-content, 1fr));`
            );
        }
    );

    it('gives both kinds of row the same look', () => {
        expect(openValues(five)['--open-direction']).toBe('column');
        expect(openValues(six)).toEqual(openValues(five));
    });

    it('reads every value a range sets, so none is a setting nothing follows', () => {
        const cards = [
            ruleFor('.dashboard-card-row > .dashboard-action-button'),
            ruleFor('.dashboard-card-row > .dashboard-action-button svg'),
            ruleFor('.dashboard-card-row .dashboard-tile-text'),
            ruleFor('.dashboard-card-row .dashboard-tile-description'),
            ruleFor('.dashboard-tile-title .dashboard-tile-status'),
        ].join('\n');

        for (const name of Object.keys(openValues(five))) expect(cards).toContain(`var(${name}`);
    });

    it('keeps a title on one line', () => {
        expect(ruleFor('.dashboard-card-row > .dashboard-action-button .icon-label')).toMatch(
            /white-space:\s*nowrap;/
        );
    });

    it('keeps a long second line from widening its column, or taking a second row', () => {
        expect(openValues(five)['--open-line-contain']).toBe('inline-size');
        expect(ruleFor('.dashboard-tile-description')).toMatch(/white-space:\s*nowrap;/);
    });

    it('moves the second line to the hover text below 900px', () => {
        expect(ruleFor('.dashboard-card-row .dashboard-tile-description', NO_SECOND_LINE)).toMatch(
            /display:\s*none;/
        );
        expect(ruleFor('.dashboard-tile-tooltip-line', NO_SECOND_LINE)).toMatch(
            /display:\s*block;/
        );
        expect(ruleFor('.dashboard-tile-tooltip--line-only', NO_SECOND_LINE)).toMatch(
            /display:\s*inline-flex;/
        );
    });

    it('says the line on hover only there, except a line its card can cut short', () => {
        expect(ruleFor('.dashboard-tile-tooltip-line')).toMatch(/display:\s*none;/);
        expect(ruleFor('.dashboard-tile-tooltip--line-only')).toMatch(/display:\s*none;/);
        expect(ruleFor('.dashboard-tile-tooltip-line--always')).toMatch(/display:\s*block;/);
    });
});
