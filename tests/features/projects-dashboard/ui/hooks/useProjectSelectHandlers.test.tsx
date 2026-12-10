/**
 * useProjectSelectHandlers — how a project tile answers a click or a key.
 *
 * Driven through a bare tile rendered with real DOM events, so the modifier keys
 * arrive the way a browser sends them. The card and row suites cover the same
 * contract through their own markup; this one pins the hook's rules on their own:
 * shift or cmd opens a new window on click, only shift does on a key, selecting
 * ticks instead of opening, and a project still being created does nothing.
 */
import { fireEvent, render, screen } from '@testing-library/react';
import React from 'react';
import {
    useProjectSelectHandlers,
    type ProjectSelectHandler,
} from '@/features/projects-dashboard/ui/hooks/useProjectSelectHandlers';
import type { Project } from '@/types/base';
import { createProjectsDashboardProject } from '../../testUtils';

const ACME = createProjectsDashboardProject({ name: 'acme', title: 'Acme', path: '/p/acme' });

function Tile(props: {
    project: Project;
    onSelect: ProjectSelectHandler;
    onToggle?: (project: Project) => void;
}) {
    const { handleClick, handleKeyDown } = useProjectSelectHandlers(
        props.project,
        props.onSelect,
        props.onToggle
    );
    return (
        <div role="button" tabIndex={0} onClick={handleClick} onKeyDown={handleKeyDown}>
            tile
        </div>
    );
}

function renderTile(project: Project = ACME, onToggle?: (project: Project) => void) {
    const onSelect = jest.fn<void, Parameters<ProjectSelectHandler>>();
    render(<Tile project={project} onSelect={onSelect} onToggle={onToggle} />);
    return { onSelect, tile: screen.getByRole('button') };
}

describe('a click', () => {
    it('opens the project in this window', () => {
        const { onSelect, tile } = renderTile();

        fireEvent.click(tile);

        expect(onSelect).toHaveBeenCalledTimes(1);
        expect(onSelect).toHaveBeenCalledWith(ACME);
    });

    it.each([
        ['shift', { shiftKey: true }],
        ['cmd', { metaKey: true }],
    ])('with %s held opens it in a new window', (_name, modifier) => {
        const { onSelect, tile } = renderTile();

        fireEvent.click(tile, modifier);

        expect(onSelect).toHaveBeenCalledWith(ACME, { forceNewWindow: true });
    });
});

describe('a key', () => {
    it.each(['Enter', ' '])('%j opens the project in this window', (key) => {
        const { onSelect, tile } = renderTile();

        fireEvent.keyDown(tile, { key });

        expect(onSelect).toHaveBeenCalledTimes(1);
        expect(onSelect).toHaveBeenCalledWith(ACME);
    });

    it('with shift held opens it in a new window', () => {
        const { onSelect, tile } = renderTile();

        fireEvent.keyDown(tile, { key: 'Enter', shiftKey: true });

        expect(onSelect).toHaveBeenCalledWith(ACME, { forceNewWindow: true });
    });

    it('with only cmd held still opens it in this window: cmd-Enter is not a VS Code convention', () => {
        const { onSelect, tile } = renderTile();

        fireEvent.keyDown(tile, { key: 'Enter', metaKey: true });

        expect(onSelect).toHaveBeenCalledWith(ACME);
    });
});

describe('while the list is selecting', () => {
    it('a click or a key ticks the project and never opens it', () => {
        const onToggle = jest.fn();
        const { onSelect, tile } = renderTile(ACME, onToggle);

        fireEvent.click(tile, { shiftKey: true });
        fireEvent.keyDown(tile, { key: 'Enter' });

        expect(onToggle).toHaveBeenCalledTimes(2);
        expect(onToggle).toHaveBeenCalledWith(ACME);
        expect(onSelect).not.toHaveBeenCalled();
    });
});

describe('a tile already on screen', () => {
    // The list re-renders the same tile when selection starts; the click must follow it.
    it('ticks instead of opening once selection starts', () => {
        const onSelect = jest.fn<void, Parameters<ProjectSelectHandler>>();
        const onToggle = jest.fn();
        const { rerender } = render(<Tile project={ACME} onSelect={onSelect} />);

        rerender(<Tile project={ACME} onSelect={onSelect} onToggle={onToggle} />);
        fireEvent.click(screen.getByRole('button'));

        expect(onToggle).toHaveBeenCalledWith(ACME);
        expect(onSelect).not.toHaveBeenCalled();
    });
});

describe('a project still being created', () => {
    it('neither opens nor ticks on a click or a key', () => {
        const onToggle = jest.fn();
        const creating = createProjectsDashboardProject({ name: 'new', status: 'creating' });
        const { onSelect, tile } = renderTile(creating, onToggle);

        fireEvent.click(tile);
        fireEvent.keyDown(tile, { key: 'Enter' });

        expect(onSelect).not.toHaveBeenCalled();
        expect(onToggle).not.toHaveBeenCalled();
    });

    it('control: the same tile opens once the project is ready', () => {
        const ready = createProjectsDashboardProject({ name: 'new', status: 'ready' });
        const { onSelect, tile } = renderTile(ready);

        fireEvent.click(tile);

        expect(onSelect).toHaveBeenCalledTimes(1);
    });
});
