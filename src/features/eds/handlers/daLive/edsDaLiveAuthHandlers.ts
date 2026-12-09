/**
 * EDS DA.live Authentication Handlers
 *
 * Message handlers for DA.live authentication operations.
 *
 * Handlers:
 * - `handleCheckDaLiveAuth`: Check DA.live authentication status
 * - `handleOpenDaLiveLogin`: Open DA.live for login with bookmarklet info
 * - `handleStoreDaLiveTokenWithOrg`: Store token and verify org in one operation
 * - `handleClearDaLiveAuth`: Clear stored DA.live authentication
 *
 * @module features/eds/handlers/daLive/edsDaLiveAuthHandlers
 */

import * as vscode from 'vscode';
import { getDaLiveAuthService, validateDaLiveTokenStrict } from '../edsHelpers';
import { DA_LIVE_NOT_SAVED, daLiveSignedInMessage } from './daLiveAuthPrompt';
import { agentDetailOf, failureSentence } from '@/core/utils/failureSentence';
import { plain } from '@/core/utils/plainText';
import { showSuccessInStatusBar } from '@/core/vscode/statusBarSuccess';
import { getBookmarkletUrl } from '@/features/eds/utils/daLiveTokenBookmarklet';
import type { HandlerContext, HandlerResponse } from '@/types/handlers';
import type { DaLiveAuthStatusPayload, DaLiveLoginOpenedPayload, DaLiveTokenWithOrgResultPayload } from '@/types/webviewPayloads';

/** Bookmarklet URL is static — compute once */
const bookmarkletUrl = getBookmarkletUrl();

// ==========================================================
// Payload Types
// ==========================================================

/**
 * Payload for handleStoreDaLiveTokenWithOrg
 */
interface StoreDaLiveTokenWithOrgPayload {
    token: string;
    orgName: string;
}

// ==========================================================
// Handlers
// ==========================================================

/**
 * Check DA.live authentication status
 *
 * @param context - Handler context with logging and messaging
 * @returns Success with auth status
 */
export async function handleCheckDaLiveAuth(
    context: HandlerContext,
): Promise<HandlerResponse> {
    try {
        context.logger.debug('[EDS] Checking DA.live auth status');
        const authService = getDaLiveAuthService(context.context);

        // Check if user has completed bookmarklet setup before
        const setupComplete = authService.isSetupComplete();
        // Get cached org name (from previous successful verification)
        // Get cached org name (from a previous successful auth). The
        // demoBuilder.daLive.defaultOrg fallback was removed alongside the
        // setting — the demo's namespace now comes from the wizard's picker.
        const cachedOrgName = authService.getOrgName();

        // The one sign-in reader, so this agrees with get_auth_status and the session
        // guard. IMS not answering (`unknown`) shows as signed in: the stored token's own
        // expiry is fine, and a refusal still stops the first DA.live call that meets it.
        const signIn = await authService.checkSignIn();

        if (signIn.state === 'valid' || signIn.state === 'unknown') {
            context.logger.debug('[EDS] DA.live auth valid for:', signIn.token.email);
            await context.sendMessage('dalive-auth-status', {
                isAuthenticated: true,
                email: signIn.token.email,
                setupComplete,
                orgName: cachedOrgName,
                bookmarkletUrl,
            } satisfies DaLiveAuthStatusPayload);
        } else {
            context.logger.debug('[EDS] No valid DA.live auth');
            await context.sendMessage('dalive-auth-status', {
                isAuthenticated: false,
                setupComplete,
                orgName: cachedOrgName || undefined,
                bookmarkletUrl,
            } satisfies DaLiveAuthStatusPayload);
        }

        return { success: true };
    } catch (error) {
        context.logger.error('[EDS] Error checking DA.live auth:', error as Error);
        const said = failureSentence(plain("Couldn't check the DA.live sign-in"), error);
        await context.sendMessage('dalive-auth-status', {
            isAuthenticated: false,
            error: said,
        } satisfies DaLiveAuthStatusPayload);
        return { success: false, error: said, ...agentDetailOf(error) };
    }
}

/**
 * Open DA.live for login and return bookmarklet info
 *
 * Opens da.live in browser so user can log in, then provides
 * the bookmarklet URL they can use to extract their token.
 *
 * @param context - Handler context with logging and messaging
 * @returns Success with bookmarklet info
 */
export async function handleOpenDaLiveLogin(
    context: HandlerContext,
): Promise<HandlerResponse> {
    try {
        context.logger.debug('[EDS] Opening DA.live for login');

        // Open DA.live in browser
        await vscode.env.openExternal(vscode.Uri.parse('https://da.live'));

        // Return the bookmarklet URL for the UI to display
        const bookmarkletUrl = getBookmarkletUrl();

        // Just the bookmarklet URL — the setup instructions the push used to
        // carry were never read (the wizard renders its own copy).
        await context.sendMessage('dalive-login-opened', {
            bookmarkletUrl,
        } satisfies DaLiveLoginOpenedPayload);

        return { success: true };
    } catch (error) {
        context.logger.error('[EDS] Error opening DA.live:', error as Error);
        return {
            success: false,
            error: failureSentence(plain("Couldn't open DA.live in the browser"), error),
            ...agentDetailOf(error),
        };
    }
}

/**
 * Store DA.live token and verify org access in one operation
 *
 * This combined handler eliminates the need for a separate org verification step.
 * Validates the token format, stores it, then verifies access to the specified org.
 *
 * @param context - Handler context with logging and messaging
 * @param payload - Contains the token and org name
 * @returns Success with token stored and org verified status
 */
export async function handleStoreDaLiveTokenWithOrg(
    context: HandlerContext,
    payload?: StoreDaLiveTokenWithOrgPayload,
): Promise<HandlerResponse> {
    const { token, orgName } = payload || {};

    if (!token) {
        context.logger.error('[EDS] handleStoreDaLiveTokenWithOrg missing token');
        await context.sendMessage('dalive-token-with-org-result', {
            success: false,
            error: plain('Token is required'),
        } satisfies DaLiveTokenWithOrgResultPayload);
        return { success: false, error: plain('Token is required') };
    }

    if (!orgName) {
        context.logger.error('[EDS] handleStoreDaLiveTokenWithOrg missing orgName');
        await context.sendMessage('dalive-token-with-org-result', {
            success: false,
            error: plain('Organization name is required'),
        } satisfies DaLiveTokenWithOrgResultPayload);
        return { success: false, error: plain('Organization name is required') };
    }

    try {
        context.logger.debug('[EDS] Validating DA.live token and org:', orgName);

        // Validate token using helper
        const validation = validateDaLiveTokenStrict(token);
        if (!validation.valid) {
            if (validation.error?.includes('expired')) {
                context.logger.warn('[EDS] DA.live token has expired');
            } else if (validation.error?.includes('not from DA.live')) {
                context.logger.warn('[EDS] Token is not from DA.live (wrong client_id)');
            }
            await context.sendMessage('dalive-token-with-org-result', {
                success: false,
                error: validation.error,
            } satisfies DaLiveTokenWithOrgResultPayload);
            return { success: false, error: validation.error };
        }

        // Pre-auth verification gate removed (namespace-picker plan). The
        // picker now provides only namespaces the user is verifiably a GitHub
        // member of, so the "does DA.live's admin already know this org" check
        // is no longer load-bearing — it just blocked first-time DA.live users
        // whose AEM Code Sync app hadn't been installed yet. First-time setup
        // is handled by Phase 3 of the create pipeline, which detects missing
        // Code Sync and prompts install. Any genuine write failure now surfaces
        // at the actual write site with contextual error messaging, not as a
        // generic "organization not found".
        // No expiry fallback: `validateDaLiveTokenStrict` refuses a token that states no
        // expiry, so an accepted one always carries a real one. This fallback was already
        // unreachable; the narrowed result type now makes that a compile-time fact.
        const authService = getDaLiveAuthService(context.context);
        await authService.storeToken(token, {
            expiresAt: validation.expiresAt,
            email: validation.email,
            orgName,
        });

        context.logger.info('[EDS] DA.live token stored, namespace pinned to:', orgName);
        showSuccessInStatusBar(daLiveSignedInMessage(orgName, validation.email));

        // Send success with the picked namespace
        await context.sendMessage('dalive-token-with-org-result', {
            success: true,
            email: validation.email,
            orgName,
        } satisfies DaLiveTokenWithOrgResultPayload);

        // Also send auth status update
        await context.sendMessage('dalive-auth-status', {
            isAuthenticated: true,
            email: validation.email,
            setupComplete: true,
        } satisfies DaLiveAuthStatusPayload);

        return { success: true };
    } catch (error) {
        context.logger.error('[EDS] Error storing DA.live token with org:', error as Error);
        const said = failureSentence(DA_LIVE_NOT_SAVED, error);
        await context.sendMessage('dalive-token-with-org-result', {
            success: false,
            error: said,
        } satisfies DaLiveTokenWithOrgResultPayload);
        return { success: false, error: said, ...agentDetailOf(error) };
    }
}

/**
 * Clear DA.live authentication
 *
 * Removes stored DA.live token and related data.
 *
 * @param context - Handler context with logging and messaging
 * @returns Success status
 */
export async function handleClearDaLiveAuth(
    context: HandlerContext,
): Promise<HandlerResponse> {
    try {
        context.logger.debug('[EDS] Clearing DA.live auth');

        // Clear stored token and related data via service
        // Note: logout() preserves setupComplete so user doesn't re-learn the bookmarklet flow
        const authService = getDaLiveAuthService(context.context);
        await authService.logout();

        context.logger.info('[EDS] DA.live auth cleared');

        // Send confirmation
        await context.sendMessage('dalive-auth-status', {
            isAuthenticated: false,
            setupComplete: authService.isSetupComplete(),
        } satisfies DaLiveAuthStatusPayload);

        return { success: true };
    } catch (error) {
        context.logger.error('[EDS] Error clearing DA.live auth:', error as Error);
        return {
            success: false,
            error: failureSentence(plain("Couldn't sign out of DA.live"), error),
            ...agentDetailOf(error),
        };
    }
}
