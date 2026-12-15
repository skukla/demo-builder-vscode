/**
 * useBlockLibraryChoices Hook
 *
 * The block libraries the Configure screen offers, kept LIVE (EDS-39). The
 * catalog lists are fixed for the screen's lifetime; the custom list comes from
 * the `demoBuilder.blockLibraries.custom` setting, which the SC edits through
 * the picker's own "Configure custom libraries in Settings" link while Configure
 * stays open. The extension pushes `customBlockLibraryDefaultsUpdated` when that
 * setting changes (`commands/configure.ts`), the same message the wizard follows
 * (`useWizardSettings`), and this hook swaps the new list in, until the screen is
 * handed new choices: a save made elsewhere re-reads them whole (AI-101), setting
 * included, and they replace a list pushed before them.
 *
 * @module features/dashboard/ui/configure/hooks/useBlockLibraryChoices
 */

import { useEffect, useMemo, useRef, useState } from 'react';
import { webviewClient } from '@/core/ui/utils/WebviewClient';
import type { CustomBlockLibrary } from '@/types/blockLibraries';
import type {
    ConfigureBlockLibraryChoices,
    CustomBlockLibraryDefaultsUpdatedPayload,
} from '@/types/webviewPayloads';

/**
 * Hold the Configure screen's block-library choices, following setting changes.
 *
 * @param initialChoices - what the extension sent at open, if anything
 * @returns the choices with the latest custom list, or undefined when none were sent
 */
export function useBlockLibraryChoices(
    initialChoices: ConfigureBlockLibraryChoices | undefined,
): ConfigureBlockLibraryChoices | undefined {
    // The pushed list, and the choices it arrived on top of.
    const [pushed, setPushed] = useState<{
        over: ConfigureBlockLibraryChoices | undefined;
        list: CustomBlockLibrary[];
    }>();
    const current = useRef(initialChoices);
    current.current = initialChoices;

    useEffect(
        () =>
            webviewClient.onMessage('customBlockLibraryDefaultsUpdated', (data) => {
                const payload = data as CustomBlockLibraryDefaultsUpdatedPayload;
                setPushed({ over: current.current, list: payload.customBlockLibraryDefaults });
            }),
        [],
    );

    return useMemo(() => {
        if (!initialChoices || pushed?.over !== initialChoices) return initialChoices;
        return { ...initialChoices, customDefaults: pushed.list };
    }, [initialChoices, pushed]);
}
