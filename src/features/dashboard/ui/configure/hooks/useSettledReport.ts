/**
 * useSettledReport — tells Configure's root whether the screen is settled (AI-101).
 *
 * Settled is nothing unsaved and nothing under way (a save, a deploy, the Republish window, the
 * connection question). Only then may `ConfigureRoot` redraw the screen from the project after a
 * save made elsewhere: a redraw starts the screen over, which would drop an unsaved edit or close
 * what is open.
 *
 * @module features/dashboard/ui/configure/hooks/useSettledReport
 */

import { useEffect } from 'react';

/**
 * Report the screen settled or not, each time that changes.
 *
 * @param unsaved - something differs from the last save
 * @param busy - a save, deploy, Republish or question is under way
 * @param onSettledChange - told the new value; absent, nothing is reported
 */
export function useSettledReport(
    unsaved: boolean,
    busy: boolean,
    onSettledChange: ((settled: boolean) => void) | undefined,
): void {
    const settled = !unsaved && !busy;
    useEffect(() => {
        onSettledChange?.(settled);
    }, [settled, onSettledChange]);
}
