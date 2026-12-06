/**
 * DatapackCard: the marks a card shows beside its version line, and what it says when the
 * data it is handed is thinner than usual (a blank name, a selection the group no longer
 * carries). Fixtures come from the family's testUtils.
 */

import React from 'react';
import { render, screen, within } from '@testing-library/react';
import '@testing-library/jest-dom';
import { DatapackCard, makeGroup, makeVersion, renderCard } from './DatapackCard.testUtils';

const NEWER = 'Newer version available';

function renderNewer(newer: string | undefined) {
    render(
        <DatapackCard
            group={makeGroup()}
            selectedVersion="main"
            onVersionChange={jest.fn()}
            onOpen={jest.fn()}
            {...(newer === undefined ? {} : { newer })}
        />,
    );
    return screen.getByTestId('datapack-card');
}

describe('DatapackCard — the newer-version mark', () => {
    // J9-1: the amber dot beside the date, saying its words on hover and on focus.
    it('draws a focusable amber mark named by its words, and marks the version line', () => {
        const card = renderNewer(NEWER);

        const mark = within(card).getByRole('button', { name: NEWER });
        expect(mark).toHaveClass('datapack-card-newer');
        // Amber is the warning dot; the hover words are the tooltip beside the button.
        expect(mark.querySelector('.status-dot')).toHaveAttribute('data-variant', 'warning');
        expect(mark.parentElement).toHaveTextContent(NEWER);
        expect(mark.closest('.datapack-card-version')).toHaveClass('datapack-card-version--newer');
    });

    it('CONTROL: draws no mark, and a plain version line, when nothing newer waits', () => {
        const card = renderNewer(undefined);

        expect(within(card).queryByRole('button', { name: NEWER })).not.toBeInTheDocument();
        const line = card.querySelector('.datapack-card-version');
        expect(line).not.toHaveClass('datapack-card-version--newer');
    });
});

describe('DatapackCard — thin data', () => {
    it('shows a question mark on the letter tile when the name is blank', () => {
        const { card } = renderCard(
            makeGroup({ displayName: '   ', versions: [makeVersion({ art: {} })] }),
        );

        expect(within(card).getByTestId('datapack-card-tile').textContent).toBe('?');
    });

    // The selection can outlive the group's list (selectVersion tolerates it). The date line
    // must name the selection, not borrow the date of whichever version happens to be first.
    it("names a selection the group no longer carries, not the first version's date", () => {
        const { card } = renderCard(
            makeGroup({ versions: [makeVersion({ updatedAt: '2026-11-06T09:15:00' })] }),
            'retired',
        );

        expect(card).toHaveTextContent('retired');
        expect(card).not.toHaveTextContent('Updated');
    });
});
