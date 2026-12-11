/**
 * Fix with AI, the one set of words and the one rule for when it is offered: a failed job offers
 * Retry, and once retrying has not helped, Fix with AI, which opens the SC's AI on the problem
 * (J6-3). Moved to core on 2026-11-19 from the Data Installer, when the Updates window became the
 * rule's second user; the update questions' own "Fix with AI" answer is the same words.
 *
 * vscode-free: the extension's questions and the webviews both read it.
 *
 * @module core/utils/fixWithAi
 */

import { classifyTransience } from '@/core/errors';

/** The button that opens the SC's AI on a problem. */
export const FIX_WITH_AI = 'Fix with AI';

/** Fix with AI's hover text, the same wherever the button is. */
export const FIX_WITH_AI_HINT = 'Opens your AI assistant on this problem';

/**
 * How many times Retry may be pressed on one failure before Fix with AI is offered instead: a stop
 * that comes back twice is not one a retry gets past.
 */
export const RETRIES_BEFORE_FIX = 2;

/**
 * The main button on a failure: Retry, then Fix with AI once retries have not helped. A failure a
 * retry cannot help offers Fix with AI at once.
 *
 * @param retries - tries since, all failed
 * @param retryable - whether a retry can help this failure (`classifyTransience` in `@/core/errors`,
 *   the one answer to "is trying again worth it?"); true when unknown
 */
export function failedButtonLabel(retries: number, retryable = true): string {
    return retryable && retries < RETRIES_BEFORE_FIX ? 'Retry' : FIX_WITH_AI;
}

/**
 * Whether a retry can help a failure, read off its raw words (an outcome's `agentDetail`, or what
 * was thrown). Undefined when there are none to read, so the caller's default stands.
 *
 * @param raw - the failure's own words, never the plain ones shown
 * @returns whether a retry can help, or undefined when unknown
 */
export function retryableFrom(raw: unknown): boolean | undefined {
    if (raw === undefined || raw === null || raw === '') return undefined;
    return classifyTransience(raw).retryable;
}

/**
 * A failure's `retryable`, to spread beside its plain words, when its raw words say (PL-106);
 * nothing when they do not. Moved here from `operationProgress` when the wizard's pickers, the API
 * lists and the data installer became its next users.
 *
 * @param raw - the run's own words or what it threw
 */
export function retryOf(raw: unknown): { retryable?: boolean } {
    const retryable = retryableFrom(raw);
    return retryable === undefined ? {} : { retryable };
}

/**
 * The prompt a progress window's Fix with AI opens the SC's AI with (PL-106): what failed, why,
 * and where the detail is. The run's own words are in the Debug Logs, which the agent reads.
 *
 * @param failureTitle - the window's failure title: "Couldn't Redeploy ERP Integration"
 * @param reason - the window's reason, or that Demo Builder could not tell
 * @returns the prompt
 */
export function operationFixPrompt(failureTitle: string, reason: string): string {
    return [
        `In Demo Builder: ${failureTitle}.`,
        `Reason: ${reason}`,
        '',
        "Read Demo Builder's logs with read_debug_logs for the full detail. Find the cause and " +
            'fix it where it lives, using the Demo Builder tools. Tell me what you found and what you ' +
            'changed, so I can run it again.',
    ].join('\n');
}
