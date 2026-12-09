/**
 * Auth tools (Phase 3a) — status + interactive sign-in handoff.
 *
 * `get_auth_status` reports Adobe/GitHub/DA.live auth WITHOUT side effects, so an
 * agent can pre-flight before a long operation. `sign_in` performs the
 * interactive login (which opens a browser / VS Code auth UI) and is gated on
 * `confirm:true` — the agent asks the user before a browser opens.
 *
 * These are curated adapters (not thin proxies): the existing check/authenticate
 * HANDLERS communicate via `sendMessage` to the webview, so we call the SERVICES
 * directly and return structured results instead.
 */

import * as vscode from 'vscode';
import { z } from 'zod';
import { clearAdobeTarget } from './adobeTargetStore';
import { agentNotice } from './agentNotice';
import { asRawText, asText } from './mcpToolResult';
import type { McpToolServer } from './mcpToolServer';
import { dispatchHandler } from '@/core/handlers/dispatchHandler';
import { plain, type PlainText } from '@/core/utils/plainText';
import { TIMEOUTS } from '@/core/utils/timeoutConfig';
import { signInToAdobe } from '@/features/authentication/handlers/signInToAdobe';
import type { GitHubSignedIn } from '@/features/eds/handlers/edsGitHubHandlers';
import { edsHandlers } from '@/features/eds/handlers/edsHandlers';
import {
    getDaLiveAuthService,
    getGitHubServices,
    showDaLiveAuthQuickPick,
} from '@/features/eds/handlers/edsHelpers';
import { isCompanyManagedLogin } from '@/features/eds/services/github/companyManagedAccount';
import { GITHUB_SCOPES } from '@/features/eds/services/types';
import type { HandlerContext } from '@/types/handlers';

interface ProviderStatus {
    /**
     * Whether the sign-in works now. `'unknown'` only for DA.live, when IMS could not be
     * reached to check the stored token: neither signed in nor signed out (`note` says so).
     */
    authenticated: boolean | 'unknown';
    /** Minutes until the token expires (negative if expired). Adobe and DA.live. */
    expiresInMinutes?: number;
    /** GitHub only: the authenticated username. */
    login?: string;
    /** GitHub only: whether a company manages the account, which then can't create a storefront repository. */
    enterpriseManaged?: boolean;
    /** GitHub only: orgs this user belongs to — the namespaces a repo can be created in. */
    orgs?: string[];
    /** GitHub only: where the credential lives — 'stored-token' (extension storage) or
     * 'vscode-session' (VS Code's account system; adopted by GitHub operations on use). */
    via?: 'stored-token' | 'vscode-session';
    /** GitHub when unauthenticated: why `false` may not mean "signed out". DA.live when `'unknown'`. */
    note?: string;
    /** DA.live only: the pinned namespace every DA.live write targets. */
    orgName?: string;
    /** Set when the status could not be determined (e.g. EDS services unavailable). */
    error?: string;
}

/**
 * GitHub identity, WITHOUT adopting a VS Code session.
 *
 * Deliberately not `handleCheckGitHubAuth`, the wizard's equivalent: on finding a
 * VS Code GitHub session that handler calls `tokenService.storeToken(...)`
 * (`edsGitHubHandlers.ts:79-83`), persisting a credential. Correct mid-setup,
 * wrong under a `get_*` name — an agent pre-flighting auth would silently adopt a
 * session into extension storage. Reading here reports the stored token, and
 * falls back to a SILENT VS Code session read (no prompt, no adoption) —
 * writes nothing either way.
 *
 * `orgs` earns its place beyond diagnostics: a repo can only be created in a
 * namespace the user belongs to, and nothing else on the agent surface exposes
 * that list.
 */
async function githubStatus(ctx: HandlerContext): Promise<ProviderStatus> {
    const { tokenService } = getGitHubServices(ctx.context.secrets);
    // Reading must not change anything: the default validate DELETES a rejected
    // token, so asking this tool for status used to sign the window out.
    const validation = await tokenService.validateToken({ clearInvalid: false });
    if (!validation.valid) return githubVsCodeSessionStatus(validation.reason === 'rejected');

    // Orgs are ENRICHMENT, so their failure must not unseat the answer. Folding
    // this call into the outer `safeStatus` would report `authenticated: false`
    // for a perfectly valid token whose org lookup happened to fail — turning a
    // missing nice-to-have into a wrong verdict on the question actually asked.
    let orgs: string[] | undefined;
    try {
        orgs = await tokenService.getUserOrgs();
    } catch {
        orgs = undefined;
    }

    return {
        authenticated: true,
        via: 'stored-token',
        login: validation.user?.login,
        enterpriseManaged: isCompanyManagedLogin(validation.user?.login),
        ...(orgs ? { orgs } : {}),
    };
}

/**
 * No stored token — ask VS Code's account system, SILENTLY (no prompt, no
 * adoption, no storage; the wizard's `handleCheckGitHubAuth` is the path that
 * adopts). Twice an agent read a bare `authenticated: false` here as "signed
 * out" and recommended a needless sign-in; VS Code holding the session is the
 * common case, so the answer must say where the credential actually lives.
 */
async function githubVsCodeSessionStatus(storedTokenRejected: boolean): Promise<ProviderStatus> {
    let session: vscode.AuthenticationSession | undefined;
    try {
        session = await vscode.authentication.getSession('github', [...GITHUB_SCOPES], {
            createIfNone: false,
            silent: true,
        });
    } catch {
        session = undefined;
    }
    if (session) {
        return {
            authenticated: true,
            via: 'vscode-session',
            login: session.account.label,
            enterpriseManaged: isCompanyManagedLogin(session.account.label),
        };
    }
    if (storedTokenRejected) {
        return {
            authenticated: false,
            note:
                'The stored GitHub token is no longer accepted by GitHub, and VS Code holds no ' +
                'session to adopt. The user needs to sign in to GitHub again. The token was left ' +
                'in place: reading status changes nothing.',
        };
    }
    return {
        authenticated: false,
        note:
            'No stored token and no silently-readable VS Code session. GitHub auth is ' +
            'managed by VS Code and adopted when a GitHub operation runs — this does ' +
            'not necessarily mean the user must sign in.',
    };
}

/**
 * Sign in to GitHub, or switch to another account, and say which account it is now. Both run the
 * card's own handlers. A plain sign-in takes the session VS Code already holds, so one that
 * changed nothing must not read as if it had (AI-87: an agent took that for a fresh sign-in and
 * met the same refusal).
 */
async function signInToGitHubFor(
    ctx: HandlerContext,
    switchAccount: boolean,
): Promise<{ success: boolean; changed: boolean; error?: PlainText; [key: string]: unknown }> {
    const before = await safeStatus(() => githubStatus(ctx));
    const previousLogin = before.login;
    const { success, data, ...failure } = await dispatchHandler(
        edsHandlers,
        ctx,
        switchAccount ? 'github-change-account' : 'github-oauth',
        {},
    );
    const login = (data as GitHubSignedIn | undefined)?.login;
    const who = { ...(login ? { login } : {}), ...(previousLogin ? { previousLogin } : {}) };
    if (!success || !login) {
        return {
            success: false,
            // A cancel answers with no failure of its own.
            error: plain('The GitHub sign-in was cancelled.'),
            ...failure,
            ...who,
            changed: false,
        };
    }
    const changed = login !== previousLogin;
    if (changed) return { success: true, ...who, changed };
    if (switchAccount) return { success: true, ...who, changed, note: SAME_AFTER_SWITCH };
    // With no working stored sign-in before, the same account is still a sign-in that did its job.
    return { success: true, ...who, changed, ...(before.via === 'stored-token' ? { note: SAME_AFTER_SIGN_IN } : {}) };
}

/** A plain sign-in that brought the same account back. */
const SAME_AFTER_SIGN_IN =
    'Still the same account: VS Code already held its sign-in, so nothing changed. To use another one, call ' +
    'sign_in(provider:"github", switchAccount:true, confirm:true).';

/** A switch that brought the same account back. */
const SAME_AFTER_SWITCH =
    'Still the same account: the browser is signed in to github.com with it. Ask the user to sign in to ' +
    'github.com with the other account, then call this again.';

/** What an agent offers after a notice that DA.live was signed out. */
const DA_LIVE_SIGN_IN_NEXT =
    'Tell the user, and offer to sign in to DA.live again (sign_in with provider "dalive") ' +
    'before any DA.live, storefront or delete work.';

/** Why a stored DA.live sign-in reads as not signed in. */
const DA_LIVE_REFUSED = 'Adobe no longer accepts the stored DA.live sign-in: sign in to DA.live again.';

/** Why the DA.live answer is neither yes nor no. */
const DA_LIVE_UNCHECKED =
    'Adobe could not be reached to check the stored DA.live sign-in, so whether it still works ' +
    'is not known. Ask again, or go ahead: the first DA.live call will say if it is refused.';

/**
 * DA.live status plus the pinned namespace.
 *
 * `orgName` is reachable nowhere else on the agent surface, so it is reported
 * here or not at all.
 *
 * It is NOT what DA.live writes target — those read the project's own
 * `daLiveOrg` off its EDS component metadata (`storefrontRepublishService.ts`,
 * `extractRepublishParams`). This value is the namespace the last sign-in
 * pinned; it survives token expiry and only an explicit logout clears it, which
 * is why the sign-in flow reuses it instead of re-asking. Its three readers are
 * this tool, the webview auth status, and that skip check — nothing else.
 *
 * An earlier version of this comment claimed every DA.live write targets it.
 * That was never true, and it is the kind of claim nothing checks: no compiler,
 * no test, no scan.
 */
async function daLiveStatus(ctx: HandlerContext): Promise<ProviderStatus> {
    const service = getDaLiveAuthService(ctx.context);
    const orgName = service.getOrgName();
    const org = orgName ? { orgName } : {};
    // Absent, expired, or within five minutes of it: `none`, with no network call.
    // Otherwise IMS says whether it still accepts the token: a local expiry check cannot
    // see one IMS has cancelled, and the DA.live HEAD this used to make read DA.live's
    // 403 for a cancelled token as accepted (EDS-30, still saying yes on 2026-10-28).
    const signIn = await service.checkSignIn();
    if (signIn.state === 'none') return { authenticated: false, ...org };
    const expiresInMinutes = Math.floor((signIn.token.expiresAt - Date.now()) / 60_000);
    if (signIn.state === 'refused') {
        return { authenticated: false, expiresInMinutes, ...org, error: DA_LIVE_REFUSED };
    }
    if (signIn.state === 'unknown') {
        return { authenticated: 'unknown', expiresInMinutes, ...org, note: DA_LIVE_UNCHECKED };
    }
    return { authenticated: true, expiresInMinutes, ...org };
}

async function adobeStatus(ctx: HandlerContext): Promise<ProviderStatus> {
    if (!ctx.authManager) return { authenticated: false, error: 'auth service unavailable' };
    const status = await ctx.authManager.getTokenStatus();
    return { authenticated: status.isAuthenticated, expiresInMinutes: status.expiresInMinutes };
}

async function safeStatus(fn: () => Promise<ProviderStatus>): Promise<ProviderStatus> {
    try {
        return await fn();
    } catch (err) {
        return { authenticated: false, error: err instanceof Error ? err.message : String(err) };
    }
}

/**
 * Register `get_auth_status` and `sign_in`.
 * @param server     McpServer (typed `any`; see registerProjectTools docstring).
 * @param ctxFactory Builds a headless HandlerContext per call.
 */
export function registerAuthTools(server: McpToolServer, ctxFactory: () => HandlerContext): void {
    server.registerTool(
        'get_auth_status',
        {
            needsAuth: false,
            annotations: { readOnlyHint: true, destructiveHint: false },
            title: 'Get Auth Status',
            description:
                'Report Adobe / GitHub / DA.live authentication status, with the GitHub user + orgs a repo can be created in, and the pinned DA.live namespace. github.enterpriseManaged true: a company manages the account, so it can\'t create a storefront repository (sign_in switchAccount changes it). dalive.authenticated is "unknown" when Adobe could not be reached to check the stored sign-in. No side effects.',
            inputSchema: {},
        },
        async () => {
            const ctx = ctxFactory();
            const adobe = await safeStatus(() => adobeStatus(ctx));
            const github = await safeStatus(() => githubStatus(ctx));
            const dalive = await safeStatus(() => daLiveStatus(ctx));
            return asText({ adobe, github, dalive });
        },
    );

    server.registerTool(
        'sign_in',
        {
            needsAuth: false,
            // NOT read-only: writes credentials and opens an auth window.
            annotations: { readOnlyHint: false, destructiveHint: false },
            title: 'Sign In',
            description:
                'Open an interactive sign-in to refresh an expired session (opens a browser). ' +
                'Requires confirm:true. For provider "adobe", notices in the result say what the ' +
                'sign-in ended elsewhere (a forced Adobe sign-in also signs out of DA.live). ' +
                'For provider "github" it answers login, previousLogin and changed; a plain sign-in usually ' +
                'brings back the account VS Code already holds. To use a DIFFERENT GitHub account, pass ' +
                'switchAccount:true, after asking the user to sign in to github.com with it in their browser. ' +
                'For provider "dalive" it returns immediately after ' +
                'opening the prompts — poll get_auth_status until dalive.authenticated is true.',
            inputSchema: {
                provider: z
                    .enum(['adobe', 'github', 'dalive'])
                    .describe('Which service to sign in to'),
                switchAccount: z
                    .boolean()
                    .optional()
                    .describe('GitHub only: sign in as a different account, the one the browser is signed in to github.com with'),
                confirm: z
                    .boolean()
                    .optional()
                    .describe('Must be true — this opens a browser / auth window'),
            },
        },
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        async (args: any) => {
            if (args?.confirm !== true) {
                return asRawText(
                    'sign_in requires confirm:true — it opens a browser/auth window. Ask the user to confirm first.',
                );
            }
            const ctx = ctxFactory();
            const provider = args.provider as 'adobe' | 'github' | 'dalive';
            if (args.switchAccount === true && provider !== 'github') {
                return asRawText('switchAccount is for provider "github" only. Nothing was signed in.', { isError: true });
            }

            if (provider === 'adobe') {
                // A re-auth may switch to a different account, so drop the prior
                // identity's MCP target — otherwise list/select tools would keep
                // targeting the previous account's org/project/workspace.
                clearAdobeTarget();
                // The one Sign In, in its agent mode: what the sign-in did besides signing
                // in comes back for the agent to say. A forced sign-in (the retry a normal
                // one falls back to) also ends the DA.live sign-in (measured 2026-10-28),
                // and here that reaches this result rather than a dialog.
                const { success: ok, notices } = await signInToAdobe(ctx.authManager, ctx.logger, 'agent');
                return asText({
                    provider,
                    success: ok,
                    ...(notices.length > 0 ? { notices, next: DA_LIVE_SIGN_IN_NEXT } : {}),
                });
            }
            if (provider === 'github') {
                const answer = await signInToGitHubFor(ctx, args.switchAccount === true);
                return asText({ provider, ...answer }, answer.error);
            }
            // dalive — DA.live has no headless token grant, so sign-in completes
            // through native VS Code prompts: namespace (skipped when one is
            // already pinned) → open browser → token, taken from the clipboard
            // when it holds a DA.live one and from an input box otherwise.
            // Use showDaLiveAuthQuickPick directly; the 'open-dalive-login'
            // handler can't be used from here — it posts the paste UI to a webview,
            // and the agent's headless context drops sendMessage, so the prompt
            // never appears.
            //
            // Deliberately NOT awaited: the flow blocks for as long as the human
            // takes, and awaiting it here meant the agent's client saw only a 60s
            // timeout while the user saw "nothing happens" (the QuickPick can
            // also dismiss on focus loss). The tool answers immediately with
            // instructions; the agent polls get_auth_status for completion, and
            // the eventual outcome lands in the window (observed live
            // 2026-08-23 — the item this fixes).
            vscode.window.setStatusBarMessage(
                `$(key) ${agentNotice(plain('DA.live sign-in requested'))} — complete the prompts in this window`,
                TIMEOUTS.STATUS_BAR_SUCCESS,
            );
            // Success is announced by the flow itself, the green line the palette's
            // Sign In shows too (`daLiveSignedInMessage`): a message of the tool's
            // own, being newer, replaced it (owner, 2026-11-15).
            void showDaLiveAuthQuickPick(ctx).catch(() => undefined);
            return asText({
                provider,
                started: true,
                note:
                    'DA.live sign-in prompts opened in the VS Code window — the user must ' +
                    'complete them there (no headless grant exists). Poll get_auth_status ' +
                    'until dalive.authenticated is true before continuing.',
            });
        },
    );
}
