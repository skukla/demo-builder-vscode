/**
 * The wizard's state once another GitHub account has signed in (AI-87).
 *
 * A storefront's DA.live namespace is a GitHub login or organization, and starts as the account's
 * own. Left as it was, the work a switch goes on with would ask GitHub for a repository under the
 * old account's name. An organization the SC chose stays, and so does everything of a repository
 * that already exists.
 *
 * @module features/eds/ui/helpers/switchedGitHubAccount
 */

import { edsConfigStringDefaults, type WizardEdsConfig } from './edsConfigDefaults';
import type { WizardState } from '@/types/webview';
import type { GitHubUser } from '@/types/webviewPayloads';

/**
 * @param edsConfig - the wizard's storefront config now
 * @param previousLogin - the account before, if there was one
 * @param user - the account signed in now
 * @returns what to put in the wizard's state
 */
export function afterAccountSwitch(
    edsConfig: WizardEdsConfig,
    previousLogin: string | undefined,
    user: GitHubUser,
): Partial<WizardState> {
    const ownNamespace =
        Boolean(previousLogin) && edsConfig?.daLiveOrg === previousLogin && edsConfig?.repoMode !== 'existing';
    return {
        // Another account's repositories are not this one's to pick from.
        githubReposCache: undefined,
        edsConfig: {
            ...edsConfig,
            ...edsConfigStringDefaults(edsConfig),
            ...(ownNamespace ? { daLiveOrg: user.login } : {}),
            githubAuth: { isAuthenticated: true, isAuthenticating: false, user, error: undefined },
        },
    };
}
