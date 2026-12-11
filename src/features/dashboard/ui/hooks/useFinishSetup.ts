/**
 * useFinishSetup — the project dashboard's Finish Setup guide (PL-101): whether it is open, what
 * opens it (the "N steps remaining" line, or the creation end screen's Finish Setup arriving as
 * `openFinishSetup`), Open Commerce Admin, and the run behind Apply.
 *
 * Apply runs the fix of the step it is on (`applySteps`): Repair the Site Configuration asks for
 * the repair command, and Republish the Code runs the dashboard's own Republish, in its own
 * progress window. The guide closes for either, as the integration guide hands a run that needs a window to the progress
 * window (`useGuideRun`'s `onAsk`). A successful Republish checks the step again on the extension
 * side (`republishStorefrontContent`, whichever door ran it), and the status push it ends with
 * redraws the line, the dots and, reopened, the guide.
 *
 * The steps are not held here: they arrive on every status push, current, and the guide is handed
 * them on each render (the integration guide's rule).
 *
 * @module features/dashboard/ui/hooks/useFinishSetup
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { webviewClient } from '@/core/ui/utils/WebviewClient';
import type { GuideRun } from '@/features/dashboard/ui/components/integrations/useGuideRun';
import {
    REPUBLISH_CODE_STEP,
    SITE_CONFIG_STEP,
} from '@/features/eds/services/storefront/finishSetupStepIds';
import type { FinishSetupStatus } from '@/types/webviewPayloads';

/**
 * Apply each step's own fix (PL-101), in the guide's order: the repair first, waited for (the
 * command shows its own progress and its own answer, and republishes the settings itself), then
 * Republish in its own window. A repair that did not answer in time does not stop the Republish:
 * the command has already said what happened. Finish Setup steps have no undo, so the run's mode
 * is not read.
 */
async function applySteps(stepIds: readonly string[], republish: () => void): Promise<void> {
    if (stepIds.includes(SITE_CONFIG_STEP)) {
        await webviewClient.request('repairSiteConfiguration').catch(() => undefined);
    }
    if (stepIds.includes(REPUBLISH_CODE_STEP)) republish();
}

export interface FinishSetupControls {
    /** The steps, as the last status push carried them. */
    status?: FinishSetupStatus;
    isOpen: boolean;
    open: () => void;
    close: () => void;
    /** Opens Commerce Admin; settles once its window is likely up. */
    openAdmin: () => Promise<unknown>;
    /** Apply's run: each step's fix. Absent when the dashboard has no Republish (not a storefront). */
    run?: GuideRun;
}

/**
 * @param status - the steps from the dashboard's status
 * @param openOnArrival - the dashboard was opened for the guide: open it once steps arrive
 * @param republish - the dashboard's Republish, which Apply runs; absent, no Apply
 * @returns the guide's controls
 */
export function useFinishSetup(
    status: FinishSetupStatus | undefined,
    openOnArrival: boolean | undefined,
    republish: (() => void) | undefined,
): FinishSetupControls {
    const [isOpen, setIsOpen] = useState(false);
    const open = useCallback(() => setIsOpen(true), []);
    const close = useCallback(() => setIsOpen(false), []);

    // The end screen's Finish Setup: open once, when the first status with steps lands.
    const openedOnArrival = useRef(false);
    const hasSteps = (status?.items.length ?? 0) > 0;
    useEffect(() => {
        if (!openOnArrival || !hasSteps || openedOnArrival.current) return;
        openedOnArrival.current = true;
        setIsOpen(true);
    }, [openOnArrival, hasSteps]);

    const openAdmin = useCallback(() => webviewClient.request('openAdminPanel'), []);

    const run = useMemo<GuideRun | undefined>(() => {
        if (!republish) return undefined;
        return {
            running: false,
            stepIds: [],
            results: {},
            start: (_mode, stepIds) => {
                setIsOpen(false);
                void applySteps(stepIds, republish);
            },
        };
    }, [republish]);

    return { status, isOpen, open, close, openAdmin, run };
}
