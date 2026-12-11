/**
 * What a progress window's failure offers (PL-106): the Debug Logs, then Retry while a retry can
 * help and Fix with AI once it cannot (`retryOrFix`). A run's own next step takes the main
 * button's place when it offered one: a Clear the store refused offers Clear Again, since running it
 * again unchanged would only be refused again (owner, 2026-11-29).
 *
 * Moved out of `OperationProgressModal` with the rule, which would have taken the window past its
 * size limit.
 *
 * @module core/ui/components/feedback/progressFailureButtons
 */

import { retryOrFix, type ShownFailure } from '@/core/ui/components/feedback/retryOrFix';
import type { ProgressAction } from '@/core/ui/components/ui/ProgressDialog';
import { webviewClient } from '@/core/ui/utils/WebviewClient';
import type { PlainText } from '@/core/utils/plainText';
import type { OperationProgressPayload } from '@/types/webviewPayloads';

/** A next step's button, built by the window: it closes, then the step starts. */
type NextStepButtons = () => ProgressAction[];

/**
 * The failure a window shows, for its buttons; none unless the run failed.
 *
 * @param progress - the run's latest progress
 * @param failureTitle - the window's failure title
 * @param retries - Retry presses on it so far
 */
export function shownFailure(
    progress: OperationProgressPayload | null | undefined,
    failureTitle: PlainText,
    retries: number,
): ShownFailure | undefined {
    if (progress?.state !== 'failed') return undefined;
    const retryable = progress.retryable === undefined ? {} : { retryable: progress.retryable };
    return { failureTitle, reason: progress.error, retries, ...retryable };
}

/** Retry, or Fix with AI once retrying cannot help. */
function mainButton(failure: ShownFailure, onRetry: () => void): ProgressAction {
    return { ...retryOrFix(failure, onRetry), variant: 'accent' };
}

/**
 * The failure's buttons: none unless it failed.
 *
 * @param failure - what failed, or undefined while nothing has
 * @param onRetry - runs the operation again
 * @param instead - the run's own next step's buttons, in place of the main button
 */
export function failureButtons(
    failure: ShownFailure | undefined,
    onRetry: () => void,
    instead: NextStepButtons | undefined,
): ProgressAction[] {
    if (!failure) return [];
    const logs: ProgressAction = {
        label: 'Open Debug Logs',
        variant: 'secondary',
        onPress: () => webviewClient.postMessage('openDebugLogs', {}),
    };
    return [logs, ...(instead ? instead() : [mainButton(failure, onRetry)])];
}
