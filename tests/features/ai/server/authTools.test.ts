/**
 * Auth tools tests — get_auth_status (no side effects) and sign_in (confirm-gated
 * interactive login). EDS service accessors are mocked so no network/secrets are
 * touched; Adobe goes through a stub authManager.
 */

const mockSetStatusBarMessage = jest.fn();
// Default: no silently-readable VS Code GitHub session (tests override per case).
const mockGetSession = jest.fn(async (..._args: unknown[]): Promise<unknown> => undefined);
// Own vscode mock: authentication.getSession forwards to mockGetSession (the shared mock has no
//   authentication API) and setStatusBarMessage forwards to the suite's mock.
jest.mock(
    'vscode',
    () => ({
        window: { setStatusBarMessage: (...a: unknown[]) => mockSetStatusBarMessage(...a) },
        authentication: { getSession: (...a: unknown[]) => mockGetSession(...a) },
    }),
    { virtual: true }
);

jest.mock('@/features/eds/handlers/edsHelpers', () => ({
    // Shapes taken from the services, not invented: validateToken returns
    // `{valid, user?}` with a `login` (`types.ts:23-38`), and getUserOrgs returns
    // a plain string[] of org logins (`githubTokenService.ts:151-165`).
    getGitHubServices: jest.fn(() => ({
        tokenService: {
            validateToken: jest.fn(async () => ({ valid: true, user: { login: 'octocat' } })),
            getUserOrgs: jest.fn(async () => ['acme', 'skukla']),
        },
    })),
    // `checkSignIn` answers `none` when the token is missing or within five minutes of
    // expiry, else IMS's verdict on it (`daLiveAuthService.ts`).
    getDaLiveAuthService: jest.fn(() => ({
        checkSignIn: jest.fn(async () => ({ state: 'none' })),
        getOrgName: jest.fn(() => undefined),
    })),
    // Native DA.live sign-in flow (browser → token input → org). The agent
    // routes here instead of the webview-only 'open-dalive-login' handler.
    showDaLiveAuthQuickPick: jest.fn(async () => ({ success: true })),
}));

jest.mock('@/features/eds/handlers/edsHandlers', () => ({
    edsHandlers: {
        'github-oauth': jest.fn(async () => ({ success: true, data: { login: 'octocat' } })),
        'github-change-account': jest.fn(async () => ({ success: true, data: { login: 'personal' } })),
    },
}));

import { z } from 'zod';
import { reportSignInNotice } from '@/core/auth/signInNotices';
import { registerAuthTools } from '@/features/ai/server/authTools';
import type { McpToolSchema } from '@/features/ai/server/mcpToolServer';
import { edsHandlers } from '@/features/eds/handlers/edsHandlers';
import { GITHUB_SCOPES } from '@/features/eds/services/types';
import {
    clearAdobeTarget,
    getAdobeTarget,
    setAdobeTarget,
} from '@/features/ai/server/adobeTargetStore';
import {
    getDaLiveAuthService,
    getGitHubServices,
    showDaLiveAuthQuickPick,
} from '@/features/eds/handlers/edsHelpers';
import type { HandlerContext } from '@/types/handlers';
import { createMockHandlerContext } from '../../../helpers/handlerContextTestHelpers';
import { createMockExtensionContext } from '../../../helpers/extensionContextFake';
import { createMockAuthenticationService } from '../../../helpers/authenticationServiceFake';

function fakeServer() {
    const tools = new Map<string, (args: any) => Promise<{ content: Array<{ text: string }> }>>();
    // KEPT, not discarded. The schema block is where two shipped defects lived
    // (see mcpToolServer.ts), and a stub that drops its second argument makes
    // every declaration on it — readOnlyHint, needsAuth, the input shape —
    // checked by nothing.
    const schemas = new Map<string, McpToolSchema>();
    return {
        registerTool(
            name: string,
            def: McpToolSchema,
            handler: (args: any) => Promise<{ content: Array<{ text: string }> }>
        ) {
            tools.set(name, handler);
            schemas.set(name, def);
        },

        schema(name: string): McpToolSchema {
            return schemas.get(name)!;
        },

        async call(name: string, args?: unknown): Promise<any> {
            const result = await tools.get(name)!(args);
            return JSON.parse(result.content[0].text);
        },
        rawText(name: string, args?: unknown) {
            return tools.get(name)!(args);
        },
        tools,
    };
}

/**
 * Let the DELIBERATELY un-awaited DA.live continuation run.
 *
 * `sign_in` answers before the native flow finishes, so its `.then` is still
 * queued when the tool's promise resolves. Without this the completion branch
 * is unreachable from a test — the assertion would run before the callback.
 */
async function settleDetachedFlow(): Promise<void> {
    await Promise.resolve();
    await Promise.resolve();
}

const login = jest.fn(async () => true);
function makeCtxFactory(adobeAuthed = true): () => HandlerContext {
    return () =>
        createMockHandlerContext({
            authManager: createMockAuthenticationService({
                getTokenStatus: jest.fn(async () => ({
                    isAuthenticated: adobeAuthed,
                    expiresInMinutes: 120,
                })),
                login,
            }),
            context: createMockExtensionContext(),
        });
}

describe('registerAuthTools', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        clearAdobeTarget();
    });

    // WHAT EACH TOOL DECLARES ABOUT ITSELF. `readOnlyHint` is what the dry run
    // gates on and what reaches a client in tools/list, and `needsAuth: false`
    // is why these two are callable when nothing is signed in — which is the
    // whole point of an auth tool. None of it was read by anything.
    it('declares get_auth_status as read-only and callable unauthenticated', () => {
        const server = fakeServer();
        registerAuthTools(server, makeCtxFactory(true));

        const schema = server.schema('get_auth_status');
        expect(schema.needsAuth).toBe(false);
        expect(schema.annotations).toEqual({ readOnlyHint: true, destructiveHint: false });
    });

    it('declares sign_in as NOT read-only — it writes credentials and opens a window', () => {
        const server = fakeServer();
        registerAuthTools(server, makeCtxFactory(true));

        const schema = server.schema('sign_in');
        expect(schema.needsAuth).toBe(false);
        expect(schema.annotations).toEqual({ readOnlyHint: false, destructiveHint: false });
    });

    it("declares sign_in's providers and its confirm flag", () => {
        const server = fakeServer();
        registerAuthTools(server, makeCtxFactory(true));

        const shape = server.schema('sign_in').inputSchema as Record<string, z.ZodTypeAny>;
        // The enum IS the contract: a provider missing from it is a sign-in the
        // agent cannot ask for, and the tool has no other route to one.
        expect((shape.provider as z.ZodEnum).options).toEqual([
            'adobe',
            'github',
            'dalive',
        ]);
        expect(shape.confirm.safeParse(undefined).success).toBe(true);
        expect(shape.confirm.safeParse('yes').success).toBe(false);
    });

    it('get_auth_status takes no arguments', () => {
        const server = fakeServer();
        registerAuthTools(server, makeCtxFactory(true));

        expect(server.schema('get_auth_status').inputSchema).toStrictEqual({});
    });

    it('get_auth_status reports adobe/github/dalive without side effects', async () => {
        const server = fakeServer();
        registerAuthTools(server, makeCtxFactory(true));

        const status = await server.call('get_auth_status');
        expect(status.adobe).toEqual({ authenticated: true, expiresInMinutes: 120 });
        // orgs are the namespaces a repo can be created in — nothing else on the
        // agent surface exposes them.
        expect(status.github).toEqual({
            authenticated: true,
            via: 'stored-token',
            login: 'octocat',
            enterpriseManaged: false,
            orgs: ['acme', 'skukla'],
        });
        expect(status.dalive).toEqual({ authenticated: false });
        expect(login).not.toHaveBeenCalled();
    });

    // GitHub auth is MANAGED BY VS CODE: no stored token does not mean signed
    // out. The status must fall back to a silent session read (no prompt, no
    // adoption) and say where the credential lives — an agent misread a bare
    // `authenticated: false` as "signed out" twice (2026-08-28).
    it('falls back to the VS Code GitHub session when no token is stored', async () => {
        const storeToken = jest.fn();
        (getGitHubServices as jest.Mock).mockImplementationOnce(() => ({
            tokenService: {
                validateToken: jest.fn(async () => ({ valid: false })),
                getUserOrgs: jest.fn(async () => []),
                storeToken,
            },
        }));
        mockGetSession.mockResolvedValueOnce({
            account: { label: 'octocat' },
            accessToken: 'fake-test-pw-not-a-secret',
        });
        const server = fakeServer();
        registerAuthTools(server, makeCtxFactory(true));

        const status = await server.call('get_auth_status');
        expect(status.github).toEqual({
            authenticated: true,
            via: 'vscode-session',
            login: 'octocat',
            enterpriseManaged: false,
        });
        // Silent read only — never adopts, never prompts. The SCOPES are asserted
        // rather than `expect.any(Array)`: an empty scope list reads as a valid
        // session request and comes back with a session that cannot create a repo.
        expect(mockGetSession).toHaveBeenCalledWith('github', [...GITHUB_SCOPES], {
            createIfNone: false,
            silent: true,
        });
        expect(storeToken).not.toHaveBeenCalled();
    });

    it('explains that false may not mean signed out when neither source has a session', async () => {
        (getGitHubServices as jest.Mock).mockImplementationOnce(() => ({
            tokenService: {
                validateToken: jest.fn(async () => ({ valid: false })),
                getUserOrgs: jest.fn(async () => []),
            },
        }));
        const server = fakeServer();
        registerAuthTools(server, makeCtxFactory(true));

        const status = await server.call('get_auth_status');
        expect(status.github.authenticated).toBe(false);
        expect(status.github.note).toMatch(/managed by VS Code/);
    });

    it('leaves a rejected token in place and says so, rather than signing the window out', async () => {
        // Reading status used to DELETE the credential: validateToken clears on
        // a 401, and this tool is declared read-only (2026-09-17).
        const validateToken = jest.fn(async () => ({ valid: false, reason: 'rejected' }));
        (getGitHubServices as jest.Mock).mockImplementationOnce(() => ({
            tokenService: { validateToken, getUserOrgs: jest.fn(async () => []) },
        }));
        mockGetSession.mockResolvedValueOnce(undefined);
        const server = fakeServer();
        registerAuthTools(server, makeCtxFactory(true));

        const { github } = await server.call('get_auth_status');

        expect(validateToken).toHaveBeenCalledWith({ clearInvalid: false });
        expect(github.authenticated).toBe(false);
        expect(github.note).toMatch(/no longer accepted by GitHub/);
        expect(github.note).toMatch(/left in place/);
    });

    it('treats a failing VS Code session read as no session, not as an error', async () => {
        // The account system can throw (no provider registered in a remote or
        // headless host). That is "no session", not a GitHub outage — reporting
        // it through safeStatus would drop the note that explains the false.
        (getGitHubServices as jest.Mock).mockImplementationOnce(() => ({
            tokenService: {
                validateToken: jest.fn(async () => ({ valid: false })),
                getUserOrgs: jest.fn(async () => []),
            },
        }));
        mockGetSession.mockRejectedValueOnce(new Error('no github provider'));
        const server = fakeServer();
        registerAuthTools(server, makeCtxFactory(true));

        const { github } = await server.call('get_auth_status');
        expect(github.authenticated).toBe(false);
        expect(github.error).toBeUndefined();
        expect(github.note).toMatch(/managed by VS Code/);
    });

    // The tool must NOT do what handleCheckGitHubAuth does: on finding a VS Code
    // session that handler calls storeToken (`edsGitHubHandlers.ts:79-83`).
    // A get_* tool that persists a credential is the defect this design avoids.
    it('get_auth_status stores no token', async () => {
        const storeToken = jest.fn();
        (getGitHubServices as jest.Mock).mockImplementationOnce(() => ({
            tokenService: {
                validateToken: jest.fn(async () => ({ valid: true, user: { login: 'octocat' } })),
                getUserOrgs: jest.fn(async () => []),
                storeToken,
            },
        }));
        const server = fakeServer();
        registerAuthTools(server, makeCtxFactory(true));

        await server.call('get_auth_status');
        expect(storeToken).not.toHaveBeenCalled();
    });

    /** A DA.live sign-in stored until `minutes` from now, pinned to skukla, as IMS answers it. */
    function daLiveSignedIn(minutes: number, state: 'valid' | 'refused' | 'unknown' = 'valid') {
        const token = { accessToken: 't', expiresAt: Date.now() + minutes * 60_000 + 30_000 };
        (getDaLiveAuthService as jest.Mock).mockImplementationOnce(() => ({
            checkSignIn: jest.fn(async () => ({ state, token })),
            getOrgName: jest.fn(() => 'skukla'),
        }));
    }

    it('reports the pinned DA.live namespace when one is set, and when the sign-in expires', async () => {
        daLiveSignedIn(90);
        const server = fakeServer();
        registerAuthTools(server, makeCtxFactory(true));

        // Every DA.live write targets this; "authenticated: true" without it
        // tells an agent to proceed while withholding what the write needs.
        expect((await server.call('get_auth_status')).dalive).toEqual({
            authenticated: true,
            expiresInMinutes: 90,
            orgName: 'skukla',
        });
    });

    // EDS-30: a stored sign-in IMS no longer accepts read as signed in. On 2026-10-28 a
    // forced Adobe sign-in cancelled one with 1376 minutes left, and this still said yes.
    it('says not signed in when IMS no longer accepts the stored sign-in', async () => {
        daLiveSignedIn(90, 'refused');
        const server = fakeServer();
        registerAuthTools(server, makeCtxFactory(true));

        expect((await server.call('get_auth_status')).dalive).toMatchObject({
            authenticated: false,
            orgName: 'skukla',
            error: 'Adobe no longer accepts the stored DA.live sign-in: sign in to DA.live again.',
        });
    });

    it('says neither yes nor no when IMS could not be reached', async () => {
        daLiveSignedIn(90, 'unknown');
        const server = fakeServer();
        registerAuthTools(server, makeCtxFactory(true));

        const dalive = (await server.call('get_auth_status')).dalive;
        expect(dalive).toMatchObject({ authenticated: 'unknown', expiresInMinutes: 90 });
        expect(dalive.note).toMatch(/could not be reached/);
    });

    it('omits orgName rather than reporting an empty one', async () => {
        expect(
            (
                await (() => {
                    const server = fakeServer();
                    registerAuthTools(server, makeCtxFactory(true));
                    return server.call('get_auth_status');
                })()
            ).dalive
        ).toEqual({ authenticated: false });
    });

    // Orgs are enrichment. Folding their failure into the outer safeStatus would
    // report authenticated:false for a valid token whose org lookup broke —
    // a wrong answer to the question actually asked.
    it('stays authenticated when only the orgs lookup fails', async () => {
        (getGitHubServices as jest.Mock).mockImplementationOnce(() => ({
            tokenService: {
                validateToken: jest.fn(async () => ({ valid: true, user: { login: 'octocat' } })),
                getUserOrgs: jest.fn(async () => {
                    throw new Error('missing read:org scope');
                }),
            },
        }));
        const server = fakeServer();
        registerAuthTools(server, makeCtxFactory(true));

        const { github } = await server.call('get_auth_status');
        expect(github.authenticated).toBe(true);
        expect(github.login).toBe('octocat');
        expect(github.orgs).toBeUndefined();
        expect(github.error).toBeUndefined();
    });

    it('get_auth_status degrades gracefully when a provider check throws', async () => {
        (getGitHubServices as jest.Mock).mockImplementationOnce(() => {
            throw new Error('no secrets');
        });
        const server = fakeServer();
        registerAuthTools(server, makeCtxFactory(true));

        const status = await server.call('get_auth_status');
        expect(status.github.authenticated).toBe(false);
        expect(status.github.error).toMatch(/no secrets/);
    });

    // A valid token whose /user response carried no `user` block. The optional
    // chain is the difference between "signed in, name unknown" and the whole
    // provider reporting itself unauthenticated through safeStatus.
    it('reports a valid token with no user block as authenticated, name unknown', async () => {
        (getGitHubServices as jest.Mock).mockImplementationOnce(() => ({
            tokenService: {
                validateToken: jest.fn(async () => ({ valid: true })),
                getUserOrgs: jest.fn(async () => ['acme']),
            },
        }));
        const server = fakeServer();
        registerAuthTools(server, makeCtxFactory(true));

        const { github } = await server.call('get_auth_status');
        expect(github).toEqual({ authenticated: true, via: 'stored-token', enterpriseManaged: false, orgs: ['acme'] });
    });

    // The one status that is not a lookup failure: there is no auth service at
    // all. It must say so, because "authenticated: false" with a stack-trace
    // error reads to an agent as an expired session worth a sign_in.
    it('names a missing Adobe auth service instead of reporting a lookup failure', async () => {
        const server = fakeServer();
        registerAuthTools(server, () =>
            createMockHandlerContext({
                authManager: undefined,
                context: createMockExtensionContext(),
            })
        );

        const status = await server.call('get_auth_status');
        expect(status.adobe).toEqual({
            authenticated: false,
            error: 'auth service unavailable',
        });
    });

    it('sign_in adobe answers success:false when there is no auth service', async () => {
        const server = fakeServer();
        registerAuthTools(server, () =>
            createMockHandlerContext({
                authManager: undefined,
                context: createMockExtensionContext(),
            })
        );

        const res = await server.call('sign_in', { provider: 'adobe', confirm: true });
        expect(res).toEqual({ provider: 'adobe', success: false });
    });

    it('sign_in refuses a call with no arguments at all', async () => {
        // The SDK validates against the input schema before the handler runs,
        // but the confirm gate must not depend on that: an absent args object
        // is a refusal, never a crash the agent reads as a server fault.
        const server = fakeServer();
        registerAuthTools(server, makeCtxFactory(false));

        const result = await server.rawText('sign_in', undefined);
        expect(result.content[0].text).toMatch(/requires confirm:true/);
        expect(login).not.toHaveBeenCalled();
    });

    it('sign_in refuses without confirm:true (no browser opened)', async () => {
        const server = fakeServer();
        registerAuthTools(server, makeCtxFactory(false));

        const result = await server.rawText('sign_in', { provider: 'adobe' });
        expect(result.content[0].text).toMatch(/requires confirm:true/);
        expect(login).not.toHaveBeenCalled();
    });

    it('sign_in adobe with confirm performs the interactive login', async () => {
        const server = fakeServer();
        registerAuthTools(server, makeCtxFactory(false));

        const res = await server.call('sign_in', { provider: 'adobe', confirm: true });
        expect(login).toHaveBeenCalledTimes(1);
        expect(res).toEqual({ provider: 'adobe', success: true });
    });

    // A forced sign-in (the retry a normal one falls back to) also ends the DA.live
    // sign-in (2026-10-28). Reported inside the login, it reaches this result.
    it('sign_in adobe carries what the sign-in ended elsewhere into its result', async () => {
        login.mockImplementationOnce(async () => {
            reportSignInNotice('Signing in to Adobe again also signed you out of DA.live.');
            return true;
        });
        const server = fakeServer();
        registerAuthTools(server, makeCtxFactory(false));

        const res = await server.call('sign_in', { provider: 'adobe', confirm: true });

        expect(res).toMatchObject({
            provider: 'adobe',
            success: true,
            notices: ['Signing in to Adobe again also signed you out of DA.live.'],
        });
        expect(res.next).toMatch(/provider "dalive"/);
    });

    it('sign_in adobe clears the stored MCP target (drops the prior identity)', async () => {
        // A re-auth may be a switch to a different account, so the previous
        // identity's org/project/workspace selection must not survive it.
        setAdobeTarget({ orgId: 'org-old', projectId: 'proj-old', workspaceId: 'ws-old' });
        const server = fakeServer();
        registerAuthTools(server, makeCtxFactory(false));

        await server.call('sign_in', { provider: 'adobe', confirm: true });

        expect(getAdobeTarget()).toBeUndefined();
    });

    it('sign_in github does NOT clear the Adobe target (unrelated provider)', async () => {
        setAdobeTarget({ orgId: 'org-keep' });
        const server = fakeServer();
        registerAuthTools(server, makeCtxFactory(false));

        await server.call('sign_in', { provider: 'github', confirm: true });

        expect(getAdobeTarget()).toEqual({ orgId: 'org-keep' });
    });

    // AI-87: it answered a bare success though VS Code had brought the same account back.
    it('sign_in github says that nothing changed when the same account came back', async () => {
        const server = fakeServer();
        registerAuthTools(server, makeCtxFactory(false));

        const res = await server.call('sign_in', { provider: 'github', confirm: true });

        expect(res).toMatchObject({ provider: 'github', success: true, login: 'octocat', previousLogin: 'octocat', changed: false });
        expect(res.note).toContain('switchAccount:true');
        expect(edsHandlers['github-change-account']).not.toHaveBeenCalled();
    });

    it('sign_in github has no such note when it replaced a sign-in GitHub refused', async () => {
        (getGitHubServices as jest.Mock).mockReturnValueOnce({
            tokenService: { validateToken: jest.fn(async () => ({ valid: false, reason: 'rejected' })) },
        });
        const server = fakeServer();
        registerAuthTools(server, makeCtxFactory(false));

        const res = await server.call('sign_in', { provider: 'github', confirm: true });

        expect(res).toEqual({ provider: 'github', success: true, login: 'octocat', changed: true });
    });

    it("sign_in github with switchAccount runs the card's own change and says who it is now", async () => {
        const server = fakeServer();
        registerAuthTools(server, makeCtxFactory(false));

        const res = await server.call('sign_in', { provider: 'github', switchAccount: true, confirm: true });

        expect(res).toEqual({ provider: 'github', success: true, login: 'personal', previousLogin: 'octocat', changed: true });
        expect(edsHandlers['github-oauth']).not.toHaveBeenCalled();
    });

    it('a switch the browser answered with the same account says what the user must do', async () => {
        (edsHandlers['github-change-account'] as jest.Mock).mockResolvedValueOnce({ success: true, data: { login: 'octocat' } });
        const server = fakeServer();
        registerAuthTools(server, makeCtxFactory(false));

        const res = await server.call('sign_in', { provider: 'github', switchAccount: true, confirm: true });

        expect(res.changed).toBe(false);
        expect(res.note).toContain('github.com');
    });

    it('a switch the user cancelled is not a success', async () => {
        (edsHandlers['github-change-account'] as jest.Mock).mockResolvedValueOnce({ success: true });
        const server = fakeServer();
        registerAuthTools(server, makeCtxFactory(false));

        const res = await server.call('sign_in', { provider: 'github', switchAccount: true, confirm: true });

        expect(res).toMatchObject({ success: false, changed: false, error: 'The GitHub sign-in was cancelled.' });
    });

    it('refuses switchAccount for another provider, signing in to nothing', async () => {
        const server = fakeServer();
        registerAuthTools(server, makeCtxFactory(false));

        const result = await server.rawText('sign_in', { provider: 'adobe', switchAccount: true, confirm: true });

        expect(result.content[0].text).toContain('github');
        expect(login).not.toHaveBeenCalled();
    });

    it('get_auth_status says whether a company manages the GitHub account', async () => {
        const server = fakeServer();
        registerAuthTools(server, makeCtxFactory(true));
        expect((await server.call('get_auth_status')).github.enterpriseManaged).toBe(false);

        (getGitHubServices as jest.Mock).mockReturnValueOnce({
            tokenService: { validateToken: jest.fn(async () => ({ valid: false })) },
        });
        mockGetSession.mockResolvedValueOnce({ account: { label: 'jdoe_acme' } });
        expect((await server.call('get_auth_status')).github).toMatchObject({ login: 'jdoe_acme', enterpriseManaged: true });
    });

    // Traversability (backlog: mcp-destructive-ops-native-consent, gap 1):
    // the dalive branch used to AWAIT the whole native flow — the agent's
    // client saw only a 60s timeout while the user saw "nothing happens".
    // Now it starts the flow, raises attention, and returns instructions
    // immediately; the agent polls get_auth_status for completion.
    it('sign_in dalive starts the native flow and returns immediately with poll instructions', async () => {
        // A flow still in progress: the promise never settles within the test.
        (showDaLiveAuthQuickPick as jest.Mock).mockReturnValueOnce(new Promise(() => undefined));
        const server = fakeServer();
        registerAuthTools(server, makeCtxFactory(false));

        const res = await server.call('sign_in', { provider: 'dalive', confirm: true });

        // The native flow was STARTED (not the webview handler — the headless
        // agent context drops sendMessage, so 'open-dalive-login' can't work)…
        expect(showDaLiveAuthQuickPick).toHaveBeenCalledTimes(1);
        // …attention was raised in the window…
        expect(mockSetStatusBarMessage).toHaveBeenCalled();
        // …and the tool answered without waiting for the user.
        expect(res.provider).toBe('dalive');
        expect(res.started).toBe(true);
        expect(String(res.note)).toContain('get_auth_status');
    });

    it('sign_in dalive answers started even when the flow later reports cancellation', async () => {
        (showDaLiveAuthQuickPick as jest.Mock).mockResolvedValueOnce({
            success: false,
            cancelled: true,
        });
        const server = fakeServer();
        registerAuthTools(server, makeCtxFactory(false));

        const res = await server.call('sign_in', { provider: 'dalive', confirm: true });
        // The refusal/cancel outcome is no longer in the tool's answer — the
        // flow had not finished when the tool replied. get_auth_status is the
        // read that reports the eventual state.
        expect(res.started).toBe(true);
        expect(res.cancelled).toBeUndefined();
        // And nothing announces a completion that did not happen: the opening
        // message is the only one.
        await settleDetachedFlow();
        expect(mockSetStatusBarMessage).toHaveBeenCalledTimes(1);
    });

    // The finished sign-in is announced by the sign-in flow itself, the green
    // "Signed in to DA.live (org) as …" the palette's Sign In shows too. The tool
    // used to post its own "$(check) … sign-in complete" after it, which, being
    // newer, replaced the green one: an SC signing in for an agent saw a different
    // ending (owner, 2026-11-15).
    it('adds no completion message of its own: the sign-in flow announces it, as from the palette', async () => {
        (showDaLiveAuthQuickPick as jest.Mock).mockResolvedValueOnce({ success: true });
        const server = fakeServer();
        registerAuthTools(server, makeCtxFactory(false));

        await server.call('sign_in', { provider: 'dalive', confirm: true });

        await settleDetachedFlow();
        expect(mockSetStatusBarMessage).toHaveBeenCalledTimes(1);
        expect(mockSetStatusBarMessage).not.toHaveBeenCalledWith(expect.stringContaining('sign-in complete'), expect.anything());
    });

    it('swallows a rejected DA.live flow rather than raising an unhandled rejection', async () => {
        (showDaLiveAuthQuickPick as jest.Mock).mockRejectedValueOnce(new Error('no clipboard'));
        const server = fakeServer();
        registerAuthTools(server, makeCtxFactory(false));

        const res = await server.call('sign_in', { provider: 'dalive', confirm: true });

        expect(res.started).toBe(true);
        await settleDetachedFlow();
        expect(mockSetStatusBarMessage).toHaveBeenCalledTimes(1);
    });
});
