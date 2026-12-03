/**
 * EDS Error Formatters
 *
 * Turns a failed GitHub or Helix call into the words the SC sees: a code, a
 * user-facing message and a recovery hint, looked up in one table per service.
 * Classification is the same for every table (see `formatByTable`); only the
 * table differs.
 *
 * What GitHub says when it REFUSES a write (rulesets, push protection) is a
 * different job and lives in `github/githubWriteRejection.ts`.
 */

import { COMPANY_MANAGED_REFUSAL } from './github/companyManagedAccount';
import type { EdsError, GitHubErrorCode, HelixErrorCode } from './types';
import { inBrackets } from '@/core/utils/failureSentence';
import { knownPlain, plainOf, translated, type PlainText } from '@/core/utils/plainText';

/** One row of a service's table: the messages it matches and what the SC is told. */
interface ErrorTableEntry {
    patterns: RegExp[];
    userMessage: string;
    recoveryHint?: string;
}

/**
 * Classify an error against one service's table.
 *
 * An explicit `code` the table holds wins; otherwise the first row (in table
 * order, UNKNOWN skipped) with a pattern matching the message; otherwise UNKNOWN.
 * UNKNOWN's `technicalDetails` carry no status on purpose.
 *
 * @param error - The original error, possibly carrying `code` and `status`
 * @param table - The service's table, keyed by its error codes plus UNKNOWN
 * @returns Formatted EdsError with user-friendly message
 */
function formatByTable<C extends string>(
    error: Error,
    table: Record<C | 'UNKNOWN', ErrorTableEntry>,
): EdsError {
    const errorWithCode = error as Error & { code?: string; status?: number };
    const errorMessage = error.message || '';

    // First, check if error has explicit code
    if (errorWithCode.code && errorWithCode.code in table) {
        const pattern = table[errorWithCode.code as C];
        return {
            code: errorWithCode.code,
            message: errorMessage,
            userMessage: pattern.userMessage,
            recoveryHint: pattern.recoveryHint,
            technicalDetails: `Status: ${errorWithCode.status || 'N/A'}, Message: ${errorMessage}`,
        };
    }

    // Otherwise, match by pattern
    for (const [code, config] of Object.entries<ErrorTableEntry>(table)) {
        if (code === 'UNKNOWN') continue;

        for (const pattern of config.patterns) {
            if (pattern.test(errorMessage)) {
                return {
                    code,
                    message: errorMessage,
                    userMessage: config.userMessage,
                    recoveryHint: config.recoveryHint,
                    technicalDetails: `Status: ${errorWithCode.status || 'N/A'}, Message: ${errorMessage}`,
                };
            }
        }
    }

    // Fall back to unknown
    const unknownPattern = table.UNKNOWN;
    return {
        code: 'UNKNOWN',
        message: errorMessage,
        userMessage: unknownPattern.userMessage,
        recoveryHint: unknownPattern.recoveryHint,
        technicalDetails: `Message: ${errorMessage}`,
    };
}

// ==========================================================
// GitHub Error Formatting
// ==========================================================

/**
 * GitHub error patterns and their user-friendly messages
 */
const GITHUB_ERROR_PATTERNS: Record<GitHubErrorCode, ErrorTableEntry> = {
    OAUTH_CANCELLED: {
        patterns: [/oauth.*cancel/i, /cancelled/i, /user cancelled/i],
        userMessage: 'GitHub sign-in was cancelled. Please try again to authenticate.',
        recoveryHint: 'Click the Sign In button to start the authentication process again.',
    },
    // Before AUTH_EXPIRED: GitHub's words start "Unauthorized", and signing in again changes nothing (AI-87).
    ACCOUNT_MANAGED: {
        patterns: [COMPANY_MANAGED_REFUSAL],
        userMessage:
            "You're signed in to GitHub with an account your company manages, and GitHub doesn't let it do this. Switch to your personal GitHub account.",
        recoveryHint: 'On the GitHub card, click Change.',
    },
    REPO_EXISTS: {
        patterns: [/already exists/i, /name.*exists/i, /repository.*exists/i],
        userMessage:
            'A repository with this name already exists. Please choose a different name for your project.',
        recoveryHint:
            'Go back and enter a different project name, or delete the existing repository first.',
    },
    AUTH_EXPIRED: {
        patterns: [/bad credentials/i, /401/i, /unauthorized/i, /token.*expired/i],
        userMessage: 'Your GitHub session has expired. Please sign in again to continue.',
        recoveryHint: 'Click Sign In to authenticate with GitHub again.',
    },
    RATE_LIMITED: {
        patterns: [/rate limit/i, /too many requests/i, /403.*rate/i],
        userMessage: 'Too many requests to GitHub. Please try again in a few minutes.',
        recoveryHint: 'Wait 5-10 minutes before trying again. GitHub limits API requests.',
    },
    NETWORK_ERROR: {
        patterns: [/network/i, /timeout/i, /econnrefused/i, /fetch failed/i],
        userMessage: 'Could not connect to GitHub. Please check your internet connection.',
        recoveryHint: 'Verify your internet connection and try again.',
    },
    UNKNOWN: {
        patterns: [],
        userMessage: 'An unexpected error occurred with GitHub. Please try again.',
        recoveryHint: 'If the problem persists, check GitHub status at status.github.com.',
    },
};

/**
 * Format GitHub errors into user-friendly messages
 *
 * @param error - The original error from GitHub operations
 * @returns Formatted EdsError with user-friendly message
 */
export function formatGitHubError(error: Error): EdsError {
    return formatByTable(error, GITHUB_ERROR_PATTERNS);
}

/**
 * The GitHub translator (PL-124 slice 2b, owner decision 4): Demo Builder's own sentence when the
 * failure carries one, else the table's plain words when the table knows the failure, else what any
 * connection's raw words mean (`knownPlain`). Undefined when none does: the door says its own
 * sentence for what failed (`failureSentence`).
 *
 * @param error - whatever a GitHub call threw
 * @returns the plain sentence, or undefined when nothing here knows what it means
 */
export function knownGitHubPlain(error: unknown): PlainText | undefined {
    const ours = plainOf(error);
    if (ours) return ours;
    if (!(error instanceof Error)) return undefined;
    const formatted = formatGitHubError(error);
    return formatted.code === 'UNKNOWN' ? knownPlain(error) : translated(formatted.userMessage);
}

// ==========================================================
// Helix Error Formatting
// ==========================================================

/**
 * Helix error patterns and their user-friendly messages
 */
const HELIX_ERROR_PATTERNS: Record<HelixErrorCode, ErrorTableEntry> = {
    SERVICE_UNAVAILABLE: {
        patterns: [/503/i, /service unavailable/i, /temporarily unavailable/i],
        userMessage:
            'The Helix service is temporarily unavailable. Please try again in a few minutes.',
        recoveryHint: 'This is usually a temporary issue. Try again in a few minutes.',
    },
    SYNC_TIMEOUT: {
        patterns: [/sync.*timeout/i, /timeout.*sync/i, /code.*sync/i],
        userMessage:
            'Code synchronization is taking longer than expected. The repository may still be processing.',
        recoveryHint:
            'You can retry the setup or check back in a few minutes. The synchronization may complete in the background.',
    },
    CONFIG_FAILED: {
        patterns: [/config.*failed/i, /configuration.*error/i, /500/i],
        userMessage: 'Failed to configure the Helix site. The server encountered an error.',
        recoveryHint: 'Try again. If the problem persists, verify your project settings.',
    },
    NETWORK_ERROR: {
        patterns: [/network/i, /timeout/i, /abort/i, /econnrefused/i],
        userMessage:
            'Could not connect to the Helix service. Please check your internet connection.',
        recoveryHint: 'Verify your internet connection and try again.',
    },
    UNKNOWN: {
        patterns: [],
        userMessage: 'An unexpected error occurred with Helix configuration. Please try again.',
        recoveryHint: 'If the problem persists, contact support.',
    },
};

/**
 * Format Helix errors into user-friendly messages
 *
 * @param error - The original error from Helix operations
 * @returns Formatted EdsError with user-friendly message
 */
export function formatHelixError(error: Error): EdsError {
    return formatByTable(error, HELIX_ERROR_PATTERNS);
}

/** The table's entries that fit any Helix call; the others are about site configuration. */
const TRANSPORT_FAILURES = new Set(['NETWORK_ERROR', 'SERVICE_UNAVAILABLE']);

/**
 * The Helix translator: Demo Builder's own sentence when the failure carries one, else the table's
 * plain words for a connection that failed, else what any connection's raw words mean
 * (`knownPlain`: "fetch failed", a reset connection). Undefined for anything else.
 *
 * @param error - whatever a Helix call threw
 */
export function knownHelixPlain(error: unknown): PlainText | undefined {
    const ours = plainOf(error);
    if (ours) return ours;
    if (!(error instanceof Error)) return undefined;
    const formatted = formatHelixError(error);
    return TRANSPORT_FAILURES.has(formatted.code) ? translated(formatted.userMessage) : knownPlain(error);
}

/**
 * What a Helix call that answered with an error status says: a 503 means wait, then try again;
 * any other status says what the call itself says.
 *
 * @param status - the HTTP status Helix answered
 * @param otherwise - the call's own sentence
 */
export function helixStatusSaid(status: number, otherwise: PlainText): PlainText {
    return status === 503 ? translated(HELIX_ERROR_PATTERNS.SERVICE_UNAVAILABLE.userMessage) : otherwise;
}

/**
 * Why a Helix call failed, in brackets, for the middle of a sentence of ours; nothing when the cause
 * is not known. The caller logs the raw words.
 *
 * @param error - whatever the call threw
 */
export function helixCauseInBrackets(error: unknown): PlainText {
    return inBrackets(knownHelixPlain(error));
}
