/**
 * How many ticked boxes in a scrolling table are out of view (PL-140, owner 2026-12-14).
 *
 * The Updates window's Apply counts every ticked update, seen or not (owner, 2026-11-07), and
 * its list scrolls; with some ticked boxes below the edge, the number on Apply did not match the
 * boxes on screen. The window says how many are out of view, read from here.
 *
 * A box is out of view when none of it shows between the table's fixed header and the scroller's
 * bottom edge. A list that has not been laid out (no height) has nothing out of view.
 *
 * @module features/projects-dashboard/ui/hooks/useTickedOutOfView
 */

import { type RefObject, useEffect, useState } from 'react';

/** The ticked boxes in `scroller`'s table body that are wholly above or below what it shows. */
export function countTickedOutOfView(scroller: HTMLElement): number {
    const box = scroller.getBoundingClientRect();
    if (box.height === 0) return 0;
    const header = scroller.querySelector('thead')?.getBoundingClientRect().height ?? 0;
    const top = box.top + header;
    const ticked = scroller.querySelectorAll<HTMLInputElement>(
        'tbody input[type="checkbox"]:checked',
    );
    return Array.from(ticked).filter((input) => {
        const row = (input.closest('label') ?? input).getBoundingClientRect();
        return row.bottom <= top || row.top >= box.bottom;
    }).length;
}

/**
 * The count for the scroller `scrollRef` holds, measured again on its scroll, on a window resize,
 * and whenever `ticked` changes.
 *
 * @param scrollRef - the element that scrolls
 * @param ticked - what is ticked; a new value means the boxes changed
 */
export function useTickedOutOfView(
    scrollRef: RefObject<HTMLElement | null>,
    ticked: ReadonlySet<string>,
): number {
    const [count, setCount] = useState(0);
    useEffect(() => {
        const scroller = scrollRef.current;
        if (!scroller) return undefined;
        const measure = () => setCount(countTickedOutOfView(scroller));
        measure();
        scroller.addEventListener('scroll', measure, { passive: true });
        window.addEventListener('resize', measure);
        return () => {
            scroller.removeEventListener('scroll', measure);
            window.removeEventListener('resize', measure);
        };
    }, [scrollRef, ticked]);
    return count;
}
