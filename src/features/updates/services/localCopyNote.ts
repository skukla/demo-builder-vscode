/**
 * What the Updates window and the agent say about a project's local storefront copy after an
 * update (EDS-130). One set of words for both surfaces.
 *
 * The update has already reached GitHub, so a copy left as it is reads as a quiet note under
 * the update, never as a warning (owner, 2026-12-09: "an update that worked shows green").
 *
 * @module features/updates/services/localCopyNote
 */

import { COULDNT_TELL, plain, plainLine, type PlainText } from '@/core/utils/plainText';
import type { LocalRefreshOutcome } from '@/features/updates/services/localStorefrontRefresh';

/** How the local copy step went: running, then done, with a note when the copy was left as it is. */
export type LocalCopyOutcome =
    | { state: 'running' }
    | {
          state: 'done';
          /** Set when the copy was left as it is: what the SC reads under the update. */
          note?: PlainText;
          /** The changed files Replace Changed Files would replace with GitHub's version. */
          changedFiles?: string[];
      };

const STOREFRONT_UPDATED = plain('The storefront itself is updated.');

/**
 * The quiet note for a copy left as it is.
 *
 * @param left - why, as the refresh answered; undefined when it could not tell
 * @returns one or more sentences, ending with the storefront being updated
 */
export function localCopyNote(
    left: Extract<LocalRefreshOutcome, { kind: 'left' }> | undefined,
): PlainText {
    if (!left)
        return plainLine`The storefront's copy on this computer was not refreshed. ${COULDNT_TELL} ${STOREFRONT_UPDATED}`;
    const files = left.files ?? [];
    if (files.length === 1) {
        return plainLine`The storefront's copy on this computer was not refreshed because a file there was changed. ${STOREFRONT_UPDATED}`;
    }
    if (files.length > 1) {
        return plainLine`The storefront's copy on this computer was not refreshed because files there were changed. ${STOREFRONT_UPDATED}`;
    }
    return plainLine`The storefront's copy on this computer was not refreshed: ${left.plain}. ${STOREFRONT_UPDATED}`;
}

/** A refresh's outcome as the local copy step ends: done, with the note when it was left. */
export function localCopyOutcomeOf(outcome: LocalRefreshOutcome): LocalCopyOutcome {
    if (outcome.kind !== 'left') return { state: 'done' };
    const changedFiles = outcome.files?.length ? { changedFiles: outcome.files } : {};
    return { state: 'done', note: localCopyNote(outcome), ...changedFiles };
}
