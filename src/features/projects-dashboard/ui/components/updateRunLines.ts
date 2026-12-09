/**
 * What the Updates run says on its running row: the bar's place among the project's steps, the
 * part of the step in flight, and how long the step usually takes with the run's time so far.
 * Split from `UpdatesRunView` on 2026-11-29, when the bar learned to move inside a long step and
 * the row gained its wait line (owner: an integration update "sits on this step forever with no
 * feedback").
 *
 * @module features/projects-dashboard/ui/components/updateRunLines
 */

import { expectationLine, stageLine } from '@/core/utils/stageLine';
import type { UnifiedProgress } from '@/types/webview';
import type { OperationPosition, OperationProgressPayload } from '@/types/webviewPayloads';

/** How far into its step the run is: the share of the step's parts started before this one. */
function shareDone(within: OperationPosition | undefined): number {
    return within && within.total > 1 ? (within.index - 1) / within.total : 0;
}

/**
 * Where a running step is among its project's steps, as Prerequisites says it ("Step 2/3:
 * Updating your local copy"), for a project with more than one step (owner, 2026-11-19). A step
 * that works through parts (an integration update deploys each app in turn, a minute or more
 * each) moves the bar as each part starts, so a long step does not hold one value (owner,
 * 2026-11-29).
 */
export function stepProgressOf(
    index: number,
    total: number,
    stepName: string,
    part?: string,
    within?: OperationPosition,
): UnifiedProgress | undefined {
    if (total < 2 || index < 0) return undefined;
    const percent = Math.round(((index + shareDone(within)) / total) * 100);
    const overall = { percent, currentStep: index + 1, totalSteps: total, stepName };
    return part ? { overall, command: { type: 'indeterminate', detail: part, confidence: 'synthetic' } } : { overall };
}

/**
 * Which part of the step is in flight, in the house words for it (`stageLine`): only when the run
 * says which part, as an integration's redeploy does for each system it deploys. By name only: a
 * pair's place is never written as "(3 of 4)" (progress vocabulary); the bar moving says it.
 */
export function partOf(progress: OperationProgressPayload | null): string | undefined {
    return progress?.position && progress.step ? stageLine(progress.step, progress.position) : undefined;
}

/**
 * The running row's wait, as every progress window says it (`OperationProgressBody`): the step's
 * expectation from the stage table ("Usually 1–2 minutes each" for the integrations), with the
 * run's one clock. Undefined when neither is known.
 */
export function waitOf(progress: OperationProgressPayload | null, clock: string | undefined): string | undefined {
    const expectation = progress?.expectation;
    return expectation || clock ? expectationLine(expectation, clock) : undefined;
}
