/**
 * useFollowedChoice — a Configure choice that follows the project (AI-101).
 *
 * The authoring experience and the Commerce Admin choice show what the project has, including a
 * change saved elsewhere while the screen is open, unless the SC has changed the choice and not
 * saved it: then theirs stays, and still counts as unsaved. The project is re-read whole, so the
 * choice follows each read (`source`), not only a change of its own value.
 */

import { act, renderHook } from '@testing-library/react';
import { useFollowedChoice } from '@/features/dashboard/ui/configure/hooks/useFollowedChoice';

const OPENED = {};

function render(initial: string) {
    return renderHook(({ incoming, source }) => useFollowedChoice(incoming, source), {
        initialProps: { incoming: initial, source: OPENED },
    });
}

describe('useFollowedChoice', () => {
    it('starts on what the project has, with nothing unsaved', () => {
        const { result } = render('classic');

        expect(result.current.value).toBe('classic');
        expect(result.current.saved).toBe('classic');
    });

    it('shows a choice saved elsewhere when the SC has not changed it', () => {
        const { result, rerender } = render('classic');

        rerender({ incoming: 'unified-shell', source: {} });

        expect(result.current.value).toBe('unified-shell');
        expect(result.current.saved).toBe('unified-shell');
    });

    it("keeps the SC's unsaved choice over one saved elsewhere, still unsaved", () => {
        const { result, rerender } = render('classic');
        act(() => result.current.setValue('mine'));

        rerender({ incoming: 'unified-shell', source: {} });

        expect(result.current.value).toBe('mine');
        expect(result.current.saved).toBe('unified-shell');
    });

    it('makes the choice on screen the saved one once a save succeeds', () => {
        const { result, rerender } = render('classic');
        act(() => result.current.setValue('unified-shell'));

        act(() => result.current.markSaved());
        rerender({ incoming: 'classic', source: OPENED });

        // The same project as opened: nothing was read, so the SC's saved choice stands.
        expect(result.current.saved).toBe('unified-shell');
        expect(result.current.value).toBe('unified-shell');
    });

    // Review C1: the SC saves a choice, then an agent sets it back to the one the screen opened
    // with. The value handed in is unchanged; the read is new, and it is what the project holds.
    it('follows a read that sets the choice back to the one the screen opened with', () => {
        const { result, rerender } = render('classic');
        act(() => result.current.setValue('unified-shell'));
        act(() => result.current.markSaved());

        rerender({ incoming: 'classic', source: {} });

        expect(result.current.value).toBe('classic');
        expect(result.current.saved).toBe('classic');
    });
});
