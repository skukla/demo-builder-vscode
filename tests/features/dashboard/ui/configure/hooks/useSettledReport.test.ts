/**
 * useSettledReport — whether Configure may be redrawn after a save made elsewhere (AI-101).
 *
 * Settled is nothing unsaved and nothing under way; either one holds the redraw, which would drop an
 * edit or close what is open. ConfigureScreen passes the causes in: a field, the block library
 * picker or a choice unsaved; a save, deploy, Republish window or connection question under way.
 */

import { renderHook } from '@testing-library/react';
import { useSettledReport } from '@/features/dashboard/ui/configure/hooks/useSettledReport';

function report(unsaved: boolean, busy: boolean): jest.Mock {
    const onSettledChange = jest.fn();
    renderHook(() => useSettledReport(unsaved, busy, onSettledChange));
    return onSettledChange;
}

describe('useSettledReport', () => {
    it('is settled with nothing unsaved and nothing under way', () => {
        expect(report(false, false)).toHaveBeenLastCalledWith(true);
    });

    it.each([
        ['something unsaved', true, false],
        ['something under way', false, true],
        ['both', true, true],
    ])('is not settled with %s', (_name, unsaved, busy) => {
        expect(report(unsaved, busy)).toHaveBeenLastCalledWith(false);
    });

    it('reports again only when the answer changes', () => {
        const onSettledChange = jest.fn();
        let busy = false;
        const { rerender } = renderHook(() => useSettledReport(false, busy, onSettledChange));

        rerender();
        busy = true;
        rerender();

        expect(onSettledChange.mock.calls).toEqual([[true], [false]]);
    });
});
