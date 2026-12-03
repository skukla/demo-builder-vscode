/**
 * The Prompt Library's cards go from three across to two when the chat is open (PL-123).
 *
 * Read from the STYLESHEET, because jsdom resolves no layout. The rule finds the grid by the cards
 * directly in it, so the second test holds the component to that.
 */

import { render } from '@testing-library/react';
import React from 'react';
import { Provider, defaultTheme } from '@adobe/react-spectrum';
import { PromptGrid } from '@/features/dashboard/ui/aiSurface/components/PromptGrid';
import { mediaBody, ruleFor } from '../../../../../helpers/cssRules';
import '@testing-library/jest-dom';

const GRID = '.grid-layout:has(> .prompt-card-wrapper, > .ai-prompt-card)';

/** The page's 32px either side, and the 16px between cards (`PromptGrid`'s size-200). */
const PAGE_PADDING = 64;
const GAP = 16;

describe('the Prompt Library grid with the chat open', () => {
    it('has two cards across from 700px to 847px, where three would cut their names', () => {
        const rule = ruleFor(GRID, mediaBody('(max-width: 847px)'));
        const min = Number(/repeat\(auto-fill, minmax\((\d+)px, 1fr\)\)/.exec(rule)?.[1]);

        const across = (width: number): number =>
            Math.floor((width - PAGE_PADDING + GAP) / (min + GAP));
        expect([across(700), across(847)]).toEqual([2, 2]);
    });

    it('finds the grid: its cards and New Prompt sit directly in it', () => {
        const { container } = render(
            <Provider theme={defaultTheme}>
                <PromptGrid
                    userPrompts={[{ id: 'a', title: 'A', prompt: 'a' }]}
                    onLaunchUser={jest.fn()}
                    onEdit={jest.fn()}
                    onDuplicate={jest.fn()}
                    onDelete={jest.fn()}
                    onPinToggle={jest.fn()}
                    onNew={jest.fn()}
                />
            </Provider>
        );

        const grid = container.querySelector('.grid-layout') as HTMLElement;
        const [card, add] = Array.from(grid.children);
        expect(card).toHaveClass('prompt-card-wrapper');
        expect(add).toHaveClass('ai-prompt-card');
    });
});
