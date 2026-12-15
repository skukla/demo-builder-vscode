/**
 * useBlockLibrarySelection Hook
 *
 * The block libraries ticked on the Configure screen's Block Libraries tab (EDS-39).
 * Seeded from what the project has recorded, and lifted to ConfigureScreen so a
 * tick survives switching tabs, like every other value on the screen.
 *
 * `changedSelection` is undefined until the SC touches the picker. Save sends
 * the selection only then: a Configure window that was opened before another
 * surface changed the libraries would otherwise write its old list back.
 *
 * The picker follows the project: a save made elsewhere while the screen is open
 * (an agent's tool) shows at once. The SC's own ticks and unticks are kept, per
 * library, until saved, and laid over it (AI-101, owner 2026-12-15): an agent's
 * change to any other library still shows, and Save does not undo it.
 *
 * @module features/dashboard/ui/configure/hooks/useBlockLibrarySelection
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import type { Project } from '@/types/base';
import type { CustomBlockLibrary } from '@/types/blockLibraries';

/** The two recorded lists, in the shape `save-configuration` carries them. */
export interface BlockLibrarySelection {
    /** Catalog library ids. */
    selectedBlockLibraries: string[];
    /** Custom libraries, from the `demoBuilder.blockLibraries.custom` setting. */
    customBlockLibraries: CustomBlockLibrary[];
}

export interface UseBlockLibrarySelectionProps {
    /** The project being configured: its recorded libraries seed the picker. */
    project: Project;
}

export interface UseBlockLibrarySelectionReturn extends BlockLibrarySelection {
    /** Tick or untick a catalog library. */
    toggleBlockLibrary: (libraryId: string, isSelected: boolean) => void;
    /** Tick or untick a custom library (matched by owner and repository). */
    toggleCustomLibrary: (library: CustomBlockLibrary, isSelected: boolean) => void;
    /** The selection to save, or undefined while the picker is untouched. */
    changedSelection: BlockLibrarySelection | undefined;
    /** A save recorded the selection: the picker is untouched again (AI-101). */
    markSaved: () => void;
}

function sameRepository(a: CustomBlockLibrary, b: CustomBlockLibrary): boolean {
    return a.source.owner === b.source.owner && a.source.repo === b.source.repo;
}

/** The SC's ticks and unticks since the last save, the latest last. */
interface Edits {
    catalog: { libraryId: string; isSelected: boolean }[];
    custom: { library: CustomBlockLibrary; isSelected: boolean }[];
}

const NO_EDITS: Edits = { catalog: [], custom: [] };

/** The project's catalog libraries, with the SC's ticks laid over them. */
function withCatalogEdits(base: string[], edits: Edits['catalog']): string[] {
    const unticked = new Set(edits.filter((e) => !e.isSelected).map((e) => e.libraryId));
    const kept = base.filter((id) => !unticked.has(id));
    const added = edits
        .filter((e) => e.isSelected && !kept.includes(e.libraryId))
        .map((e) => e.libraryId);
    return [...kept, ...added];
}

/** The project's custom libraries, with the SC's ticks laid over them; a tick goes last. */
function withCustomEdits(
    base: CustomBlockLibrary[],
    edits: Edits['custom'],
): CustomBlockLibrary[] {
    const kept = base.filter((entry) => !edits.some((e) => sameRepository(e.library, entry)));
    return [...kept, ...edits.filter((e) => e.isSelected).map((e) => e.library)];
}

/**
 * Hold the block-library choice for the Configure screen.
 *
 * @param props - the project whose recorded libraries seed the choice
 * @returns the current lists, the two toggles, and what Save should send
 */
export function useBlockLibrarySelection({
    project,
}: UseBlockLibrarySelectionProps): UseBlockLibrarySelectionReturn {
    // What the project holds, as last read or saved here: it follows a save made elsewhere.
    const [base, setBase] = useState(() => ({
        selected: project.selectedBlockLibraries ?? [],
        custom: project.customBlockLibraries ?? [],
    }));
    const [edits, setEdits] = useState<Edits>(NO_EDITS);

    useEffect(() => {
        setBase({
            selected: project.selectedBlockLibraries ?? [],
            custom: project.customBlockLibraries ?? [],
        });
    }, [project.selectedBlockLibraries, project.customBlockLibraries]);

    const selectedBlockLibraries = useMemo(
        () => withCatalogEdits(base.selected, edits.catalog),
        [base.selected, edits.catalog],
    );
    const customBlockLibraries = useMemo(
        () => withCustomEdits(base.custom, edits.custom),
        [base.custom, edits.custom],
    );

    const toggleBlockLibrary = useCallback((libraryId: string, isSelected: boolean) => {
        setEdits((current) => ({
            ...current,
            catalog: [
                ...current.catalog.filter((e) => e.libraryId !== libraryId),
                { libraryId, isSelected },
            ],
        }));
    }, []);

    const toggleCustomLibrary = useCallback((library: CustomBlockLibrary, isSelected: boolean) => {
        setEdits((current) => ({
            ...current,
            custom: [
                ...current.custom.filter((e) => !sameRepository(e.library, library)),
                { library, isSelected },
            ],
        }));
    }, []);

    const touched = edits !== NO_EDITS;
    const changedSelection = useMemo(
        () => (touched ? { selectedBlockLibraries, customBlockLibraries } : undefined),
        [touched, selectedBlockLibraries, customBlockLibraries],
    );

    // What was saved is what the project holds now, until it is read again.
    const markSaved = useCallback(() => {
        setBase({ selected: selectedBlockLibraries, custom: customBlockLibraries });
        setEdits(NO_EDITS);
    }, [selectedBlockLibraries, customBlockLibraries]);

    return {
        selectedBlockLibraries,
        customBlockLibraries,
        toggleBlockLibrary,
        toggleCustomLibrary,
        changedSelection,
        markSaved,
    };
}
