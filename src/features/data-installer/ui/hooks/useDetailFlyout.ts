/**
 * Which datapack the flyout shows, and the read of its details (walk F77, 2026-11-08).
 *
 * A card opens the flyout on the version it shows. The demo's own pack shows the demo's version,
 * but only once the screen has read which one that is (`get-datapack-import-target`); before then
 * the card shows its default, "main". Luma's flyout once opened on "main" while its card showed
 * eds-compatible, with no version chosen. So when the demo's version arrives and the flyout shows
 * the demo's own pack on another version the SC did not pick, the flyout moves to the demo's
 * version, provided the pack still lists it.
 *
 * Each read says why that version, and the extension writes it to Debug Logs, so the next
 * question of this kind has an answer there.
 *
 * It also says whether the open pack offers Undo Last Save (Phase 2, owner 2026-11-12), and to which
 * save: the datapack keeps two saves (`saveTrim.ts`), and the undo goes back to the one before the
 * newest. The `undo-last-save` handler checks the same things again before it runs.
 *
 * @module features/data-installer/ui/hooks/useDetailFlyout
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import { savesOf } from '../../packVersions';
import type { DatapackGroup } from '../../services/datapackCatalog';
import { webviewClient } from '@/core/ui/utils/WebviewClient';
import { failureSentence } from '@/core/utils/failureSentence';
import { plain, type PlainText } from '@/core/utils/plainText';
import type { DatapackId, DatapackStoreName, ProjectDatapack } from '@/types/datapack';

/** Why the flyout opened on its version, as Debug Logs say it. */
export const OPEN_WHY = {
    card: 'the version its card showed',
    demo: 'the version this demo uses',
} as const;

/** What the flyout's detail read is sent. */
export interface DetailRead {
    datapackName: string;
    version: string;
    store: DatapackStoreName;
    why?: string;
}

/**
 * The flyout's pack, and opening and closing it.
 *
 * @param a.load - the detail read (`get-datapack-detail`)
 * @param a.held - the pack the open project records, once read
 * @param a.versions - the versions the SC picked on the cards, by card key
 * @param a.groups - the cards, to check the demo's version is still listed
 */
export function useDetailFlyout(a: {
    load: (read: DetailRead) => void;
    held: ProjectDatapack | undefined;
    versions: Record<string, string>;
    groups: readonly DatapackGroup[];
}): {
    selected: DatapackId | undefined;
    selectedStore: DatapackStoreName;
    open: (id: DatapackId, store: DatapackStoreName) => void;
    close: () => void;
    /** The save Undo Last Save goes back to, when the open pack offers it. */
    undoTo: string | undefined;
} {
    const { load, held, versions, groups } = a;
    const [selected, setSelected] = useState<DatapackId | undefined>(undefined);
    const [selectedStore, setSelectedStore] = useState<DatapackStoreName>('installer');

    const show = useCallback(
        (id: DatapackId, store: DatapackStoreName, why: string): void => {
            setSelected(id);
            setSelectedStore(store);
            load({ datapackName: id.name, version: id.version, store, why });
        },
        [load],
    );
    const open = useCallback(
        (id: DatapackId, store: DatapackStoreName): void => show(id, store, OPEN_WHY.card),
        [show],
    );
    const close = useCallback((): void => setSelected(undefined), []);

    useEffect(() => {
        if (!selected || !held) return;
        const heldStore = held.store ?? 'installer';
        if (
            selected.name !== held.name ||
            selectedStore !== heldStore ||
            selected.version === held.version
        )
            return;
        if (versions[`${heldStore}:${held.name}`] !== undefined) return;
        const group = groups.find((g) => g.name === held.name && g.store === heldStore);
        if (!group?.versions.some((v) => v.id.version === held.version)) return;
        show({ name: held.name, version: held.version }, heldStore, OPEN_WHY.demo);
    }, [selected, selectedStore, held, versions, groups, show]);

    const undoTo = useMemo(() => undoTarget(groups, selected, selectedStore, held), [groups, selected, selectedStore, held]);
    return { selected, selectedStore, open, close, undoTo };
}

/**
 * The save Undo Last Save goes back to: offered only on the datapack the demo uses, shown on the
 * save it uses, when that is the SC's own library pack (not a team pack) with an earlier save and the
 * demo is on the newest one.
 */
function undoTarget(
    groups: readonly DatapackGroup[],
    selected: DatapackId | undefined,
    store: DatapackStoreName,
    held: ProjectDatapack | undefined,
): string | undefined {
    if (!selected || !held || held.store !== 'library' || store !== 'library') return undefined;
    if (selected.name !== held.name || selected.version !== held.version) return undefined;
    const group = groups.find((each) => each.name === held.name && each.store === 'library');
    if (!group || group.team) return undefined;
    const mine = group.versions.filter((version) => version.mine === true).map((version) => version.id.version);
    const [newest, previous] = savesOf(mine);
    return newest === held.version ? previous : undefined;
}

/**
 * Rename the SC's own library pack (step 07), the inline field's contract: null on success,
 * the reason otherwise. The field is the confirmation, so it is sent confirmed.
 */
export async function requestDatapackRename(id: DatapackId, displayName: string): Promise<PlainText | null> {
    try {
        const response = await webviewClient.request<{ success: boolean; error?: PlainText }>('rename-library-datapack', {
            datapackName: id.name,
            displayName,
            confirm: true,
        });
        return response?.success ? null : (response?.error ?? plain('Rename failed'));
    } catch (error) {
        return failureSentence(plain("Renaming didn't finish"), error);
    }
}
