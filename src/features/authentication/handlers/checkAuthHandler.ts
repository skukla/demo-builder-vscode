/**
 * check-auth: is the SC signed in to Adobe, and to which organization.
 *
 * A quick, token-only check for the wizard's sign-in step. Signing in itself is
 * `authenticationHandlers.ts` (`handleAuthenticate`).
 */

import { rawWords } from '@/core/utils/failureSentence';
import { retryOf } from '@/core/utils/fixWithAi';
import { plain, plainLine, plainName, type PlainText } from '@/core/utils/plainText';
import { formatDuration, formatMinutes } from '@/core/utils/timeFormatting';
import type { AdobeOrg } from '@/features/authentication/services/types';
import { ErrorCode } from '@/types/errorCodes';
import type { HandlerContext } from '@/types/handlers';
import type { SimpleResult } from '@/types/results';
import type { AuthStatusPayload } from '@/types/webviewPayloads';

/**
 * Get token expiry information for the current session
 */
async function getTokenExpiryInfo(
    context: HandlerContext,
): Promise<{ tokenExpiresIn: number | undefined; tokenExpiringSoon: boolean }> {
    try {
        const tokenManager = context.authManager?.getTokenManager();
        const tokenInspection = await tokenManager?.inspectToken();
        if (!tokenInspection) {
            return { tokenExpiresIn: undefined, tokenExpiringSoon: false };
        }

        const tokenExpiresIn = tokenInspection.expiresIn;
        const tokenExpiringSoon = tokenExpiresIn < 5;

        if (tokenExpiringSoon) {
            context.logger.warn(
                `[Auth] Token expires in ${formatMinutes(tokenExpiresIn)} - user should re-authenticate`,
            );
        }

        return { tokenExpiresIn, tokenExpiringSoon };
    } catch {
        return { tokenExpiresIn: undefined, tokenExpiringSoon: false };
    }
}

/**
 * Check if cached org is invalidated by validation cache
 */
function isCachedOrgInvalid(context: HandlerContext, org: AdobeOrg): boolean {
    const validation = context.authManager?.getCacheManager().getValidationCache();
    if (!validation) return false;
    const orgIdentifier = org.code || org.name;
    return validation.org === orgIdentifier && !validation.isValid;
}

/**
 * Get the current organization from cache or the token.
 *
 * ORG ONLY. `auth-status` used to carry a `project` alongside it, but nothing ever
 * read it: `useAuthStatus` writes `adobeAuth` and `adobeOrg` and its own
 * `AuthStatusData` type never declared the field. The project the user is working
 * with lives in webview state and is threaded per-op.
 */
async function getAuthContext(context: HandlerContext): Promise<{ currentOrg?: AdobeOrg }> {
    // Check cache first (fast - no API calls)
    const cachedOrg = context.authManager?.getCacheManager().getCachedOrganization();

    // Cache miss: resolve the org from the TOKEN — `getOrganizations()[0]`, the org
    // the current IMS token actually reaches (the same source autoSelectSingleOrg and
    // detectProjectOrgMismatch use). We deliberately do NOT use getCurrentOrganization()
    // here: that reads the Adobe CLI's persisted console selection, which is
    // token-independent and goes stale after an org switch. Cache the token org so this
    // stays a one-time (cache-first) resolve and the quick-auth check remains fast.
    if (!cachedOrg) {
        const orgs = await context.authManager?.getOrganizations();
        const currentOrg = orgs?.[0];
        if (currentOrg) {
            context.authManager?.getCacheManager().setCachedOrganization(currentOrg);
        }
        return { currentOrg };
    }

    // Don't show cached org if validation failed
    if (isCachedOrgInvalid(context, cachedOrg)) {
        return { currentOrg: undefined };
    }

    context.logger.debug(`[Auth] Using cached organization: ${cachedOrg.name}`);
    return { currentOrg: cachedOrg };
}

/**
 * check-auth - Check Adobe authentication status
 *
 * Performs a quick check of authentication status and retrieves
 * current organization/project context.
 */
export async function handleCheckAuth(context: HandlerContext): Promise<SimpleResult> {
    const checkStartTime = Date.now();
    context.logger.debug('[Auth] Starting authentication check (quick mode for wizard)');
    context.logger.debug('[Auth] User initiated authentication check');

    // Step 1: Initial check with user-friendly message
    await context.sendMessage('auth-status', {
        isChecking: true,
        message: 'Checking authentication status',
        subMessage: plain('Validating authorization token'),
        // Don't set isAuthenticated here - leave it undefined while checking
    } satisfies AuthStatusPayload);

    try {
        // Use token-only auth check for faster wizard experience (2-3s vs 9+ seconds for full validation)
        const isAuthenticated = await context.authManager?.isAuthenticated();
        const checkDuration = Date.now() - checkStartTime;

        // Check token expiry to warn user if token is about to expire
        const { tokenExpiresIn, tokenExpiringSoon } = isAuthenticated
            ? await getTokenExpiryInfo(context)
            : { tokenExpiresIn: undefined, tokenExpiringSoon: false };

        context.logger.debug(
            `[Auth] Check complete in ${formatDuration(checkDuration)}: authenticated=${isAuthenticated}${tokenExpiresIn ? `, expires in ${formatMinutes(tokenExpiresIn)}` : ''}`,
        );

        // Get org context (check cache first, then the token if cache miss)
        const { currentOrg } = isAuthenticated
            ? await getAuthContext(context)
            : { currentOrg: undefined };

        // Determine final status with user-friendly messaging
        let message: string;
        let subMessage: PlainText | undefined;
        const requiresOrgSelection = false;
        const orgLacksAccess = false;

        if (isAuthenticated) {
            // Show cached org if available (good UX), otherwise generic message
            if (currentOrg) {
                message = 'Authentication verified';
                subMessage = plainLine`Signed in as ${plainName(currentOrg.name)}`;
            } else {
                message = 'Authentication verified';
                subMessage = plain('Organization selection required');
            }
        } else {
            message = 'Not signed in';
            subMessage = plain('Sign in with your Adobe account to continue');
        }

        // Log the final status message
        context.logger.debug(`[Auth] ${message}${subMessage ? ' - ' + subMessage : ''}`);

        await context.sendMessage('auth-status', {
            authenticated: isAuthenticated,
            isAuthenticated: isAuthenticated,
            isChecking: false,
            organization: currentOrg,
            message,
            subMessage,
            requiresOrgSelection,
            orgLacksAccess,
            tokenExpiresIn, // Minutes until token expires
            tokenExpiringSoon, // True if < 5 minutes remaining
        } satisfies AuthStatusPayload);

        return { success: true };
    } catch (error) {
        const checkDuration = Date.now() - checkStartTime;
        context.logger.error(
            `[Auth] Failed to check auth after ${formatDuration(checkDuration)}:`,
            error as Error,
        );

        const retry = retryOf(rawWords(error)); // can checking again help? (PL-106)
        await context.sendMessage('auth-status', {
            authenticated: false,
            isAuthenticated: false,
            isChecking: false,
            error: 'network',
            code: ErrorCode.NETWORK,
            message: 'Connection problem',
            subMessage:
                retry.retryable === false
                    ? plain("Couldn't check your Adobe sign-in.")
                    : plain(
                          "Can't reach Adobe services. Check your internet connection and try again.",
                      ),
            ...retry,
        } satisfies AuthStatusPayload);

        return { success: false, code: ErrorCode.NETWORK };
    }
}
