/**
 * What a progress window's failure offers (PL-106): the Debug Logs, then Retry while a retry can
 * help and Fix with AI once it cannot (`failedButtonLabel`). A run's own next step takes the main
 * button's place when it offered one: a Clear the store refused offers Clear Again, since running it
 * again unchanged would only be refused again (owner, 2026-11-29).
 *
 * Moved out of `OperationProgressModal` with the rule, which would have taken the window past its
 * size limit.
 *
 * @module core/ui/components/feedback/progressFailureButtons
 */

import { useCallback, useEffect, useState } from 'react';
import type { ProgressAction } from '@/core/ui/components/ui/ProgressDialog';
import { webviewClient } from '@/core/ui/utils/WebviewClient';
import { FIX_WITH_AI, failedButtonLabel } from '@/core/utils/fixWithAi';
import type { PlainText } from '@/core/utils/plainText';
import type { OperationProgressPayload } from '@/types/webviewPayloads';
import type { FixOperationWithAiRequest } from '@/types/webviewRequests';

/** A next step's button, built by the window: it closes, then the step starts. */
type NextStepButtons = () => ProgressAction[];

/** The failure the window shows, and how many times Retry has been pressed on it. */
export interface ShownFailure {
    /** The window's failure title. */
    failureTitle: PlainText;
    /** The reason shown; absent when the run gave none (the prompt then says it could not tell). */
    reason?: PlainText;
    /** Whether a retry can help; absent when the run could not say. */
    retryable?: boolean;
    /** Retries pressed on this failure, all failed. */
    retries: number;
}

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

/**
 * Retries pressed on one operation's failure: after two, Fix with AI takes Retry's place. Counted
 * per operation, and from nothing again once its window closes or it succeeds.
 *
 * @param operationId - the operation the window shows
 * @param succeeded - whether its latest run succeeded
 * @param onRetry - runs it again
 * @returns the count, and Retry that counts itself
 */
export function useFailureRetries(
    operationId: string | undefined,
    succeeded: boolean,
    onRetry: () => void,
): { retries: number; retry: () => void } {
    const [retried, setRetried] = useState<{ id?: string; count: number }>({ count: 0 });
    // A Retry keeps the window open; a fresh start comes after it closed. So the count goes once the
    // window closes or a run succeeds, and the next failure starts from Retry again.
    useEffect(() => {
        if (!operationId || succeeded) setRetried({ count: 0 });
    }, [operationId, succeeded]);
    const retries = retried.id === operationId && !succeeded ? retried.count : 0;
    const retry = useCallback((): void => {
        setRetried({ id: operationId, count: retries + 1 });
        onRetry();
    }, [operationId, retries, onRetry]);
    return { retries, retry };
}

/** Retry, or Fix with AI once retrying cannot help. */
function mainButton(failure: ShownFailure, onRetry: () => void): ProgressAction {
    if (failedButtonLabel(failure.retries, failure.retryable) === 'Retry') {
        return { label: 'Retry', variant: 'accent', onPress: onRetry };
    }
    const request: FixOperationWithAiRequest = {
        failureTitle: failure.failureTitle,
        reason: failure.reason,
    };
    return {
        label: FIX_WITH_AI,
        variant: 'accent',
        onPress: () => webviewClient.postMessage('fixOperationWithAi', request),
    };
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
