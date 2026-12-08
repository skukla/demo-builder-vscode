/**
 * GitHub ↔ AEM credential triangulation probe
 *
 * Three questions, asked together because none of them is decisive alone:
 *   1. Who are we signed in as, and with which granted scopes?   (GET /user)
 *   2. Does GitHub agree this user can write to the repo?        (permissions.push)
 *   3. What does AEM say when handed that same credential?       (admin.hlx.page)
 *
 * The pairing that matters is `push: true` + AEM 401. That combination rules out
 * scope and permission problems outright — it is the branch we could not
 * distinguish during the 2026-07-24 field failure, where a user was told to
 * install a GitHub App that was already installed and syncing.
 */

import { probeGitHubCredential } from '@/features/eds/services/github/githubCredentialProbe';
import type { Logger } from '@/types/logger';
import { createMockLogger } from '../../../../helpers/loggerFake';

const mockFetch = jest.fn();
global.fetch = mockFetch;

jest.mock('@/core/utils/timeoutConfig', () => ({
    TIMEOUTS: { NORMAL: 30000, QUICK: 5000 },
}));

const REPO = 'acme-demos/aircraft-demo';
const TOKEN = 'gho_SUPERSECRETVALUE';

function makeLogger(): Logger {
    return createMockLogger() as unknown as Logger;
}

function loggedText(logger: Logger): string {
    const l = logger as unknown as Record<string, jest.Mock>;
    return ['trace', 'debug', 'info', 'warn', 'error']
        .flatMap((lvl) => l[lvl].mock.calls.map((c) => String(c[0])))
        .join('\n');
}

const tokenService = (token?: string) => ({
    getToken: jest
        .fn()
        .mockResolvedValue(token ? { token, tokenType: 'bearer', scopes: [] } : undefined),
});

/** Route each mocked response by URL so tests read as scenarios, not call order. */
function routeFetch(routes: { user?: unknown; repo?: unknown; admin?: unknown }) {
    mockFetch.mockImplementation((url: string) => {
        if (url.includes('api.github.com/user')) {
            if (routes.user instanceof Error) return Promise.reject(routes.user);
            return Promise.resolve(routes.user);
        }
        if (url.includes('api.github.com/repos/')) {
            if (routes.repo instanceof Error) return Promise.reject(routes.repo);
            return Promise.resolve(routes.repo);
        }
        if (url.includes('admin.hlx.page')) {
            if (routes.admin instanceof Error) return Promise.reject(routes.admin);
            return Promise.resolve(routes.admin);
        }
        return Promise.reject(new Error(`unexpected url: ${url}`));
    });
}

const okUser = (login = 'acme-demos', scopes = 'repo, user, read:org') => ({
    ok: true,
    status: 200,
    json: jest.fn().mockResolvedValue({ login }),
    headers: { get: (h: string) => (h.toLowerCase() === 'x-oauth-scopes' ? scopes : null) },
});

const okRepo = (push: boolean) => ({
    ok: true,
    status: 200,
    json: jest.fn().mockResolvedValue({ permissions: { push, pull: true, admin: push } }),
    headers: { get: () => null },
});

const adminResponse = (status: number, xError?: string, codeStatus?: number) => ({
    ok: status === 200,
    status,
    json: jest
        .fn()
        .mockResolvedValue(codeStatus !== undefined ? { code: { status: codeStatus } } : {}),
    headers: { get: (h: string) => (h.toLowerCase() === 'x-error' ? (xError ?? null) : null) },
});

const ANSWERED_WITHOUT_STATUS =
    `AEM answered (HTTP 200) but did not say what it knows about the code in ${REPO}. ` +
    'Wait a minute, then run diagnostics again.';

describe('probeGitHubCredential', () => {
    beforeEach(() => jest.clearAllMocks());

    describe('the decisive case', () => {
        // A GitHub token being refused by the admin API used to mean the
        // credential was bad. Since storefront setup pins a site admin —
        // which sets requireAuth:"auto" and closes the admin API to everything
        // but the DA.live session — it is the EXPECTED state on a current
        // storefront. The verdict must not send someone chasing a credential
        // problem the same report contradicts two sections later.
        it('reads an AEM 401 as the expected admin-lock state, not a bad credential', async () => {
            routeFetch({
                user: okUser(),
                repo: okRepo(true),
                admin: adminResponse(401, '[admin] not authenticated'),
            });

            const result = await probeGitHubCredential(tokenService(TOKEN), REPO, makeLogger());

            expect(result.repo?.canPush).toBe(true);
            expect(result.repo?.fullName).toBe(REPO);
            expect(result.adminApi?.httpStatus).toBe(401);
            expect(result.adminApi?.xError).toBe('[admin] not authenticated');
            expect(result.verdict).toMatch(/expected/i);
            expect(result.verdict).toMatch(/site-access admins|admin-locked/i);
            // Must NOT assert the credential is at fault.
            expect(result.verdict).not.toMatch(/refusing the credential itself/i);
        });

        // Any OTHER non-200 keeps the original reading: the lock explains 401,
        // not a 403 or a 500.
        it('still blames the credential for a non-401 AEM rejection', async () => {
            routeFetch({
                user: okUser(),
                repo: okRepo(true),
                admin: adminResponse(403, '[admin] forbidden'),
            });

            const result = await probeGitHubCredential(tokenService(TOKEN), REPO, makeLogger());

            expect(result.verdict).toMatch(/not a (scope|permission)/i);
        });
    });

    describe('other verdicts', () => {
        it('reports when no credential is stored', async () => {
            const result = await probeGitHubCredential(tokenService(undefined), REPO, makeLogger());

            expect(result.github.reachable).toBe(false);
            expect(result.verdict).toMatch(/not signed in/i);
            expect(mockFetch).not.toHaveBeenCalled();
        });

        it('reports when GitHub itself rejects the credential', async () => {
            routeFetch({ user: { ok: false, status: 401, headers: { get: () => null } } });

            const result = await probeGitHubCredential(tokenService(TOKEN), REPO, makeLogger());

            expect(result.github.reachable).toBe(false);
            expect(result.verdict).toMatch(/github rejected/i);
        });

        it('reports when the signed-in user lacks write access', async () => {
            routeFetch({
                user: okUser('someone-else'),
                repo: okRepo(false),
                admin: adminResponse(401, '[admin] not authenticated'),
            });

            const result = await probeGitHubCredential(tokenService(TOKEN), REPO, makeLogger());

            expect(result.repo?.canPush).toBe(false);
            expect(result.verdict).toMatch(/write access/i);
            expect(result.verdict).toContain('someone-else');
        });

        it('reports that AEM does not know the repo on a 404', async () => {
            routeFetch({
                user: okUser(),
                repo: okRepo(true),
                admin: adminResponse(404, '[admin] no such site: o/r'),
            });

            const result = await probeGitHubCredential(tokenService(TOKEN), REPO, makeLogger());

            expect(result.verdict).toMatch(/not installed/i);
        });

        it('reports a healthy credential when every leg agrees', async () => {
            routeFetch({
                user: okUser(),
                repo: okRepo(true),
                admin: adminResponse(200, undefined, 200),
            });

            const result = await probeGitHubCredential(tokenService(TOKEN), REPO, makeLogger());

            expect(result.github.reachable).toBe(true);
            expect(result.adminApi?.codeStatus).toBe(200);
            expect(result.verdict).toMatch(/healthy/i);
            // The verdict quotes the status AEM reported, never a placeholder.
            expect(result.verdict).toContain('code.status 200');
        });

        it('reads an inner 404 the way the HTTP 404 reads: Code Sync not installed', async () => {
            routeFetch({
                user: okUser(),
                repo: okRepo(true),
                admin: adminResponse(200, undefined, 404),
            });

            const result = await probeGitHubCredential(tokenService(TOKEN), REPO, makeLogger());

            expect(result.verdict).toBe(
                `AEM does not know ${REPO} — AEM Code Sync is most likely not installed on it.`,
            );
        });

        it('says AEM cannot serve the code yet for any other inner status, with the number', async () => {
            routeFetch({
                user: okUser(),
                repo: okRepo(true),
                admin: adminResponse(200, undefined, 400),
            });

            const result = await probeGitHubCredential(tokenService(TOKEN), REPO, makeLogger());

            expect(result.verdict).not.toMatch(/healthy|should succeed/i);
            expect(result.verdict).toContain('code.status 400');
            expect(result.verdict).toMatch(/cannot serve the code/i);
        });
    });

    describe('what it collects', () => {
        it('captures the login and the scopes GitHub actually granted', async () => {
            routeFetch({
                user: okUser('acme-demos', 'repo, workflow'),
                repo: okRepo(true),
                admin: adminResponse(200, undefined, 200),
            });

            const result = await probeGitHubCredential(tokenService(TOKEN), REPO, makeLogger());

            expect(result.github.login).toBe('acme-demos');
            // Granted, not requested — our stored record hardcodes the requested
            // set, so only this header can answer the scope question.
            expect(result.github.grantedScopes).toEqual(['repo', 'workflow']);
        });

        it('sends the credential as a bearer token to GitHub', async () => {
            routeFetch({
                user: okUser(),
                repo: okRepo(true),
                admin: adminResponse(200, undefined, 200),
            });

            await probeGitHubCredential(tokenService(TOKEN), REPO, makeLogger());

            const userCall = mockFetch.mock.calls.find((c) =>
                String(c[0]).includes('api.github.com/user')
            );
            expect(userCall?.[1]?.headers?.Authorization).toBe(`Bearer ${TOKEN}`);
        });
    });

    describe('degradation', () => {
        it('still reports identity when no repo is known', async () => {
            routeFetch({ user: okUser() });

            const result = await probeGitHubCredential(
                tokenService(TOKEN),
                undefined,
                makeLogger()
            );

            expect(result.github.reachable).toBe(true);
            expect(result.github.login).toBe('acme-demos');
            expect(result.repo).toBeUndefined();
            expect(result.adminApi).toBeUndefined();
            expect(result.verdict).toMatch(/no .*project|repo/i);
            // Names who is signed in — the whole point of still answering here.
            expect(result.verdict).toContain('acme-demos');
        });

        it('records a failing leg without sinking the others', async () => {
            routeFetch({
                user: okUser(),
                repo: new Error('socket hang up'),
                admin: adminResponse(200, undefined, 200),
            });

            const result = await probeGitHubCredential(tokenService(TOKEN), REPO, makeLogger());

            expect(result.github.login).toBe('acme-demos');
            expect(result.repo?.error).toContain('socket hang up');
            expect(result.adminApi?.httpStatus).toBe(200);
        });
    });

    describe('the granted-scope header', () => {
        it('drops empty segments rather than reporting them as scopes', async () => {
            routeFetch({
                user: okUser('acme-demos', 'repo, , workflow'),
                repo: okRepo(true),
                admin: adminResponse(200, undefined, 200),
            });

            const result = await probeGitHubCredential(tokenService(TOKEN), REPO, makeLogger());

            expect(result.github.grantedScopes).toEqual(['repo', 'workflow']);
        });

        it('reports no granted scopes when the header carries only separators', async () => {
            routeFetch({
                user: okUser('acme-demos', ' , '),
                repo: okRepo(true),
                admin: adminResponse(200, undefined, 200),
            });

            const result = await probeGitHubCredential(tokenService(TOKEN), REPO, makeLogger());

            expect(result.github.grantedScopes).toBeUndefined();
        });

        it('reports no granted scopes when the response carries no headers at all', async () => {
            // A response without headers must read as "GitHub did not say", not
            // as an unreachable GitHub — the identity leg still answered.
            routeFetch({
                user: { ok: true, status: 200, json: jest.fn().mockResolvedValue({ login: 'a' }) },
                repo: okRepo(true),
                admin: adminResponse(200, undefined, 200),
            });

            const result = await probeGitHubCredential(tokenService(TOKEN), REPO, makeLogger());

            expect(result.github.reachable).toBe(true);
            expect(result.github.error).toBeUndefined();
            expect(result.github.grantedScopes).toBeUndefined();
        });

        it('reports no granted scopes when the headers object cannot be read', async () => {
            routeFetch({
                user: {
                    ok: true,
                    status: 200,
                    json: jest.fn().mockResolvedValue({ login: 'a' }),
                    headers: {},
                },
                repo: okRepo(true),
                admin: adminResponse(200, undefined, 200),
            });

            const result = await probeGitHubCredential(tokenService(TOKEN), REPO, makeLogger());

            expect(result.github.reachable).toBe(true);
            expect(result.github.error).toBeUndefined();
            expect(result.github.grantedScopes).toBeUndefined();
        });

        it('stays reachable when GitHub answers with no identity body', async () => {
            routeFetch({
                user: {
                    ok: true,
                    status: 200,
                    json: jest.fn().mockResolvedValue(null),
                    headers: { get: () => null },
                },
                repo: okRepo(true),
                admin: adminResponse(200, undefined, 200),
            });

            const result = await probeGitHubCredential(tokenService(TOKEN), REPO, makeLogger());

            expect(result.github.reachable).toBe(true);
            expect(result.github.error).toBeUndefined();
            expect(result.github.login).toBeUndefined();
        });
    });

    describe('each leg answers on its own', () => {
        it('returns only the GitHub leg when the identity request throws', async () => {
            routeFetch({ user: new Error('socket hang up') });

            const result = await probeGitHubCredential(tokenService(TOKEN), REPO, makeLogger());

            expect(result.github.reachable).toBe(false);
            expect(result.github.error).toBe('socket hang up');
            expect(result.repo).toBeUndefined();
            expect(result.adminApi).toBeUndefined();
            expect(result.verdict).toMatch(/reach GitHub/i);
        });

        it('records the repo HTTP status without inventing push access', async () => {
            routeFetch({
                user: okUser(),
                repo: {
                    ok: false,
                    status: 403,
                    json: jest.fn().mockResolvedValue({ permissions: { push: true } }),
                    headers: { get: () => null },
                },
                admin: adminResponse(200, undefined, 200),
            });

            const result = await probeGitHubCredential(tokenService(TOKEN), REPO, makeLogger());

            expect(result.repo?.fullName).toBe(REPO);
            expect(result.repo?.error).toBe('HTTP 403');
            expect(result.repo?.canPush).toBeUndefined();
        });

        it('leaves push access unknown when the repo body omits permissions', async () => {
            routeFetch({
                user: okUser(),
                repo: {
                    ok: true,
                    status: 200,
                    json: jest.fn().mockResolvedValue({}),
                    headers: { get: () => null },
                },
                admin: adminResponse(200, undefined, 200),
            });

            const result = await probeGitHubCredential(tokenService(TOKEN), REPO, makeLogger());

            expect(result.repo?.canPush).toBeUndefined();
            expect(result.repo?.error).toBeUndefined();
        });

        it('leaves push access unknown when the repo body is empty', async () => {
            routeFetch({
                user: okUser(),
                repo: {
                    ok: true,
                    status: 200,
                    json: jest.fn().mockResolvedValue(null),
                    headers: { get: () => null },
                },
                admin: adminResponse(200, undefined, 200),
            });

            const result = await probeGitHubCredential(tokenService(TOKEN), REPO, makeLogger());

            expect(result.repo?.canPush).toBeUndefined();
            expect(result.repo?.error).toBeUndefined();
        });

        it('says AEM is unreachable when its request throws, keeping the other two legs', async () => {
            routeFetch({
                user: okUser(),
                repo: okRepo(true),
                admin: new Error('ETIMEDOUT'),
            });

            const result = await probeGitHubCredential(tokenService(TOKEN), REPO, makeLogger());

            expect(result.github.login).toBe('acme-demos');
            expect(result.repo?.canPush).toBe(true);
            expect(result.adminApi?.error).toBe('ETIMEDOUT');
            expect(result.verdict).toMatch(/reach AEM/i);
        });
    });

    describe('what it sends to AEM', () => {
        function adminCall() {
            return mockFetch.mock.calls.find((c) => String(c[0]).includes('admin.hlx.page'));
        }

        it('hands the credential over as x-auth-token on an abortable GET', async () => {
            routeFetch({
                user: okUser(),
                repo: okRepo(true),
                admin: adminResponse(200, undefined, 200),
            });

            await probeGitHubCredential(tokenService(TOKEN), REPO, makeLogger());

            expect(adminCall()?.[1]).toEqual(
                expect.objectContaining({ method: 'GET', signal: expect.anything() })
            );
            expect(adminCall()?.[1]?.headers).toEqual({ 'x-auth-token': TOKEN });
        });
    });

    describe('what AEM answered', () => {
        it('does not read a code status out of a rejected AEM response', async () => {
            // A 403 body can still carry a code block; reading it would report a
            // healthy code sync from a response AEM refused.
            routeFetch({
                user: okUser(),
                repo: okRepo(true),
                admin: adminResponse(403, '[admin] forbidden', 200),
            });

            const result = await probeGitHubCredential(tokenService(TOKEN), REPO, makeLogger());

            expect(result.adminApi?.httpStatus).toBe(403);
            expect(result.adminApi?.codeStatus).toBeUndefined();
        });

        it('leaves the code status unknown when AEM returns no code block', async () => {
            routeFetch({
                user: okUser(),
                repo: okRepo(true),
                admin: adminResponse(200),
            });

            const result = await probeGitHubCredential(tokenService(TOKEN), REPO, makeLogger());

            expect(result.adminApi?.codeStatus).toBeUndefined();
            expect(result.adminApi?.error).toBeUndefined();
            expect(result.verdict).toBe(ANSWERED_WITHOUT_STATUS);
        });

        // EDS-89: AEM answered, so "Couldn't reach AEM" sent people to check their connection.
        it('says AEM answered when its answer is not JSON', async () => {
            routeFetch({
                user: okUser(),
                repo: okRepo(true),
                admin: {
                    ...adminResponse(200),
                    json: jest.fn().mockRejectedValue(new SyntaxError('Unexpected token <')),
                },
            });

            const result = await probeGitHubCredential(tokenService(TOKEN), REPO, makeLogger());

            expect(result.adminApi).toEqual({ httpStatus: 200 });
            expect(result.verdict).toBe(ANSWERED_WITHOUT_STATUS);
        });

        it('still says AEM is unreachable when its answer was cut off', async () => {
            routeFetch({
                user: okUser(),
                repo: okRepo(true),
                admin: { ...adminResponse(200), json: jest.fn().mockRejectedValue(new Error('terminated')) },
            });

            const result = await probeGitHubCredential(tokenService(TOKEN), REPO, makeLogger());

            expect(result.verdict).toMatch(/Couldn't reach AEM \(terminated\)/);
        });

        it('leaves the code status unknown when the AEM body is empty', async () => {
            routeFetch({
                user: okUser(),
                repo: okRepo(true),
                admin: {
                    ok: true,
                    status: 200,
                    json: jest.fn().mockResolvedValue(null),
                    headers: { get: () => null },
                },
            });

            const result = await probeGitHubCredential(tokenService(TOKEN), REPO, makeLogger());

            expect(result.adminApi?.codeStatus).toBeUndefined();
            expect(result.adminApi?.error).toBeUndefined();
        });

        it('does not read a 401 as the admin lock when write access was never confirmed', async () => {
            // The admin-lock reading is only safe when GitHub POSITIVELY confirmed
            // write access. With the repo leg down, a 401 is just a rejection.
            routeFetch({
                user: okUser(),
                repo: new Error('socket hang up'),
                admin: adminResponse(401, '[admin] not authenticated'),
            });

            const result = await probeGitHubCredential(tokenService(TOKEN), REPO, makeLogger());

            expect(result.repo?.canPush).toBeUndefined();
            expect(result.verdict).toMatch(/did not confirm/i);
            expect(result.verdict).not.toMatch(/EXPECTED/);
        });
    });

    describe('privacy', () => {
        it('never places the credential in the result or the logs', async () => {
            const logger = makeLogger();
            routeFetch({
                user: okUser(),
                repo: okRepo(true),
                admin: adminResponse(401, '[admin] not authenticated'),
            });

            const result = await probeGitHubCredential(tokenService(TOKEN), REPO, logger);

            // This output is designed to be pasted into tickets, and the repo is public.
            expect(JSON.stringify(result)).not.toContain('SUPERSECRETVALUE');
            expect(loggedText(logger)).not.toContain('SUPERSECRETVALUE');
        });
    });
});
