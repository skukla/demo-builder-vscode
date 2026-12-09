/**
 * CatalogStage Tests (Add Integration flow — catalog picker stage)
 *
 * Presentational SINGLE-select tile gallery over the pre-built integration catalog.
 * Picking a tile selects exactly one (radio semantics — a re-pick switches); the search
 * header appears past the same threshold as the old catalog modal and filters across
 * name + description.
 *
 */

import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { Provider, defaultTheme } from '@adobe/react-spectrum';
import '@testing-library/jest-dom';
import { CatalogStage, NAME_IS_FIXED } from '@/features/project-creation/ui/components/integration-flow/stages/CatalogStage';
import { getAppBuilderComponentCatalog } from '@/features/components/services/appBuilderComponentCatalogLoader';
import type { AppBuilderComponentCatalogEntry } from '@/types/appBuilderComponents';
import { plain } from '@/core/utils/plainText';

function entry(id: string, name: string, description?: string): AppBuilderComponentCatalogEntry {
    return {
        id,
        name,
        description: description ?? `${name} description`,
        kind: 'integration',
        source: { owner: 'o', repo: id, branch: 'main' },
    };
}

type Props = React.ComponentProps<typeof CatalogStage>;

function renderStage(props: Partial<Props> = {}): {
    onPick: jest.Mock;
    onLabelChange: jest.Mock;
} {
    const onPick = jest.fn();
    const onLabelChange = jest.fn();
    render(
        <Provider theme={defaultTheme}>
            <CatalogStage
                catalog={
                    props.catalog ?? [entry('acme-a', 'Widget A'), entry('acme-b', 'Widget B')]
                }
                unavailable={props.unavailable}
                selectedId={props.selectedId}
                onPick={onPick}
                label={props.label}
                onLabelChange={onLabelChange}
            />
        </Provider>
    );
    return { onPick, onLabelChange };
}

/** Six entries — enough to cross the search threshold (> 5). */
function sixEntries(): AppBuilderComponentCatalogEntry[] {
    return [
        entry('acme-a', 'Widget A'),
        entry('acme-b', 'Widget B'),
        entry('acme-c', 'Gadget C'),
        entry('acme-d', 'Gadget D'),
        entry('acme-e', 'Gizmo E'),
        entry('acme-f', 'Gizmo F', 'special sauce'),
    ];
}

describe('CatalogStage', () => {
    // A pre-built pair's name is fixed at creation (owner, 2026-09-25): said before it is committed.
    it('says under the name that it cannot be changed later, once something is picked', () => {
        renderStage({ selectedId: 'acme-a' });
        expect(screen.getByText(NAME_IS_FIXED)).toBeInTheDocument();
    });

    // One typed name names the integration AND its ERP (pairNames); the screen shows both.
    describe('a pair, read against the real catalog', () => {
        const erpIntegration = getAppBuilderComponentCatalog().find((e) => e.id === 'erp-integration')!;

        it('names the ERP, not the integration, and says only that it is fixed once deployed', () => {
            renderStage({ catalog: [erpIntegration], selectedId: 'erp-integration', label: 'Tailspin' });
            expect(screen.getByLabelText(/^ERP Name \(Optional\)/)).toHaveValue('Tailspin');
            expect(screen.getByText(NAME_IS_FIXED)).toBeInTheDocument();
            expect(screen.queryByText(/Adds “/)).not.toBeInTheDocument();
        });

        it('with nothing typed, suggests the default ERP name', () => {
            renderStage({ catalog: [erpIntegration], selectedId: 'erp-integration' });
            expect(screen.getByPlaceholderText('Acme ERP')).toBeInTheDocument();
        });
    });

    it('an entry with no paired system keeps the plain "Name (Optional)" field', () => {
        renderStage({ selectedId: 'acme-b' });
        expect(screen.getByLabelText(/^Name \(Optional\)/)).toBeInTheDocument();
    });

    it('says nothing about the name before a pick', () => {
        renderStage();
        expect(screen.queryByText(NAME_IS_FIXED)).not.toBeInTheDocument();
    });

    it('renders a tile per catalog entry', () => {
        renderStage();
        expect(screen.getByRole('button', { name: /Widget A/ })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: /Widget B/ })).toBeInTheDocument();
    });

    it('marks only the selectedId tile as selected', () => {
        renderStage({ selectedId: 'acme-b' });
        expect(screen.getByRole('button', { name: /Widget B/ })).toHaveAttribute(
            'data-selected',
            'true'
        );
        expect(screen.getByRole('button', { name: /Widget A/ })).toHaveAttribute(
            'data-selected',
            'false'
        );
    });

    it('marks no tile selected when selectedId is undefined', () => {
        renderStage();
        expect(screen.getByRole('button', { name: /Widget A/ })).toHaveAttribute(
            'data-selected',
            'false'
        );
        expect(screen.getByRole('button', { name: /Widget B/ })).toHaveAttribute(
            'data-selected',
            'false'
        );
    });

    it('clicking a tile calls onPick with its id', () => {
        const { onPick } = renderStage();
        fireEvent.click(screen.getByRole('button', { name: /Widget A/ }));
        expect(onPick).toHaveBeenCalledWith('acme-a');
    });

    it('clicking another tile while one is selected calls onPick with the new id (switch)', () => {
        const { onPick } = renderStage({ selectedId: 'acme-a' });
        fireEvent.click(screen.getByRole('button', { name: /Widget B/ }));
        expect(onPick).toHaveBeenCalledWith('acme-b');
    });

    it('clicking the already-selected tile still calls onPick with its id (no deselect)', () => {
        const { onPick } = renderStage({ selectedId: 'acme-a' });
        fireEvent.click(screen.getByRole('button', { name: /Widget A/ }));
        expect(onPick).toHaveBeenCalledWith('acme-a');
    });

    it('shows the search field on a short catalog too', () => {
        renderStage({
            catalog: [
                entry('acme-a', 'Widget A'),
                entry('acme-b', 'Widget B'),
                entry('acme-c', 'Widget C'),
                entry('acme-d', 'Widget D'),
                entry('acme-e', 'Widget E'),
            ],
        });
        expect(screen.getByTestId('spectrum-searchfield')).toBeInTheDocument();
    });

    it('shows the search field past the threshold', () => {
        renderStage({ catalog: sixEntries() });
        expect(screen.getByTestId('spectrum-searchfield')).toBeInTheDocument();
    });

    it('typing filters tiles by name (case-insensitive)', () => {
        renderStage({ catalog: sixEntries() });
        fireEvent.change(screen.getByTestId('spectrum-searchfield'), {
            target: { value: 'widget' },
        });
        expect(screen.getByRole('button', { name: /Widget A/ })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: /Widget B/ })).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: /Gadget C/ })).not.toBeInTheDocument();
        expect(screen.queryByRole('button', { name: /Gizmo E/ })).not.toBeInTheDocument();
    });

    it('the filter matches descriptions too', () => {
        renderStage({ catalog: sixEntries() });
        fireEvent.change(screen.getByTestId('spectrum-searchfield'), {
            target: { value: 'special sauce' },
        });
        expect(screen.getByRole('button', { name: /Gizmo F/ })).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: /Widget A/ })).not.toBeInTheDocument();
    });

    // A query of only spaces is not a query. Untrimmed it is truthy, so every
    // tile fails the match and the gallery blanks to "No integrations match" —
    // one stray keystroke and the catalog appears empty.
    it('treats a whitespace-only query as no query at all', () => {
        renderStage({ catalog: sixEntries() });
        fireEvent.change(screen.getByTestId('spectrum-searchfield'), {
            target: { value: '   ' },
        });
        expect(screen.getByRole('button', { name: /Widget A/ })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: /Gizmo F/ })).toBeInTheDocument();
        expect(screen.queryByText(/No integrations match/)).not.toBeInTheDocument();
    });

    it('ignores padding around a real query', () => {
        renderStage({ catalog: sixEntries() });
        fireEvent.change(screen.getByTestId('spectrum-searchfield'), {
            target: { value: '  widget  ' },
        });
        expect(screen.getByRole('button', { name: /Widget A/ })).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: /Gadget C/ })).not.toBeInTheDocument();
    });

    it('shows an empty-state message when no entries match the query', () => {
        renderStage({ catalog: sixEntries() });
        fireEvent.change(screen.getByTestId('spectrum-searchfield'), {
            target: { value: 'zzz-no-match' },
        });
        expect(screen.getByText(/No integrations match/)).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: /Widget A/ })).not.toBeInTheDocument();
    });

    it('shows the empty-state message for an empty catalog', () => {
        renderStage({ catalog: [] });
        expect(screen.getByText(/No integrations match/)).toBeInTheDocument();
    });
});

describe('naming a picked entry (optional-name model, 2026-08-27)', () => {
    // On screen from the start, disabled until a pick: appearing ON the pick grew
    // the whole dialog under the SC's cursor (owner, 2026-09-21).
    it('shows the name field before a pick, disabled, saying what to do first', () => {
        renderStage();
        const field = screen.getByLabelText(/Name \(Optional\)/);
        expect(field).toBeDisabled();
        expect(field).toHaveAttribute('placeholder', 'Select an integration first');
    });

    it("shows the picked entry's name as the PLACEHOLDER, empty value, no validation", () => {
        const { onLabelChange } = renderStage({ selectedId: 'acme-a' });
        const field = screen.getByLabelText(/Name \(Optional\)/);
        expect(field).toHaveValue('');
        expect(field).toHaveAttribute('placeholder', 'Widget A');

        fireEvent.change(field, { target: { value: 'Order Sync' } });
        expect(onLabelChange).toHaveBeenCalledWith('Order Sync');
        expect(screen.queryByTestId('spectrum-textfield-error')).not.toBeInTheDocument();
    });
});

describe('node-version disclosure', () => {
    it('appends the install disclosure for entries that declare a nodeVersion', () => {
        renderStage({
            catalog: [
                {
                    id: 'kit',
                    name: 'Commerce Integration Starter Kit',
                    description: 'Sync scaffolding.',
                    kind: 'integration',
                    nodeVersion: '24',
                    source: { owner: 'adobe', repo: 'kit', branch: 'main' },
                },
            ],
        });

        // A note of its own, so the tile's clipped description never cuts it off.
        expect(screen.getByText('Installs Node 24 on first use.')).toHaveClass('choice-card-note');
        expect(screen.getByText('Sync scaffolding.')).toBeInTheDocument();
    });
});

// One Commerce instance runs one ERP integration (AB-78). Like the API Mesh tile once
// a project has its mesh, the tile stays in the gallery, greyed out. The words go in an
// amber note above the gallery, never on the tile, where they would be missed (owner).
describe('an entry that cannot be added here', () => {
    const MESSAGE = plain('Tailspin already has an ERP integration on this Commerce instance. Add your ERP there instead.');

    it('greys its tile out, and leaves the others alone', () => {
        renderStage({ unavailable: { message: MESSAGE, ids: ['acme-a'] } });

        expect(screen.getByRole('button', { name: /Widget A/ })).toBeDisabled();
        expect(screen.getByRole('button', { name: /Widget B/ })).toBeEnabled();
    });

    it('says why and what to do in an amber note above the gallery, not a box and not on the tile', () => {
        renderStage({ unavailable: { message: MESSAGE, ids: ['acme-a'] } });

        const note = screen.getByTestId('catalog-unavailable');
        expect(note).toHaveTextContent(MESSAGE);
        expect(note).toHaveClass('intflow-catalog-note', 'text-notice');
        expect(note).not.toHaveClass('inline-notice');
        expect(note.parentElement?.firstElementChild).toBe(note);
        expect(screen.getByRole('button', { name: /Widget A/ })).not.toHaveTextContent(MESSAGE);
    });

    it('cannot be picked', () => {
        const { onPick } = renderStage({ unavailable: { message: MESSAGE, ids: ['acme-a'] } });

        fireEvent.click(screen.getByRole('button', { name: /Widget A/ }));

        expect(onPick).not.toHaveBeenCalled();
    });

    it('drops the name field when no tile can be picked', () => {
        renderStage({ unavailable: { message: MESSAGE, ids: ['acme-a', 'acme-b'] } });

        expect(screen.queryByLabelText(/Name \(Optional\)/)).not.toBeInTheDocument();
    });

    it('keeps the name field while another tile can still be picked — control', () => {
        renderStage({ unavailable: { message: MESSAGE, ids: ['acme-a'] } });

        expect(screen.getByLabelText(/Name \(Optional\)/)).toBeInTheDocument();
    });

    it('shows no note when nothing listed is unavailable', () => {
        renderStage({ unavailable: { message: MESSAGE, ids: ['not-listed'] } });

        expect(screen.queryByTestId('catalog-unavailable')).not.toBeInTheDocument();
    });
});
