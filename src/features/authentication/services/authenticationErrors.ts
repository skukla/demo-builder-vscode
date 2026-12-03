/**
 * Authentication's own error taxonomy.
 *
 * One class today, and it earns its place: the org-mismatch failure is the one this
 * feature throws that CALLERS BRANCH ON rather than merely report. The UI routes it
 * through `ensureOrgContext` and a forced sign-in recovery; agents treat it as
 * non-retryable.
 *
 * It used to be a generic `AuthError` from the retired central hierarchy
 * (owner-decided 2026-09-11). That class filled its user-facing sentence from
 * `getErrorTitle(code)` — a generic title looked up from a code — so it could not
 * name which provider failed or what to do about it, which is exactly why a shared
 * base class is the wrong home for an error. Here, the message is written knowing
 * what happened.
 *
 * @module features/authentication/services/authenticationErrors
 */
import type { FailureShape } from '@/core/errors';
import { plain, PlainError, type PlainText } from '@/core/utils/plainText';
import { ErrorCode } from '@/types/errorCodes';

/** An operation that needs another Adobe organization than the one signed in. */
export const DIFFERENT_ORG = plain(
    'This operation needs a different Adobe organization. Select the correct organization to continue.',
);

/** Adobe turned a listing away because the sign-in has run out. */
export const SIGN_IN_EXPIRED = plain('Your Adobe sign-in has expired. Sign in again.');

/** Adobe turned a listing away while the sign-in is still good: the account, not the session. */
export const ORG_OUT_OF_REACH = plain(
    'Adobe refused this request, but you are still signed in. This account usually cannot use the selected organization. Check the organization rather than signing in again.',
);

/** The listing refusals that say what to do next, so a screen shows them instead of "try again". */
export const ACCESS_REFUSALS: readonly PlainText[] = [DIFFERENT_ORG, SIGN_IN_EXPIRED, ORG_OUT_OF_REACH];

/** A project's id, or its organization's, with characters Adobe never uses. */
export const INVALID_PROJECT_ID = plain('That Adobe project id is not valid.');

/** The Console SDK has not started: there is no Adobe session to make it with. */
export const SDK_NOT_READY = plain('Console SDK is not available — sign in to Adobe first.');

/** A Console write with no organization and project to write into. */
export const NO_ORG_OR_PROJECT = plain('No organization or project selected.');

/**
 * The handler context carries no auth service. Shared by the Console create gate and the rename and
 * delete handlers, which refuse the same way.
 */
export const AUTH_NOT_AVAILABLE = plain('Authentication not available');

/**
 * The Adobe CLI is pointed at a different organization than the operation needs.
 *
 * NO TERMINAL INSTRUCTION in the user-facing message, deliberately: this is
 * recoverable inside the app, and telling someone to go and run a CLI command sends
 * them somewhere the extension was about to take them anyway.
 */
export class AdobeOrgMismatchError extends PlainError implements FailureShape {
    public readonly code = ErrorCode.ORG_MISMATCH;

    /** The sentence a person reads: the same as {@link PlainError.plain}. */
    public readonly userMessage = DIFFERENT_ORG;

    /** Recoverable in the app, through the org-context guard rather than a retry. */
    public readonly recoverable = true;

    constructor(
        message = 'Adobe CLI is targeting a different organization than this operation needs.',
    ) {
        super(DIFFERENT_ORG, message);
        this.name = 'AdobeOrgMismatchError';

        if (Error.captureStackTrace) {
            Error.captureStackTrace(this, this.constructor);
        }
    }
}

/** Structural, not textual — the test is what it IS, never what its message says. */
export function isAdobeOrgMismatch(error: unknown): error is AdobeOrgMismatchError {
    return error instanceof AdobeOrgMismatchError;
}
