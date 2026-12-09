/**
 * A GitHub account a company manages (an Enterprise Managed User), and what it can't do (AI-87).
 *
 * GitHub keeps these accounts inside their company: they can't write to, or generate from, a
 * public repository (docs.github.com/en/enterprise-cloud@latest/admin/managing-iam/
 * understanding-iam-for-enterprises/abilities-and-restrictions-of-managed-user-accounts), and the
 * storefront templates are public. GitHub's refusal starts "Unauthorized", which read as an
 * expired sign-in, so an SC signed in again as the same account and met it again.
 *
 * Told two ways: before anything is created, by the name (`isCompanyManagedLogin`), and by
 * GitHub's own refusal, for an account the name does not show.
 *
 * @module features/eds/services/github/companyManagedAccount
 */

import { plain, plainLine, plainName, type PlainText } from '@/core/utils/plainText';
import type { NeedsUser } from '@/features/ai/server/handoff';
import { ErrorCode } from '@/types/errorCodes';

/** What GitHub calls the account in its refusal: "As an Enterprise Managed User, you cannot access this content". */
export const COMPANY_MANAGED_REFUSAL = /enterprise managed user/i;

/**
 * Whether a login is a company-managed account's. GitHub names them `<name>_<company>`, and no
 * other login can hold an underscore: a name an SC picks takes letters, digits and hyphens only.
 */
export function isCompanyManagedLogin(login: string | undefined): boolean {
    return login?.includes('_') ?? false;
}

/** An account as a log line names it, inside the line: the logger puts a second argument on a line of its own. */
export function accountForLog(login: string): string {
    return isCompanyManagedLogin(login) ? `${login}, company-managed` : login;
}

/** Why a company-managed account can't create a repository of ours, from a template or empty, and what to do. */
export function companyManagedSentence(login: string | undefined): PlainText {
    const who = login
        ? plainLine`You're signed in to GitHub as ${plainName(login)}, an account your company manages.`
        : plain("You're signed in to GitHub with an account your company manages.");
    return plainLine`${who} GitHub keeps it inside your company, so it can't create this repository. Switch to your personal GitHub account.`;
}

/** The code of a failure a company-managed account caused, to spread into an answer; nothing for any other. */
export function companyManagedCode(error: unknown): { code?: ErrorCode } {
    const refused = error instanceof Error && COMPANY_MANAGED_REFUSAL.test(error.message);
    return refused ? { code: ErrorCode.GITHUB_ACCOUNT_MANAGED } : {};
}

/**
 * What an agent's creation answers instead of creating: a GitHub sign-in is needed, but another
 * account's. Shared by the check before anything is made and by GitHub's own refusal.
 */
export function companyManagedHandoff(login: string | undefined): Record<string, unknown> {
    return {
        needsAuth: 'github',
        enterpriseManaged: true,
        ...(login ? { login } : {}),
        // The window says `what`: without it, needsAuth reads "Sign in to GitHub" to an SC who is.
        // No `reason`: `enterpriseManaged` is it.
        needsUser: {
            what: plain('Switch to your personal GitHub account'),
            where: { command: 'demoBuilder.signInGitHub' },
            tellUser: `${companyManagedSentence(login)} Sign in to github.com with it in your browser first.`,
            resumeWith: 'sign_in',
        } satisfies Omit<NeedsUser, 'reason'>,
        next:
            'Once the user has signed in to github.com with the other account, call sign_in(provider:"github", switchAccount:true, confirm:true) and run this again. ' +
            'Signing in without switchAccount brings the same account back. Where the call names the old account ' +
            '(githubOwner, daLiveOrg, targetOwner), name the new one.',
    };
}
