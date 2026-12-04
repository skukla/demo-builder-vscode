/**
 * useGitHubAuth Hook
 *
 * Manages GitHub OAuth authentication state for EDS wizard steps.
 * Handles auth status checking, OAuth flow initiation, and state updates.
 */

import { useEffect, useCallback, useRef, useState } from 'react';
import { edsConfigStringDefaults } from '../helpers/edsConfigDefaults';
import { afterAccountSwitch } from '../helpers/switchedGitHubAccount';
import { webviewClient } from '@/core/ui/utils/WebviewClient';
import { webviewLogger } from '@/core/ui/utils/webviewLogger';
import type { PlainText } from '@/core/utils/plainText';
import type { WizardState, EDSConfig } from '@/types/webview';
import type { GitHubAuthStatusPayload, GitHubOAuthErrorPayload, GitHubUser } from '@/types/webviewPayloads';

const log = webviewLogger('useGitHubAuth');

/** Stable empty-array reference for the orgs default (re-render-loop guard). */
const EMPTY_ORGS: string[] = [];

// The wire shapes live in @/types/webviewPayloads — ONE declaration shared
// with edsGitHubHandlers. This file used to carry its own copies, and the
// user twin had drifted: it typed email/avatarUrl as optional strings when
// the sender's GitHubUser declares them nullable, and omitted `name`.

/**
 * Props for useGitHubAuth hook
 */
interface UseGitHubAuthProps {
    state: WizardState;
    updateState: (updates: Partial<WizardState>) => void;
}

/**
 * Return type for useGitHubAuth hook
 */
interface UseGitHubAuthReturn {
    /** Whether user is authenticated with GitHub */
    isAuthenticated: boolean;
    /** Whether OAuth flow is in progress */
    isAuthenticating: boolean;
    /** Whether initial auth check is in progress */
    isChecking: boolean;
    /** Authenticated user info */
    user?: GitHubUser;
    /** GitHub orgs the user is a member of */
    orgs: string[];
    /** Error message if auth failed */
    error?: PlainText;
    /** Start OAuth flow */
    startOAuth: () => void;
    /** Check current auth status */
    checkAuthStatus: () => void;
    /** Change GitHub account (clear and re-auth) */
    changeAccount: () => void;
}

/**
 * Hook for managing GitHub OAuth authentication state
 */
export function useGitHubAuth({
    state,
    updateState,
}: UseGitHubAuthProps): UseGitHubAuthReturn {
    // Track whether initial auth check is in progress
    const [isChecking, setIsChecking] = useState(true);
    // Orgs are session-scoped — never persisted to wizard state because
    // they're freshly fetched at every OAuth completion.
    const [orgs, setOrgs] = useState<string[]>(EMPTY_ORGS);

    const edsConfig = state.edsConfig;
    const githubAuth = edsConfig?.githubAuth;

    /**
     * Update EDS config with new GitHub auth state
     */
    const updateGitHubAuth = useCallback((updates: Partial<NonNullable<EDSConfig['githubAuth']>>) => {
        updateState({
            edsConfig: {
                ...edsConfig,
                ...edsConfigStringDefaults(edsConfig),
                githubAuth: {
                    ...githubAuth,
                    isAuthenticated: githubAuth?.isAuthenticated || false,
                    ...updates,
                },
            },
        });
    }, [edsConfig, githubAuth, updateState]);

    // Use ref to access latest updateGitHubAuth without triggering effect re-runs
    const updateGitHubAuthRef = useRef(updateGitHubAuth);
    updateGitHubAuthRef.current = updateGitHubAuth;
    // The last account shown: signing in clears the state's own while it runs.
    const loginRef = useRef(githubAuth?.user?.login);
    if (githubAuth?.user) loginRef.current = githubAuth.user.login;
    const switchedToRef = useRef<(user: GitHubUser) => void>(() => undefined);
    switchedToRef.current = (user) => updateState(afterAccountSwitch(edsConfig, loginRef.current, user));

    /**
     * Check current GitHub auth status
     */
    const checkAuthStatus = useCallback(() => {
        log.debug('Checking GitHub auth status');
        webviewClient.postMessage('check-github-auth');
    }, []);

    /**
     * Start GitHub OAuth flow
     */
    const startOAuth = useCallback(() => {
        log.debug('Starting GitHub OAuth flow');
        updateGitHubAuthRef.current({ isAuthenticating: true, error: undefined });
        webviewClient.postMessage('github-oauth');
    }, []);

    /**
     * Change GitHub account - clears stored token and triggers new OAuth
     */
    const changeAccount = useCallback(() => {
        log.debug('Changing GitHub account');
        updateGitHubAuthRef.current({
            isAuthenticated: false,
            isAuthenticating: true,
            user: undefined,
            error: undefined,
        });
        webviewClient.postMessage('github-change-account');
    }, []);

    // Check auth status on mount and subscribe to messages (runs once)
    useEffect(() => {
        // Check status once on mount
        webviewClient.postMessage('check-github-auth');

        // Listen for auth status updates
        const unsubscribeStatus = webviewClient.onMessage('github-auth-status', (data) => {
            const authData = data as GitHubAuthStatusPayload;
            log.debug('Received GitHub auth status:', authData);

            // Initial check complete
            setIsChecking(false);
            setOrgs(authData.orgs ?? EMPTY_ORGS);

            updateGitHubAuthRef.current({
                isAuthenticated: authData.isAuthenticated,
                isAuthenticating: false,
                user: authData.user,
                error: authData.error,
            });
        });

        // Listen for OAuth completion
        const unsubscribeComplete = webviewClient.onMessage('github-auth-complete', (data) => {
            const authData = data as GitHubAuthStatusPayload;
            log.debug('GitHub OAuth complete:', authData);

            // Auth complete
            setIsChecking(false);
            setOrgs(authData.orgs ?? EMPTY_ORGS);

            if (authData.user && authData.user.login !== loginRef.current) {
                switchedToRef.current(authData.user);
                return;
            }

            updateGitHubAuthRef.current({
                isAuthenticated: authData.isAuthenticated,
                isAuthenticating: false,
                user: authData.user,
                error: undefined,
            });
        });

        // Listen for OAuth errors
        const unsubscribeError = webviewClient.onMessage('github-oauth-error', (data) => {
            const errorData = data as GitHubOAuthErrorPayload;
            log.error('GitHub OAuth error:', errorData.error);

            // Auth check complete (with error)
            setIsChecking(false);

            updateGitHubAuthRef.current({
                isAuthenticated: false,
                isAuthenticating: false,
                error: errorData.error,
            });
        });

        return () => {
            unsubscribeStatus();
            unsubscribeComplete();
            unsubscribeError();
        };
    }, []); // Empty deps - runs once on mount

    return {
        isAuthenticated: githubAuth?.isAuthenticated || false,
        isAuthenticating: githubAuth?.isAuthenticating || false,
        isChecking,
        user: githubAuth?.user,
        orgs,
        error: githubAuth?.error,
        startOAuth,
        checkAuthStatus,
        changeAccount,
    };
}
