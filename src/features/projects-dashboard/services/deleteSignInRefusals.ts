/**
 * A project delete with nobody to ask (`CleanupOptions.nobodyToAsk`, PL-104 fix 6): what it
 * does where the button's delete would ask the SC to sign in.
 *
 * The agent's `delete_project` runs the button's own delete, and an agent cannot answer a
 * sign-in dialog. So each sign-in the delete would ask for is refused instead, with the
 * sentence saying which and what to do, and the step that needed it does not run. The
 * DA.live check is the guard's own, so the refusal falls exactly where the button asks.
 * The Adobe one is the exception: it refuses the whole delete, because the project's files are the
 * only record of what is deployed in Adobe (`adobeRefusalBeforeDelete` says why, AB-87).
 * Beside them, the two words a skipped step carries when the delete did ask and the sign-in
 * was declined or did not work.
 *
 * @module features/projects-dashboard/services/deleteSignInRefusals
 */

import { plain, type PlainText } from '@/core/utils/plainText';
import type { DaLiveSignIn } from '@/features/eds/services/daLive/daLiveAuthService';
import type { CleanupResultItem } from '@/features/eds/services/resourceCleanupHelpers';

/** A delete's cleanup step skipped because the SC did not sign in when asked. */
export const AUTH_REQUIRED = plain('Authentication required');

/** A delete's cleanup step skipped because the sign-in it asked for did not work. */
export const AUTH_FAILED = plain('Authentication failed');

/** Why a delete with nobody to ask skipped the DA.live site. */
export const DA_LIVE_NOT_SIGNED_IN = plain(
    'Not signed in to DA.live, so the storefront was not taken down. Sign in to DA.live, then delete again.',
);

/** Why a delete with nobody to ask skipped the repository. */
export const GITHUB_NOT_SIGNED_IN = plain(
    'Not signed in to GitHub, so the repository was not deleted. Sign in to GitHub, then delete again.',
);

/** Why a delete with nobody to ask and no Adobe sign-in did not run at all (AB-87): nothing was deleted. */
export const ADOBE_NOT_SIGNED_IN = plain(
    'Not signed in to Adobe, so the API Mesh and integrations could not be removed and nothing was deleted. Sign in to Adobe, then delete again.',
);

/**
 * The guard's own check (`ensureDaLiveAuth`: the one sign-in reader, which asks IMS), with a
 * refusal where the guard would ask. `unknown` (IMS did not answer) carries on, as the guard's does.
 *
 * @param session - the DA.live session (`DaLiveAuthService`)
 * @returns signed in, or the refusal's sentence
 */
export async function checkDaLiveWithoutAsking(session: {
    checkSignIn(): Promise<DaLiveSignIn>;
}): Promise<{ authenticated: boolean; error?: PlainText }> {
    const signIn = await session.checkSignIn();
    const usable = signIn.state === 'valid' || signIn.state === 'unknown';
    return usable
        ? { authenticated: true }
        : { authenticated: false, error: DA_LIVE_NOT_SIGNED_IN };
}

/**
 * A delete with nobody to ask and no GitHub token: the repository is skipped, saying why.
 *
 * @returns false, the sign-in's answer
 */
export function refuseGitHubSignIn(githubRepo: string, results: CleanupResultItem[]): false {
    results.push({
        type: 'github',
        name: githubRepo,
        success: false,
        skipped: true,
        error: GITHUB_NOT_SIGNED_IN,
    });
    return false;
}
