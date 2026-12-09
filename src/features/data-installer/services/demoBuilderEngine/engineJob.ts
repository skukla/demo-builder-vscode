/**
 * One engine job's state in memory, and how it moves: a kind's clock, where a job stopped, how a
 * failure marks every kind not yet done, and what the window reads off it. Split from `engine.ts`
 * (PL-124 slice 2a), which runs the work; this holds what a job knows about itself.
 *
 * @module features/data-installer/services/demoBuilderEngine/engineJob
 */

import {
    type DataTypeStatus,
    FINISHING_STOP,
    type InstallCheck,
    type JobStatusSnapshot,
    type KeptRootStep,
    REPLACE_STOP,
} from '../../types';
import type { SkippedRow } from './kindContext';
import { isWorthRetrying } from './refusedRows';
import { plainOf, type PlainText } from '@/core/utils/plainText';
import { errorText } from '@/features/app-builder/services/storePreparation/setupContract';

/** A job as the engine holds it while it runs and after. */
export interface Job {
    perType: Record<string, DataTypeStatus>;
    /** Why it stopped, as the error said it: raw text for Debug Logs and agents. */
    reason?: string;
    /** The same in Demo Builder's own plain words, when the failure was one of ours (a `PlainError`). */
    shown?: PlainText;
    /** What installing again kept because the SC had changed it (step 05), in one line. */
    note?: string;
    /** How far the kind in progress has got, when it can say ("450 of 2,046 products"). */
    detail?: string;
    /** A removal kept containers holding the SC's things, so part of the pack is still in the store. */
    leftInStore?: boolean;
    /** The kept root's Admin step (step 12), for the result's rows. */
    keptRoot?: KeptRootStep;
    /** Seconds each kind took, and when the kind in progress began (`JobStatusSnapshot.timings`). */
    timings: Record<string, number>;
    kindStartedAt?: number;
    /** Every row the install skipped, Commerce's reason whole. */
    skipped?: SkippedRow[];
    /** The store checked against the pack once the install's products are in (`checkAfterInstall`). */
    check?: InstallCheck;
    /** The kind that failed: in progress when the job stopped, or the settings layer, which fails without stopping it. */
    stoppedAt?: string;
    /** Whether running the install again could get past what stopped it (`isWorthRetrying`). */
    retryable?: boolean;
    /** What the job is doing while no one kind is: reading the store first, the check at the end. */
    phase?: string;
    /** Every kind's rows are in: a stop from here is the finishing work's, not the last kind's. */
    finishing?: boolean;
    /** The note's lines the SC needs to read, in plain words; the rest are for the record and agents. */
    scLines?: PlainText[];
    /** A removal's line for what it took out of a shared catalog, also among `scLines` (DI-25). */
    detached?: PlainText;
    /** When the install wrote products: how long until storefront search shows them. */
    searchDelay?: PlainText;
    /** A line for each data type with a problem that did not stop the install (`rowNotesOf`). */
    rowNotes?: Record<string, PlainText>;
    /** Removing the pack the import replaces (walk F97), before anything is installed. */
    replacing?: DataTypeStatus;
    startedAt: number;
    finishedAt?: number;
}

/** Record the seconds the kind in progress took, once. */
export function stopClock(job: Job, kind: string | undefined): void {
    if (!kind || job.kindStartedAt === undefined) return;
    job.timings[kind] = Math.round((Date.now() - job.kindStartedAt) / 100) / 10;
    job.kindStartedAt = undefined;
}

/** Close the kind in progress: its state, and the seconds it took. */
export function endKind(job: Job, kind: string | undefined): void {
    if (!kind) return;
    job.perType[kind] = 'success';
    stopClock(job, kind);
}

/** Where a job stopped: removing the pack it replaces, the finishing work, or the kind in progress. */
function stopOf(job: Job): string | undefined {
    if (job.replacing === 'error') return REPLACE_STOP;
    if (job.finishing) return FINISHING_STOP;
    return Object.keys(job.perType).find((kind) => job.perType[kind] === 'processing');
}

/**
 * Mark every kind not yet finished as failed: the covering set must end terminal. Once every kind's
 * rows are in, the one kept in progress is done, and the stop is the finishing work's. A failure
 * of Demo Builder's own keeps its plain words beside the raw reason (PL-124 slice 2a).
 */
export function failRest(job: Job, error: unknown): void {
    job.reason = errorText(error);
    job.shown = plainOf(error);
    job.phase = job.detail = undefined;
    // A removal of the pack it replaces that stopped: nothing was installed, and its row says why.
    if (job.replacing === 'processing') job.replacing = 'error';
    const stoppedAt = stopOf(job);
    if (stoppedAt) job.stoppedAt = stoppedAt;
    job.retryable = isWorthRetrying(error);
    for (const [kind, status] of Object.entries(job.perType)) {
        if (job.finishing && status === 'processing') job.perType[kind] = 'success';
        else if (status === 'pending' || status === 'processing') job.perType[kind] = 'error';
    }
}

type Standing = 'phase' | 'stoppedAt' | 'retryable' | 'scLines' | 'detached' | 'searchDelay' | 'rowNotes' | 'replacing' | 'shown';

/** What the window draws from a job beyond its kinds' states: what it is doing, where it stopped, what to read. */
export function whereItStands(job: Job): Pick<JobStatusSnapshot, Standing> {
    return {
        ...(job.shown ? { shown: job.shown } : {}),
        ...(job.rowNotes ? { rowNotes: job.rowNotes } : {}),
        ...(job.phase ? { phase: job.phase } : {}),
        ...(job.stoppedAt ? { stoppedAt: job.stoppedAt } : {}),
        ...(job.retryable ? { retryable: true } : {}),
        ...(job.scLines ? { scLines: job.scLines } : {}),
        ...(job.detached ? { detached: job.detached } : {}),
        ...(job.searchDelay ? { searchDelay: job.searchDelay } : {}),
        ...(job.replacing ? { replacing: job.replacing } : {}),
    };
}
