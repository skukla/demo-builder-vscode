/**
 * The strip behind the area's name on Build Your Project, in a narrow window (PL-123).
 *
 * Found in the owner's walk, 2026-12-04: at about 1,050 pixels the summary is hidden, but the column
 * kept its 960 pixel cap, so the strip stopped short of the window's edge.
 *
 * Read from the STYLESHEET, because jsdom resolves no layout: a rendering test would pass either way.
 */

import { mediaBody, ruleFor } from '../../../../helpers/cssRules';

it('lifts the column cap where the summary is hidden', () => {
    const narrow = mediaBody('(max-width: 1180px)');

    expect(ruleFor('.build-two-col .two-column-layout-right', narrow)).toContain('display: none;');
    expect(ruleFor('.build-two-col .two-column-layout-left', narrow)).toContain('max-width: none;');
});
