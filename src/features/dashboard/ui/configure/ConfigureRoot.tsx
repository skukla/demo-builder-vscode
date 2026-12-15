/**
 * ConfigureRoot — the Configure screen, kept up to date with the project (AI-101).
 *
 * An agent's tool saved the project while Configure was open, and the screen kept showing what it
 * had loaded (owner, 2026-12-14). The extension pushes `projectSaved` on every save of this
 * screen's project, its own Save's included. The root then asks for the screen's data again
 * (`configure-reload`, the read opening the screen does) and hands it to the SAME screen, which
 * shows it at once and keeps anything the SC has not saved (owner, 2026-12-15: "if I happen to
 * have configure open, I'd see it"). It waits only while the screen is not settled
 * (`onSettledChange`: a save, deploy, Republish window or connection question under way), so the
 * new project never lands in the middle of one, and drops a read begun before one of those started: it may predate the screen's own Save.
 *
 * @module features/dashboard/ui/configure/ConfigureRoot
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ConfigureScreen } from './ConfigureScreen';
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
    // How many times the screen has become busy. A read is shown only if none began while it was
    // on its way: a save here then may still be running, or may have ended with the reply holding
    // the project from before it, which would put back what the SC just saved.
    const busySpells = useRef(0);

    useEffect(() => webviewClient.onMessage('projectSaved', () => setOutOfDate(true)), []);

    useEffect(() => {
        if (!outOfDate || !settled || reading) return;
        setReading(true);
        setOutOfDate(false);
        const sentDuring = busySpells.current;
        webviewClient
            .request<ConfigureRootData>('configure-reload')
            .then((fresh) => {
                if (!fresh?.project || !fresh.componentsData) return;
                // Something ran here meanwhile: read again once nothing is running.
                if (busySpells.current === sentDuring) setData(fresh);
                else setOutOfDate(true);
            })
            .catch(() => {
                // Not read: the screen stays as it was, as it did before AI-101.
            })
            .finally(() => setReading(false));
    }, [outOfDate, settled, reading]);

    const onSettledChange = useCallback((next: boolean) => {
        if (!next) busySpells.current += 1;
        setSettled(next);
    }, []);

    return <ConfigureScreen {...data} onSettledChange={onSettledChange} />;
}
