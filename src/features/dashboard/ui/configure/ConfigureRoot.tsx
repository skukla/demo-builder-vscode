/**
 * ConfigureRoot — the Configure screen, redrawn from the project after a save made elsewhere (AI-101).
 *
 * An agent's tool saved the project while Configure was open, and the screen kept showing what it
 * had loaded (owner, 2026-12-14). The extension pushes `projectSaved` on every save of this screen's
 * project but its own Save; the screen is then out of date. As soon as it is settled (nothing
 * unsaved, nothing under way, `ConfigureScreen`'s `onSettledChange`), it asks for its data again
 * (`configure-reload`, the read opening the screen does) and is redrawn from it, keyed as a fresh
 * `init` is (`initKey.ts`). Unsaved edits are kept: the redraw waits until they are saved or undone.
 *
 * @module features/dashboard/ui/configure/ConfigureRoot
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ConfigureScreen } from './ConfigureScreen';
import { keyForInit } from './initKey';
import { webviewClient } from '@/core/ui/utils/WebviewClient';
import type { ConfigureInitialData } from '@/types/webviewPayloads';

/** The screen's data as the extension sent it, with the two fields the entry guards on. */
export type ConfigureRootData = Partial<ConfigureInitialData> &
    Pick<ConfigureInitialData, 'project' | 'componentsData'>;

/**
 * Configure, kept up to date with the project.
 *
 * @param props.init - the `init` payload; a new one (Configure re-opened) starts over from it
 */
export function ConfigureRoot({ init }: { init: ConfigureRootData }): React.ReactElement {
    const [data, setData] = useState(init);
    const [outOfDate, setOutOfDate] = useState(false);
    const [settled, setSettled] = useState(true);
    // State, not a ref: a save told during a read re-runs the effect when the read ends.
    const [reading, setReading] = useState(false);
    // Read when the reply lands: the SC may have started editing while it was on its way.
    const settledNow = useRef(true);
    // The section on screen, so a redraw opens on it rather than the first.
    const section = useRef<string | undefined>(undefined);

    useEffect(() => webviewClient.onMessage('projectSaved', () => setOutOfDate(true)), []);

    useEffect(() => {
        if (!outOfDate || !settled || reading) return;
        setReading(true);
        setOutOfDate(false);
        webviewClient
            .request<ConfigureRootData>('configure-reload')
            .then((fresh) => {
                if (!fresh?.project || !fresh.componentsData) return;
                // An edit begun meanwhile is kept: the redraw waits for it, as for any edit.
                if (settledNow.current) setData(fresh);
                else setOutOfDate(true);
            })
            .catch(() => {
                // Not read: the screen stays as it was, as it did before AI-101.
            })
            .finally(() => setReading(false));
    }, [outOfDate, settled, reading]);

    const onSettledChange = useCallback((next: boolean) => {
        settledNow.current = next;
        setSettled(next);
    }, []);
    const onSectionChange = useCallback((id: string) => {
        section.current = id;
    }, []);

    return (
        <ConfigureScreen
            key={keyForInit(data)}
            {...data}
            initialSectionId={section.current}
            onSectionChange={onSectionChange}
            onSettledChange={onSettledChange}
        />
    );
}
