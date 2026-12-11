/**
 * Authentication Handlers
 *
 * authenticate: a screen's Sign In (wizard, dashboard, integrations, Add Integration).
 * Checking whether the SC is signed in (check-auth) is `checkAuthHandler.ts`.
 */

import { signInThroughOrgChooser } from './orgSwitchHandler';
import { signInToAdobe } from './signInToAdobe';
import { plain, plainLine, plainName, type PlainText } from '@/core/utils/plainText';
import { formatDuration, formatMinutes } from '@/core/utils/timeFormatting';
import type { AdobeOrg } from '@/features/authentication/services/types';
import { ErrorCode } from '@/types/errorCodes';
import type { HandlerContext } from '@/types/handlers';
import { SimpleResult } from '@/types/results';
import type { AuthStatusPayload } from '@/types/webviewPayloads';
import type { AuthenticateRequest } from '@/types/webviewRequests';

/**
 * Generate user-friendly sub-message for authentication status
 */
function getAuthSubMessage(orgLacksAccess: boolean, currentOrg: AdobeOrg | undefined): PlainText {
    if (orgLacksAccess) {
        return plain('Organization no longer accessible or lacks App Builder access');
    }
    if (currentOrg) {
        return plainLine`Connected to ${plainName(currentOrg.name || 'your organization')}`;
    }
    return plain('Please complete authentication to continue');
}

/**
 * Check if current token is valid
 * Returns true if valid, false if expired/invalid
 * Logs errors and continues gracefully if check fails
 */
async function checkTokenExpiry(context: HandlerContext): Promise<boolean> {
    try {
        const tokenManager = context.authManager?.getTokenManager();
        const tokenInspection = await tokenManager?.inspectToken();

        if (tokenInspection && !tokenInspection.valid) {
            context.logger.warn('[Auth] Token expired or invalid, user must re-authenticate');
            return false;
        }

        context.logger.debug(
            `[Auth] Token valid, expires in ${formatMinutes(tokenInspection?.expiresIn || 0)}`,
        );
        return true;
    } catch (error) {
        // Token inspection failed - log warning but continue (graceful degradation)
        context.logger.warn('[Auth] Token inspection failed, assuming valid', error as Error);
        return true; // Graceful degradation
    }
}

/**
 * Post-login org resolution result
 */
interface PostLoginOrgResult {
    currentOrg?: AdobeOrg;
    requiresOrgSelection: boolean;
    orgLacksAccess: boolean;
}

/**
 * Resolve organization after successful login
 */
async function resolvePostLoginOrg(context: HandlerContext): Promise<PostLoginOrgResult | null> {
    // Check token expiry BEFORE fetching organizations
    const tokenValid = await checkTokenExpiry(context);
    if (!tokenValid) return null;

    context.logger.debug('[Auth] Fetching organizations after login');
    await context.authManager?.getSdkClient().ensureInitialized();
    await context.sendMessage('auth-status', {
        isChecking: true,
        message: 'Signing in',
        subMessage: plain('Loading organizations'),
        isAuthenticated: true,
    } satisfies AuthStatusPayload);

    const orgs = await context.authManager?.getOrganizations();
    context.logger.debug(`[Auth] Found ${orgs?.length ?? 0} organization(s) accessible to user`);

    if (orgs?.length === 1) {
        return autoSelectSingleOrg(context, orgs[0]);
    }

    if (orgs && orgs.length > 1) {
        context.logger.debug(`[Auth] ${orgs.length} organizations available, user must select`);
        return { requiresOrgSelection: true, orgLacksAccess: false };
    }

    context.logger.warn('[Auth] No organizations accessible for this user');
    return { requiresOrgSelection: true, orgLacksAccess: true };
}

/**
 * Auto-select a single available organization
 */
async function autoSelectSingleOrg(
    context: HandlerContext,
    org: AdobeOrg,
): Promise<PostLoginOrgResult> {
    context.logger.debug(`[Auth] Single organization available: ${org.name}, auto-selecting`);
    await context.sendMessage('auth-status', {
        isChecking: true,
        message: 'Signing in',
        subMessage: plain('Selecting organization'),
        isAuthenticated: true,
    } satisfies AuthStatusPayload);

    // Phase 4a: carry the auto-selected org in the returned state and cache it
    // (so per-op env targeting can resolve its code/name) WITHOUT mutating the
    // shared `aio` global via selectOrganization (which races concurrent
    // processes). Each `aio` operation targets the org via withOrgContext.
    context.authManager?.getCacheManager().setCachedOrganization(org);
    context.logger.debug(`[Auth] Auto-selected and cached organization: ${org.name}`);
    return { currentOrg: org, requiresOrgSelection: false, orgLacksAccess: false };
}

/**
 * Send post-login auth status message based on org resolution result
 */
async function sendPostLoginStatus(
    context: HandlerContext,
    result: PostLoginOrgResult,
): Promise<void> {
    if (result.orgLacksAccess) {
        await context.sendMessage('auth-status', {
            authenticated: true,
            isAuthenticated: true,
            isChecking: false,
            organization: undefined,
            message: 'No organizations found',
            subMessage: plain("Your Adobe account doesn't have access to any organizations with App Builder"),
            requiresOrgSelection: true,
            orgLacksAccess: true,
        } satisfies AuthStatusPayload);
    } else if (result.requiresOrgSelection) {
        await context.sendMessage('auth-status', {
            authenticated: true,
            isAuthenticated: true,
            isChecking: false,
            organization: undefined,
            message: 'Sign-in complete',
            subMessage: plain('Choose your organization to continue'),
            requiresOrgSelection: true,
            orgLacksAccess: false,
        } satisfies AuthStatusPayload);
    } else {
        await context.sendMessage('auth-status', {
            authenticated: true,
            isAuthenticated: true,
            isChecking: false,
            organization: result.currentOrg,
            message: 'All set!',
            subMessage: result.currentOrg
                ? plainLine`Connected to ${plainName(result.currentOrg.name)}`
                : plain('Authentication verified'),
            requiresOrgSelection: false,
            orgLacksAccess: false,
        } satisfies AuthStatusPayload);
    }
}

/**
 * authenticate - Perform Adobe authentication
 *
 * Initiates browser-based Adobe login flow. Uses constant message during loading
 * (only subMessage changes) to prevent LoadingDisplay flickering.
 */
const AUTH_LOADING_MESSAGE = 'Signing in';

/**
 * Handle successful login - resolve orgs and send status
 */
async function handleLoginSuccess(
    context: HandlerContext,
    loginDuration: number,
): Promise<SimpleResult> {
    context.logger.info(
        `[Auth] Authentication completed successfully after ${formatDuration(loginDuration)}`,
    );

    const setupStart = Date.now();
    let orgResult: PostLoginOrgResult = { requiresOrgSelection: true, orgLacksAccess: false };

    try {
        const resolved = await resolvePostLoginOrg(context);
        if (!resolved) {
            context.sharedState.isAuthenticating = false;
            await context.sendMessage('auth-status', {
                authenticated: false,
                isAuthenticated: false,
                isChecking: false,
                code: ErrorCode.AUTH_REQUIRED,
                message: 'Session expired',
                subMessage: plain('Please sign in again to continue'),
                requiresOrgSelection: true,
                orgLacksAccess: false,
            } satisfies AuthStatusPayload);
            return { success: false, code: ErrorCode.AUTH_REQUIRED };
        }
        orgResult = resolved;
    } catch (error) {
        context.logger.error('[Auth] Failed to fetch organizations:', error as Error);
    }

    const totalSetupTime = Date.now() - setupStart;
    context.logger.debug(`[Auth] Post-login setup completed in ${formatDuration(totalSetupTime)}`);

    await sendPostLoginStatus(context, orgResult);
    return { success: true };
}

/**
 * Handle case where user is already authenticated (skip login)
 */
async function handleAlreadyAuthenticated(context: HandlerContext): Promise<SimpleResult> {
    context.logger.debug('[Auth] Already authenticated, skipping login');

    await context.sendMessage('auth-status', {
        isChecking: true,
        message: 'Verifying authentication',
        subMessage: plain('Checking Adobe credentials'),
        isAuthenticated: true,
    } satisfies AuthStatusPayload);

    await context.authManager?.getSdkClient().ensureInitialized();

    const currentOrg = await context.authManager?.getEntityServices()
        .then((units) => units.resolver.getCurrentOrganization());
    context.sharedState.isAuthenticating = false;

    const orgLacksAccess = !currentOrg
        ? context.authManager?.getCacheManager().wasOrgClearedDueToValidation()
        : false;

    await context.sendMessage('auth-status', {
        authenticated: true,
        isAuthenticated: true,
        isChecking: false,
        organization: currentOrg,
        message: orgLacksAccess ? 'Organization selection required' : 'Already signed in',
        subMessage: getAuthSubMessage(!!orgLacksAccess, currentOrg),
        requiresOrgSelection: !currentOrg,
        orgLacksAccess,
    } satisfies AuthStatusPayload);
    return { success: true };
}

/**
 * Attempt to skip login if already authenticated
 * Returns SimpleResult if already auth'd, undefined if login is needed
 */
async function trySkipLogin(
    context: HandlerContext,
    request: Required<AuthenticateRequest>,
): Promise<SimpleResult | undefined> {
    if (request.force || request.fresh) return undefined;

    context.logger.debug('[Auth] Checking for existing valid authentication (token-only)');
    const isAlreadyAuth = await context.authManager?.isAuthenticated();
    if (!isAlreadyAuth) return undefined;

    return handleAlreadyAuthenticated(context);
}

/**
 * The sign-in itself, decided by no one here. `force` is the wizard's Switch IMS Org and
 * the same label on the no-App-Builder screen (the account chooser): the org switch's sign-in.
 * Anything else is the one Sign In, forced when `fresh` (Re-Authenticate Now renews the
 * same account). This handler adds only its own after-steps: the auth-status pushes and
 * the org it resolves.
 */
async function runSignIn(
    context: HandlerContext,
    request: Required<AuthenticateRequest>,
): Promise<boolean> {
    const { authManager } = context;
    if (request.force) return authManager ? signInThroughOrgChooser(authManager) : false;
    const outcome = await signInToAdobe(authManager, context.logger, 'person', {
        fresh: request.fresh,
    });
    return outcome.success;
}

/**
 * Execute the browser-based login flow
 */
async function executeBrowserLogin(
    context: HandlerContext,
    request: Required<AuthenticateRequest>,
    authStartTime: number,
): Promise<SimpleResult> {
    const force = request.force || request.fresh;
    context.logger.debug(
        `[Auth] Starting Adobe authentication process${force ? ' (forced)' : ''} - opening browser`,
    );
    context.logger.debug(`[Auth] Initiating browser-based login${force ? ' with force flag' : ''}`);

    await context.sendMessage('auth-status', {
        isChecking: true,
        message: AUTH_LOADING_MESSAGE,
        subMessage: force ? plain('Starting fresh login') : plain('Opening browser'),
        isAuthenticated: false,
    } satisfies AuthStatusPayload);

    const loginSuccess = await runSignIn(context, request);
    const loginDuration = Date.now() - authStartTime;
    context.sharedState.isAuthenticating = false;

    if (!loginSuccess) {
        context.logger.warn(
            `[Auth] Authentication timed out after ${formatDuration(loginDuration)}`,
        );
        await context.sendMessage('auth-status', {
            authenticated: false,
            isAuthenticated: false,
            isChecking: false,
            error: 'timeout',
            code: ErrorCode.TIMEOUT,
            message: 'Sign-in timed out',
            subMessage: plain('The browser window may have been closed. Please try again.'),
        } satisfies AuthStatusPayload);
        return { success: false, code: ErrorCode.TIMEOUT };
    }

    return handleLoginSuccess(context, loginDuration);
}

export async function handleAuthenticate(
    context: HandlerContext,
    payload?: AuthenticateRequest,
): Promise<SimpleResult> {
    const request = { force: payload?.force ?? false, fresh: payload?.fresh ?? false };

    if (context.sharedState.isAuthenticating) {
        context.logger.warn(
            '[Auth] Authentication already in progress, ignoring duplicate request',
        );
        return { success: false, code: ErrorCode.CANCELLED };
    }

    const authStartTime = Date.now();

    try {
        context.sharedState.isAuthenticating = true;

        const skipResult = await trySkipLogin(context, request);
        if (skipResult) return skipResult;

        return await executeBrowserLogin(context, request, authStartTime);
    } catch (error) {
        const failDuration = Date.now() - authStartTime;
        context.sharedState.isAuthenticating = false;

        context.logger.error(
            `[Auth] Failed to start authentication after ${formatDuration(failDuration)}:`,
            error as Error,
        );

        // The sign-in screen is told the wait is over, or it stays busy: the wizard's request does
        // not read the answer. SECURITY: the raw error goes to the log only.
        await context.sendMessage('auth-status', {
            authenticated: false,
            isAuthenticated: false,
            isChecking: false,
            error: 'failed',
            code: ErrorCode.UNKNOWN,
            subMessage: plain('Demo Builder could not start the sign-in. Please try again.'),
        } satisfies AuthStatusPayload);
        return { success: false, code: ErrorCode.UNKNOWN };
    }
}
