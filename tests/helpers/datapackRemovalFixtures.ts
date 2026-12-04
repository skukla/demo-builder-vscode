/**
 * Typed shapes for a datapack removal's answers, so a fake removal cannot answer in a shape the
 * code no longer reads (root CLAUDE.md, "A shape written where the compiler cannot read it").
 *
 * @module tests/helpers/datapackRemovalFixtures
 */

import { plain } from '@/core/utils/plainText';
import type {
    SampleDataDeps,
    SampleDataResult,
} from '@/features/data-installer/services/projectDatapackInstall';
import type { DatapackRemoval } from '@/features/eds/services/reset/resetDatapackStep';

/** What the watcher hands back for a finished job (`SampleDataDeps.watch`). */
export type WatchedJob = Awaited<ReturnType<SampleDataDeps['watch']>>;

/** The engine's raw note on a removal that left part of the pack in Commerce: for the Debug Logs only. */
const LEFT_NOTE = 'Kept categories 40, 41: Commerce answered 400 for categories/40.';

/** The same, in the plain words every screen shows (`scLines`, DI-24). */
export const LEFT_LINE = plain('Kept 2 categories: products you added are in them.');

/** What a removal took out of the pack's shared catalog, which stays in the store (DI-25). */
export const DETACHED_LINE = plain('Took 1 product out of the shared catalog Gold; it stays in the store.');

/** A watched removal that took everything out, and the SC's product out of the pack's catalog first. */
export const WATCHED_DETACHED: WatchedJob = {
    outcome: 'success',
    perType: { categories: 'success' },
    scLines: [DETACHED_LINE],
    detached: DETACHED_LINE,
};

/** The removal phase's result for the same job (`removeSampleData`). */
export const RESULT_DETACHED: SampleDataResult = { ran: true, ...WATCHED_DETACHED };

/** A watched removal that ran clean but left part of the pack in the store, with its note and plain line. */
export const WATCHED_LEFT_IN_STORE: WatchedJob = {
    outcome: 'success',
    perType: { categories: 'success' },
    leftInStore: true,
    note: LEFT_NOTE,
    scLines: [LEFT_LINE],
};

/** The removal phase's result for the same job (`removeSampleData`). */
export const RESULT_LEFT_IN_STORE: SampleDataResult = {
    ran: true,
    outcome: 'success',
    perType: { categories: 'success' },
    leftInStore: true,
    note: LEFT_NOTE,
    scLines: [LEFT_LINE],
};

/** What the reset's removal says of it (`removeProjectSampleDataOutcome`): the plain line, never the note. */
export const REMOVAL_LEFT_IN_STORE: DatapackRemoval = { leftInStore: true, scLines: [LEFT_LINE] };

/** The removal phase's result when no website and store view was ever recorded (`removeSampleData`). */
export const RESULT_NO_TARGET: SampleDataResult = {
    ran: false,
    skipped: true,
    noTarget: true,
    reason: 'No website and store view were recorded for this project.',
};

/**
 * What the reset's removal says of it: nothing to remove, since nothing can have been installed
 * (step-07 noTarget, owner 2026-11-14). Every door carries on with no stop and no line.
 */
export const REMOVAL_NO_TARGET: DatapackRemoval = { noTarget: true };
