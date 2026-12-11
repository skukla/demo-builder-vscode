/**
 * A failure's way on, for any screen that shows one (PL-106): Retry while a retry can help, and Fix
 * with AI once it cannot or after two retries that did not help (`failedButtonLabel`). Fix with AI
 * opens the SC's AI on the failure's title and reason (`fixOperationWithAi`; the screen's handler map
 * registers it).
 *
 * Split from `progressFailureButtons`, the progress window's buttons, so a screen that offers Retry
 * does not also import the window's Open Debug Logs, which its panel may not answer.
 *
 * @module core/ui/components/feedback/retryOrFix
 */

import { useCallback, useEffect, useState } from 'react';
import { webviewClient } from '@/core/ui/utils/WebviewClient';
import { FIX_WITH_AI, failedButtonLabel } from '@/core/utils/fixWithAi';
import type { PlainText } from '@/core/utils/plainText';
import type { FixOperationWithAiRequest } from '@/types/webviewRequests';

/** The failure a screen shows, and how many times Retry has been pressed on it. */
export interface ShownFailure {
    /** The screen's failure title. */
    failureTitle: PlainText;
    /** The reason shown; absent when the run gave none (the prompt then says it could not tell). */
    reason?: PlainText;
    /** Whether a retry can help; absent when the run could not say. */
    retryable?: boolean;
    /** Retries pressed on this failure, all failed. */
    retries: number;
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

/**
 * The one place a failure's Retry is built: `tests/sop/retry-only-when-it-can-help.test.ts` fails on
 * a Retry label written anywhere else.
 *
 * @param failure - what failed, and the Retry presses on it so far
 * @param onRetry - runs it again; the caller counts the press (`useFailureRetries`)
 * @returns the button's label and what it does
 */
export function retryOrFix(
    failure: ShownFailure,
    onRetry: () => void,
): { label: string; onPress: () => void } {
    const label = failedButtonLabel(failure.retries, failure.retryable);
    if (label !== FIX_WITH_AI) return { label, onPress: onRetry };
    const request: FixOperationWithAiRequest = {
        failureTitle: failure.failureTitle,
        reason: failure.reason,
    };
    return { label, onPress: () => webviewClient.postMessage('fixOperationWithAi', request) };
}
