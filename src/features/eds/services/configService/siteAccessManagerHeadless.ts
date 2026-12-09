/**
 * Manage who administers a storefront's Configuration Service entry — UI-free.
 *
 * The core behind the "Manage Site Access" command, kept free of `vscode` UI so
 * an MCP tool can call the same code (mirrors `refreshBlockLibraryHeadless`).
 *
 * ## Every mutation is confirmed by a re-read
 *
 * A 200 from the write is NOT proof the role landed. This whole feature exists
 * because a storefront reported success while its overlay was never registered,
 * so each mutation here re-reads the role list and reports `verified` separately
 * from `status`. A caller may report success only when both agree.
 *
 * ## Why `canManage` is probed rather than assumed
 *
 * The grant endpoint sits behind the same `[admin]` gate as the config read, so
 * an identity without the role cannot add anyone — including itself. Offering
 * an "Add user" affordance that is guaranteed to 403 is worse than saying up
 * front that this identity cannot manage access.
 *
 * @module features/eds/services/configService/siteAccessManagerHeadless
 */

import type * as vscode from 'vscode';
import { maskEmail } from '@/core/utils/maskEmail';
import { plain, type PlainText } from '@/core/utils/plainText';
import { getDaLiveAuthService, getGitHubServices } from '@/features/eds/handlers/edsHelpers';
import {
    describeAdminIdentityMismatch,
    findAdminIdentityMismatch,
    type AdminIdentityMismatch,
} from '@/features/eds/services/configService/adminIdentityMismatch';
import {
    ensureSiteAdmin,
    probeConfigWriteAccess,
    readOrgAdmins,
    readSiteAccess,
    revokeSiteAdmin,
} from '@/features/eds/services/configService/configServiceAccess';
import { createDaLiveServiceTokenProvider } from '@/features/eds/services/daLive/daLiveTokenProviders';
import type { Project } from '@/types/base';
import type { Logger } from '@/types/logger';
import { getEdsRepoParts } from '@/types/typeGuards';

/**
 * Outcomes a caller must be able to tell apart to say anything useful.
 *
 * `no_credential` is distinct from `not_authorized` on purpose: one is fixed by
 * signing in to DA.live, the other cannot be fixed by this user at all. Merging
 * them would send someone to re-authenticate against a permissions problem.
 */
export type SiteAccessStatus =
    | 'ok'
    | 'not_authorized'
    | 'no_credential'
    | 'no_site'
    | 'invalid'
    | 'failed';

export interface SiteAccessListing {
    status: SiteAccessStatus;
    /** `owner/repo`, for display. Absent when the project has no EDS storefront. */
    site?: string;
    /** Emails holding the SITE-level admin role. */
    siteAdmins?: string[];
    /** Emails holding the ORG-level role — they administer every site in the org. */
    orgAdmins?: string[];
    /** Whether THIS identity can actually change the list (probed, not assumed). */
    canManage: boolean;
    /**
     * On a refusal: the GitHub account's primary email is not the Adobe identity
     * Demo Builder signs in as. AEM Code Sync gives the admin role to that primary
     * email, so this most likely explains the refusal. `explanation` is the
     * sentence to show a person.
     */
    identityMismatch?: AdminIdentityMismatch & { explanation: PlainText };
    error?: string;
}

export interface SiteAccessMutation extends SiteAccessListing {
    /** True only when a re-read confirms the intended change actually landed. */
    verified: boolean;
}

/**
 * `canManage` on a MUTATION result is derived, never hand-set.
 *
 * Set per-branch it went incoherent: a revoke refusal returned
 * `status:'not_authorized'` alongside `canManage:true` — "you cannot manage
 * this" paired with "you can".
 *
 * An ALLOW-list, not `!== 'not_authorized'`. That first form said "yes you can
 * manage" for `no_credential` (not signed in) and `no_site`, reintroducing the
 * same contradiction one status over. `invalid` is the only non-ok status that
 * means the identity is genuinely able to manage: the call never left because
 * the INPUT was malformed, which says nothing about permissions.
 *
 * Both call sites guard on `result.status !== 'ok'` before calling, so an `ok`
 * clause here was unreachable and has been removed rather than left to read as
 * though it did something.
 */
const canManageFrom = (status: SiteAccessStatus): boolean => status === 'invalid';

/** Cheap sanity check — a typo'd address writes a role nobody can use. */
export function looksLikeEmail(value: string): boolean {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());
}

/**
 * The Code Sync identity mismatch for a refused site, or nothing. Best effort:
 * any failure to read either email answers nothing rather than a guess.
 */
async function explainRefusal(
    context: vscode.ExtensionContext,
    site: string,
    logger: Logger,
): Promise<SiteAccessListing['identityMismatch']> {
    try {
        const [adobeEmail, githubEmails] = await Promise.all([
            getDaLiveAuthService(context).getUserEmail(),
            getGitHubServices(context.secrets).tokenService.getUserEmails(),
        ]);
        const mismatch = findAdminIdentityMismatch(adobeEmail, githubEmails);
        if (!mismatch) return undefined;
        logger.info(
            `[SiteAccess] ${site}: GitHub primary email ${maskEmail(mismatch.githubPrimaryEmail)} is not ` +
                `the Adobe identity ${maskEmail(mismatch.adobeEmail)}; reinstalling Code Sync as it ` +
                'stands would grant the role to the former',
        );
        return { ...mismatch, explanation: describeAdminIdentityMismatch(mismatch) };
    } catch (error) {
        logger.debug(`[SiteAccess] Could not compare GitHub and Adobe emails: ${(error as Error).message}`);
        return undefined;
    }
}

/** A project with no storefront repository has no site to ask about. */
const NO_SITE: SiteAccessListing = {
    status: 'no_site',
    canManage: false,
    error: plain('no EDS storefront repo on project'),
};

/** Resolve the storefront's `owner/repo` plus a DA.live token provider. */
function resolveSite(
    project: Project,
    context: vscode.ExtensionContext,
):
    | {
          owner: string;
          repo: string;
          tokenProvider: ReturnType<typeof createDaLiveServiceTokenProvider>;
      }
    | undefined {
    const parts = getEdsRepoParts(project);
    if (!parts) return undefined;
    return {
        owner: parts.owner,
        repo: parts.repo,
        tokenProvider: createDaLiveServiceTokenProvider(getDaLiveAuthService(context)),
    };
}

/**
 * Who administers this project's storefront configuration.
 *
 * @returns the site and org admin lists plus whether this identity can manage them
 */
export async function listSiteAccess(
    project: Project,
    context: vscode.ExtensionContext,
    logger: Logger,
): Promise<SiteAccessListing> {
    const resolved = resolveSite(project, context);
    if (!resolved) {
        return NO_SITE;
    }
    const { owner, repo, tokenProvider } = resolved;
    const site = `${owner}/${repo}`;

    // Distinguish "not signed in" from "refused" BEFORE probing. The probe
    // reports only granted/refused/unknown, so a missing credential arrived as
    // 'failed' and the command told the user to check the Debug Logs instead of
    // to sign in — the exact merge the SiteAccessStatus docstring forbids.
    if (!(await tokenProvider.getAccessToken())) {
        return {
            status: 'no_credential',
            site,
            canManage: false,
            error: plain('no DA.live credential stored'),
        };
    }

    const access = await probeConfigWriteAccess(tokenProvider, owner, repo, logger);
    if (access !== 'granted') {
        // Do not offer affordances that are guaranteed to be refused.
        const orgRoster = await readOrgAdmins(tokenProvider, owner, logger);
        const identityMismatch = access === 'refused' ? await explainRefusal(context, site, logger) : undefined;
        return {
            // `not_authorized` is a verdict about the ROLE. A 401 is a verdict
            // about the SESSION, and reporting it as not_authorized would send an
            // agent to fix permissions that were never checked.
            status: access === 'refused' ? 'not_authorized' : 'failed',
            ...(access === 'unauthenticated'
                ? { error: plain('DA.live session refused (401) — sign in again') }
                : {}),
            site,
            canManage: false,
            orgAdmins: orgRoster.status === 'ok' ? orgRoster.admins : undefined,
            ...(identityMismatch ? { identityMismatch } : {}),
        };
    }

    const [siteAccess, orgRoster] = await Promise.all([
        readSiteAccess(tokenProvider, owner, repo, logger),
        readOrgAdmins(tokenProvider, owner, logger),
    ]);

    // A failed site-role read must NOT report ok. `siteAdmins: undefined` renders
    // as an empty list downstream, which a user reads as "this site has no
    // admins" — success claimed over a partial failure, the shape this module
    // exists to prevent.
    if (siteAccess.status !== 'ok') {
        return {
            status: siteAccess.status === 'not_authorized' ? 'not_authorized' : 'failed',
            site,
            orgAdmins: orgRoster.status === 'ok' ? orgRoster.admins : undefined,
            canManage: false,
            error: siteAccess.error ?? plain('could not read the site role list'),
        };
    }

    return {
        status: 'ok',
        site,
        siteAdmins: siteAccess.roles?.admin ?? [],
        orgAdmins: orgRoster.status === 'ok' ? orgRoster.admins : undefined,
        canManage: true,
    };
}

/** Re-read the role list so a mutation can be confirmed rather than trusted. */
async function confirm(
    tokenProvider: ReturnType<typeof createDaLiveServiceTokenProvider>,
    owner: string,
    repo: string,
    logger: Logger,
    expect: (admins: string[]) => boolean,
): Promise<{ admins?: string[]; verified: boolean }> {
    const after = await readSiteAccess(tokenProvider, owner, repo, logger);
    if (after.status !== 'ok') return { verified: false };
    const admins = after.roles?.admin ?? [];
    return { admins, verified: expect(admins) };
}

const sameEmail = (a: string, b: string): boolean => a.toLowerCase() === b.toLowerCase();

/** One role change: the call that makes it, and what the re-read must show after. */
interface RoleChange {
    apply: typeof ensureSiteAdmin;
    landed: (admins: string[]) => boolean;
    /** Called when the change reported ok but the re-read does not show it. */
    onUnverified?: (site: string) => void;
}

/**
 * Resolve the site, run one role change, and confirm it by a re-read. A refused
 * or failed change is reported as it came back, unverified. Shared by grant and
 * revoke, which differ only in the call and the check.
 */
async function changeSiteAdmin(
    project: Project,
    email: string,
    deps: { context: vscode.ExtensionContext; logger: Logger },
    change: RoleChange,
): Promise<SiteAccessMutation> {
    const { context, logger } = deps;
    const resolved = resolveSite(project, context);
    if (!resolved) return { ...NO_SITE, verified: false };

    const { owner, repo, tokenProvider } = resolved;
    const site = `${owner}/${repo}`;
    const result = await change.apply(tokenProvider, owner, repo, email.trim(), logger);
    if (result.status !== 'ok') {
        return {
            status: result.status,
            site,
            canManage: canManageFrom(result.status),
            verified: false,
            error: result.error,
        };
    }

    const { admins, verified } = await confirm(tokenProvider, owner, repo, logger, change.landed);
    if (!verified) {
        change.onUnverified?.(site);
    }
    return { status: 'ok', site, siteAdmins: admins, canManage: true, verified };
}

/**
 * Add an admin to this project's storefront configuration, then verify it stuck.
 */
export async function addSiteAdmin(
    project: Project,
    email: string,
    context: vscode.ExtensionContext,
    logger: Logger,
): Promise<SiteAccessMutation> {
    if (!looksLikeEmail(email)) {
        return {
            status: 'invalid',
            // Always true: an 'invalid' status means the INPUT was rejected, which says
            // nothing about whether this identity may manage access.
            canManage: true,
            verified: false,
            error: plain('not an email address'),
        };
    }
    return changeSiteAdmin(project, email, { context, logger }, {
        apply: ensureSiteAdmin,
        landed: (list) => list.some((entry) => sameEmail(entry, email.trim())),
        onUnverified: (site) =>
            logger.warn(`[SiteAccess] ${site}: grant for ${maskEmail(email)} did not verify on re-read`),
    });
}

/**
 * Remove an admin from this project's storefront configuration, then verify it.
 *
 * The last-admin refusal comes from `revokeSiteAdmin` and is passed through: a
 * site with no admin cannot be granted one back from inside the app.
 */
export function removeSiteAdmin(
    project: Project,
    email: string,
    context: vscode.ExtensionContext,
    logger: Logger,
): Promise<SiteAccessMutation> {
    return changeSiteAdmin(project, email, { context, logger }, {
        apply: revokeSiteAdmin,
        landed: (list) => list.every((entry) => !sameEmail(entry, email.trim())),
    });
}
