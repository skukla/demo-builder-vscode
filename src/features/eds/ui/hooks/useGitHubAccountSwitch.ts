/**
 * useGitHubAccountSwitch — switch the GitHub account from where a company-managed one stopped the
 * work, then go on with it (AI-87).
 *
 * The switch is the GitHub card's own Change (`github-change-account`), with its own pushes back.
 * What this adds is the going on: once the new account is in the wizard's state, so nothing that
 * resumes writes the old one back over it.
 *
 * @module features/eds/ui/hooks/useGitHubAccountSwitch
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { vscode } from '@/core/ui/utils/vscode-api';
import { plain, type PlainText } from '@/core/utils/plainText';
import type {
    GitHubAuthStatusPayload,
    GitHubOAuthErrorPayload,
    GitHubUser,
} from '@/types/webviewPayloads';

export interface GitHubAccountSwitchOptions {
    /** The account in the wizard's state now. */
    login: string | undefined;
    /** Told who is signed in now; a screen without the GitHub card puts it in the state here. */
    onSwitched?: (user: GitHubUser) => void;
    /** Go on: the new account is in the state. */
    onResume: () => void;
    /** Cancelled, or refused: why. */
    onFailed: (failure: { error: PlainText }) => void;
}

/**
 * @param options - the account now, and what to do at each end of the switch
 * @returns what the Switch GitHub Account button calls
 */
export function useGitHubAccountSwitch(options: GitHubAccountSwitchOptions): () => void {
    const latest = useRef(options);
    latest.current = options;
    const [asking, setAsking] = useState(false);
    const [resumeAs, setResumeAs] = useState<string>();

    // Only while one is asked for: the same pushes answer the card and the wizard's first check.
    useEffect(() => {
        if (!asking) return;
        const failed = (failure: { error: PlainText }): void => {
            setAsking(false);
            latest.current.onFailed(failure);
        };
        const unsubscribes = [
            vscode.onMessage('github-auth-complete', (data) => {
                const { user } = data as GitHubAuthStatusPayload;
                if (!user) return;
                setAsking(false);
                latest.current.onSwitched?.(user);
                setResumeAs(user.login);
            }),
            vscode.onMessage('github-auth-status', (data) => {
                if (!(data as GitHubAuthStatusPayload).isAuthenticated) {
                    failed({ error: plain('The GitHub sign-in was cancelled.') });
                }
            }),
            vscode.onMessage('github-oauth-error', (data) =>
                failed(data as GitHubOAuthErrorPayload),
            ),
        ];
        return () => unsubscribes.forEach((unsubscribe) => unsubscribe());
    }, [asking]);

    const { login } = options;
    useEffect(() => {
        if (resumeAs === undefined || login !== resumeAs) return;
        setResumeAs(undefined);
        latest.current.onResume();
    }, [resumeAs, login]);

    return useCallback(() => {
        setAsking(true);
        vscode.postMessage('github-change-account');
    }, []);
}
