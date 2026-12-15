/**
 * useFollowedChoice — a Configure choice that follows the project (AI-101).
 *
 * The authoring experience and the Commerce Admin choice. `saved` is what the project holds and
 * Save compares against; `value` is what the screen shows. A save made elsewhere while Configure is
 * open (an agent's tool) moves `saved`, and moves `value` with it unless the SC has changed the
 * choice and not saved it: their choice is kept and still differs, so Save still sends it (owner,
 * 2026-12-15). Configure's own Save makes the choice on screen the saved one (`markSaved`), until
 * the project is read again.
 *
 * It follows each read (`source`, the project object handed in), not only a change of value: after
 * the SC saves a choice, an agent setting it back to the one the screen opened with hands in the
 * same value as before, and the project now holds it.
 *
 * @module features/dashboard/ui/configure/hooks/useFollowedChoice
 */

import { useCallback, useEffect, useState } from 'react';

export interface FollowedChoice<T> {
    /** The choice on screen. */
    value: T;
    /** Change the choice on screen. */
    setValue: (value: T) => void;
    /** The choice the project holds: Save sends `value` only when it differs. */
    saved: T;
    /** A save recorded the choice on screen. */
    markSaved: () => void;
}

/**
 * Hold one choice, following the project's.
 *
 * @param incoming - the choice the project holds, as the screen was last handed it
 * @param source - the read it came from: a new one is followed even with the same value
 * @returns the choice on screen, the saved one, and their two setters
 */
export function useFollowedChoice<T>(incoming: T, source: object): FollowedChoice<T> {
    const [choice, setChoice] = useState({ value: incoming, saved: incoming });

    useEffect(() => {
        setChoice((current) => ({
            saved: incoming,
            value: current.value === current.saved ? incoming : current.value,
        }));
    }, [incoming, source]);

    const setValue = useCallback((value: T) => setChoice((current) => ({ ...current, value })), []);
    const markSaved = useCallback(
        () => setChoice((current) => ({ ...current, saved: current.value })),
        [],
    );

    return { value: choice.value, setValue, saved: choice.saved, markSaved };
}
