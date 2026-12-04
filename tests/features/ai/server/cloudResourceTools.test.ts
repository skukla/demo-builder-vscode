/**
 * cloud-resource tools — the five GitHub / DA.live adapters end to end. The EDS
 * and DA.live service layers are mocked in `cloudResourceTools.testUtils` (no
 * real GitHub calls); this suite covers auth handoff, pagination/projection, and
 * the extra-strict (confirm + confirmName echo) gate on the irreversible
 * deletions.
 *
 * The sibling `-arguments` suite covers what each tool does with the ARGUMENTS
 * an agent sends — a missing object, whitespace, one field of three — and the
 * declarations it registers itself with.
 */

import {
    mockDaLiveAuth,
    DaLiveOrgOperations,
    ctxFactory,
    fakeServer,
    getGitHubServicesMock,
    gh,
    mockDeleteAllSiteContent,
    mockInspectToken,
    mockListOrgSites,
    registerCloudResourceTools,
    resetCloudResourceMocks,
    runWithAdobeTarget,
} from './cloudResourceTools.testUtils';
import { plain, PlainError } from '@/core/utils/plainText';
import { AdobeOrgMismatchError } from '@/features/authentication/services/authenticationErrors';
import { expectWithinCeiling } from './responseCeilings';

beforeEach(() => {
    resetCloudResourceMocks();
});

describe('cloud-resource tools (GitHub)', () => {
    describe('list_github_repos', () => {
        it('hands off to GitHub auth when not signed in', async () => {
            getGitHubServicesMock.mockReturnValue(gh({ valid: false }));
            const s = fakeServer();
            registerCloudResourceTools(s, ctxFactory);
            expect(await s.call('list_github_repos', {})).toMatchObject({ needsAuth: 'github' });
        });

        it('treats a token-validation throw as unauthenticated', async () => {
            getGitHubServicesMock.mockReturnValue(gh({ validateThrows: true }));
            const s = fakeServer();
            registerCloudResourceTools(s, ctxFactory);
            expect(await s.call('list_github_repos', {})).toMatchObject({ needsAuth: 'github' });
        });

        it('returns a paginated, summary-projected page (no raw API fields)', async () => {
            const repos = Array.from({ length: 5 }, (_, i) => ({
                fullName: `me/repo-${i}`,
                isPrivate: i % 2 === 0,
                updatedAt: `2026-01-0${i + 1}`,
                htmlUrl: 'should-not-appear',
            }));
            getGitHubServicesMock.mockReturnValue(gh({ repos }));
            const s = fakeServer();
            registerCloudResourceTools(s, ctxFactory);

            const res = await s.call('list_github_repos', { offset: 1, limit: 2 });
            expect(res).toEqual({
                total: 5,
                offset: 1,
                limit: 2,
                repos: [
                    { fullName: 'me/repo-1', isPrivate: false, updatedAt: '2026-01-02' },
                    { fullName: 'me/repo-2', isPrivate: true, updatedAt: '2026-01-03' },
                ],
            });
        });
    });

    describe('create_github_repo', () => {
        const ARGS = { templateOwner: 'adobe', templateRepo: 'boilerplate', name: 'my-site' };

        function serve(overrides = {}) {
            getGitHubServicesMock.mockReturnValue(gh(overrides));
            const s = fakeServer();
            registerCloudResourceTools(s, ctxFactory);
            return s;
        }

        it('hands off to GitHub auth when not signed in', async () => {
            expect(await serve({ valid: false }).call('create_github_repo', ARGS)).toMatchObject({
                needsAuth: 'github',
            });
        });

        it('refuses without the template and name', async () => {
            expect(await serve().call('create_github_repo', { name: 'x' })).toMatchObject({
                error: expect.stringMatching(/templateOwner, templateRepo and name are required/),
            });
        });

        it('returns the repo, its URL and the default branch', async () => {
            expect(await serve().call('create_github_repo', ARGS)).toEqual({
                created: true,
                repo: 'acme/my-site',
                url: 'https://github.com/acme/my-site',
                defaultBranch: 'main',
                isPrivate: false,
                contentReady: true,
            });
        });

        // A repo EXISTS before its template content does, and the next step is
        // always a push or publish against exactly those files.
        it('waits for content by default', async () => {
            const waitForContent = jest.fn(async () => true);
            await serve({ waitForContent }).call('create_github_repo', ARGS);
            // Owner comes from fullName — GitHubRepo carries no `owner` field, and
            // targetOwner is absent whenever the repo went to the personal account.
            expect(waitForContent).toHaveBeenCalledWith('acme', 'my-site');
        });

        it('skips the wait when asked, and omits the flag entirely', async () => {
            const waitForContent = jest.fn(async () => true);
            const res = await serve({ waitForContent }).call('create_github_repo', {
                ...ARGS,
                waitForContent: false,
            });
            expect(waitForContent).not.toHaveBeenCalled();
            expect('contentReady' in res).toBe(false);
        });

        // The repo is real even when the wait times out. Reporting created:false
        // would invite a retry that collides on the name.
        it('still reports the repo when content never becomes ready', async () => {
            const res = await serve({ waitForContent: jest.fn(async () => false) }).call(
                'create_github_repo',
                ARGS
            );
            expect(res.created).toBe(true);
            expect(res.contentReady).toBe(false);
            expect(res.note).toMatch(/not readable yet/);
        });

        it('survives waitForContent throwing', async () => {
            const res = await serve({
                waitForContent: jest.fn(async () => {
                    throw new Error('rate limited');
                }),
            }).call('create_github_repo', ARGS);
            expect(res).toMatchObject({ created: true, contentReady: false });
        });

        it('passes the target namespace and privacy through', async () => {
            const createFromTemplate = jest.fn(async () => ({
                id: 2,
                name: 'my-site',
                fullName: 'my-org/my-site',
                htmlUrl: 'u',
                cloneUrl: 'c',
                defaultBranch: 'main',
                isPrivate: true,
            }));
            await serve({ createFromTemplate }).call('create_github_repo', {
                ...ARGS,
                targetOwner: 'my-org',
                isPrivate: true,
            });
            expect(createFromTemplate).toHaveBeenCalledWith(
                'adobe',
                'boilerplate',
                'my-site',
                true,
                'my-org'
            );
        });

        it('reports a creation failure without claiming the repo exists', async () => {
            const res = await serve({
                createFromTemplate: jest.fn(async () => {
                    throw new Error('name already exists');
                }),
            }).call('create_github_repo', ARGS);
            expect(res).toEqual({ created: false, error: 'name already exists' });
        });

        // AI-88: GitHub's own words stay with the agent; the window says ours, or that it failed.
        it.each([
            [new Error('name already exists'), {}],
            [new PlainError(plain('A repository with this name already exists.'), 'HTTP 422'), { said: 'A repository with this name already exists.' }],
        ])('a creation that failed reads as failed in the window (%s)', async (thrown, said) => {
            const server = serve({ createFromTemplate: jest.fn().mockRejectedValue(thrown) });

            expect(await server.outcome('create_github_repo', ARGS)).toEqual({ kind: 'failed', text: thrown.message, ...said });
        });
    });

    describe('delete_github_repo', () => {
        it('requires owner and repo', async () => {
            getGitHubServicesMock.mockReturnValue(gh());
            const s = fakeServer();
            registerCloudResourceTools(s, ctxFactory);
            expect(await s.call('delete_github_repo', { owner: '', repo: '' })).toMatchObject({
                error: expect.stringMatching(/owner and repo are required/),
            });
        });

        it('refuses without confirm:true (irreversible) and never calls the service', async () => {
            const deleteRepository = jest.fn(async () => undefined);
            getGitHubServicesMock.mockReturnValue(gh({ deleteRepository }));
            const s = fakeServer();
            registerCloudResourceTools(s, ctxFactory);

            const res = await s.call('delete_github_repo', { owner: 'me', repo: 'r' });
            expect(res).toMatchObject({ irreversible: true });
            expect(res.error).toMatch(/confirmName:"me\/r"/);
            expect(deleteRepository).not.toHaveBeenCalled();
        });

        it('refuses when confirmName does not echo owner/repo exactly', async () => {
            const deleteRepository = jest.fn(async () => undefined);
            getGitHubServicesMock.mockReturnValue(gh({ deleteRepository }));
            const s = fakeServer();
            registerCloudResourceTools(s, ctxFactory);

            const res = await s.call('delete_github_repo', {
                owner: 'me',
                repo: 'r',
                confirm: true,
                confirmName: 'me/WRONG',
            });
            expect(res).toMatchObject({ irreversible: true });
            expect(deleteRepository).not.toHaveBeenCalled();
        });

        it('hands off to GitHub auth when the strict gate passes but not signed in', async () => {
            const deleteRepository = jest.fn(async () => undefined);
            getGitHubServicesMock.mockReturnValue(gh({ valid: false, deleteRepository }));
            const s = fakeServer();
            registerCloudResourceTools(s, ctxFactory);

            const res = await s.call('delete_github_repo', {
                owner: 'me',
                repo: 'r',
                confirm: true,
                confirmName: 'me/r',
            });
            expect(res).toMatchObject({ needsAuth: 'github' });
            expect(deleteRepository).not.toHaveBeenCalled();
        });

        it('deletes when confirm:true and confirmName echoes exactly', async () => {
            const deleteRepository = jest.fn(async () => undefined);
            getGitHubServicesMock.mockReturnValue(gh({ deleteRepository }));
            const s = fakeServer();
            registerCloudResourceTools(s, ctxFactory);

            const res = await s.call('delete_github_repo', {
                owner: 'me',
                repo: 'r',
                confirm: true,
                confirmName: 'me/r',
            });
            expect(res).toEqual({ deleted: true, repo: 'me/r' });
            expect(deleteRepository).toHaveBeenCalledWith('me', 'r');
        });

        it('returns deleted:false with the error when the service throws', async () => {
            const deleteRepository = jest.fn(async () => {
                throw new Error('insufficient scope');
            });
            getGitHubServicesMock.mockReturnValue(gh({ deleteRepository }));
            const s = fakeServer();
            registerCloudResourceTools(s, ctxFactory);

            const res = await s.call('delete_github_repo', {
                owner: 'me',
                repo: 'r',
                confirm: true,
                confirmName: 'me/r',
            });
            expect(res).toMatchObject({
                deleted: false,
                repo: 'me/r',
                error: 'insufficient scope',
            });
        });
    });
});

describe('cloud-resource tools (DA.live)', () => {
    describe('list_dalive_sites', () => {
        it('requires org', async () => {
            const s = fakeServer();
            registerCloudResourceTools(s, ctxFactory);
            expect(await s.call('list_dalive_sites', { org: '' })).toMatchObject({
                error: expect.stringMatching(/org is required/),
            });
        });

        it('hands off to the DA.live sign-in when the DA.live session holds no token', async () => {
            mockDaLiveAuth.getAccessToken.mockResolvedValue(null);
            const s = fakeServer();
            registerCloudResourceTools(s, ctxFactory);
            expect(await s.call('list_dalive_sites', { org: 'acme' })).toMatchObject({
                needsAuth: 'dalive',
            });
            expect(mockListOrgSites).not.toHaveBeenCalled();
        });

        it('returns a paginated, summary-projected page (drops path/ext)', async () => {
            mockListOrgSites.mockResolvedValueOnce([
                { name: 'a', path: '/a', lastModified: 1 },
                { name: 'b', path: '/b', ext: 'json', lastModified: 2 },
                { name: 'c', path: '/c', lastModified: 3 },
            ]);
            const s = fakeServer();
            registerCloudResourceTools(s, ctxFactory);

            const res = await s.call('list_dalive_sites', { org: 'acme', offset: 1, limit: 1 });
            expect(res).toEqual({
                org: 'acme',
                total: 3,
                offset: 1,
                limit: 1,
                sites: [{ name: 'b', lastModified: 2 }],
            });
        });

        it('maps an ORG_MISMATCH error to a typed non-retryable result', async () => {
            mockListOrgSites.mockRejectedValueOnce(
                new AdobeOrgMismatchError()
            );
            const s = fakeServer();
            registerCloudResourceTools(s, ctxFactory);
            expect(await s.call('list_dalive_sites', { org: 'acme' })).toMatchObject({
                error_type: 'ORG_MISMATCH',
                non_retryable: true,
            });
        });

        it('runs the DA.live listing under the stored session org context', async () => {
            mockListOrgSites.mockResolvedValueOnce([]);
            const s = fakeServer();
            registerCloudResourceTools(s, ctxFactory);
            await s.call('list_dalive_sites', { org: 'acme' });
            expect(runWithAdobeTarget).toHaveBeenCalled();
        });
    });

    describe('cleanup_dalive_site', () => {
        it('requires org and site', async () => {
            const s = fakeServer();
            registerCloudResourceTools(s, ctxFactory);
            expect(await s.call('cleanup_dalive_site', { org: 'acme', site: '' })).toMatchObject({
                error: expect.stringMatching(/org and site are required/),
            });
        });

        it('refuses without confirm + confirmName echo (irreversible) and never calls the service', async () => {
            const s = fakeServer();
            registerCloudResourceTools(s, ctxFactory);
            const res = await s.call('cleanup_dalive_site', { org: 'acme', site: 'shop' });
            expect(res).toMatchObject({ irreversible: true });
            expect(res.error).toMatch(/confirmName:"acme\/shop"/);
            expect(mockDeleteAllSiteContent).not.toHaveBeenCalled();
        });

        it('refuses when confirmName does not echo org/site exactly', async () => {
            const s = fakeServer();
            registerCloudResourceTools(s, ctxFactory);
            const res = await s.call('cleanup_dalive_site', {
                org: 'acme',
                site: 'shop',
                confirm: true,
                confirmName: 'acme/WRONG',
            });
            expect(res).toMatchObject({ irreversible: true });
            expect(mockDeleteAllSiteContent).not.toHaveBeenCalled();
        });

        it('hands off to the DA.live sign-in when the strict gate passes but there is no DA.live token', async () => {
            mockDaLiveAuth.getAccessToken.mockResolvedValue(null);
            const s = fakeServer();
            registerCloudResourceTools(s, ctxFactory);
            const res = await s.call('cleanup_dalive_site', {
                org: 'acme',
                site: 'shop',
                confirm: true,
                confirmName: 'acme/shop',
            });
            expect(res).toMatchObject({ needsAuth: 'dalive' });
            expect(mockDeleteAllSiteContent).not.toHaveBeenCalled();
        });

        it('deletes site content when confirm + confirmName echo exactly', async () => {
            mockDeleteAllSiteContent.mockResolvedValueOnce({ success: true, deletedCount: 7 });
            const s = fakeServer();
            registerCloudResourceTools(s, ctxFactory);
            const res = await s.call('cleanup_dalive_site', {
                org: 'acme',
                site: 'shop',
                confirm: true,
                confirmName: 'acme/shop',
            });
            // Without a repo the pages stay live, and the answer says so rather
            // than reading as a finished teardown (AI-9).
            expect(res).toEqual({
                deleted: true,
                site: 'acme/shop',
                deletedCount: 7,
                stillPublished: true,
                publishState: 'unknown',
                publishSummary: expect.stringContaining('No GitHub repository'),
                note: expect.stringContaining('githubRepo'),
            });
            // The teardown hands over a count callback for the line under its step.
            expect(mockDeleteAllSiteContent).toHaveBeenCalledWith('acme', 'shop', expect.any(Function));
        });

        it('maps an ORG_MISMATCH error to a typed non-retryable result', async () => {
            mockDeleteAllSiteContent.mockRejectedValueOnce(
                new AdobeOrgMismatchError()
            );
            const s = fakeServer();
            registerCloudResourceTools(s, ctxFactory);
            const res = await s.call('cleanup_dalive_site', {
                org: 'acme',
                site: 'shop',
                confirm: true,
                confirmName: 'acme/shop',
            });
            expect(res).toMatchObject({ error_type: 'ORG_MISMATCH', non_retryable: true });
        });

        it('runs the DA.live cleanup under the stored session org context', async () => {
            mockDeleteAllSiteContent.mockResolvedValueOnce({ success: true, deletedCount: 0 });
            const s = fakeServer();
            registerCloudResourceTools(s, ctxFactory);
            await s.call('cleanup_dalive_site', {
                org: 'acme',
                site: 'shop',
                confirm: true,
                confirmName: 'acme/shop',
            });
            expect(runWithAdobeTarget).toHaveBeenCalled();
        });
    });
});

// ─── response-size ceilings (phase 2 audit) ──────────────────────────────────
//
// Driven with an oversized payload: 400 repos, 400 sites. Both tools page, and
// the ceiling is what proves the paging is doing the work rather than the
// fixture being small.
describe('response-size ceilings', () => {
    it('list_github_repos — 400 repos', async () => {
        const s = fakeServer();
        getGitHubServicesMock.mockReturnValue({
            tokenService: { validateToken: jest.fn(async () => ({ valid: true })) },
            repoOperations: {
                listUserRepositories: jest.fn(async () =>
                    Array.from({ length: 400 }, (_, i) => ({
                        fullName: `owner-name/repository-number-${i}`,
                        isPrivate: false,
                        updatedAt: '2026-08-16T18:05:45Z',
                    }))
                ),
            },
        });
        registerCloudResourceTools(s, ctxFactory);

        expectWithinCeiling(
            'list_github_repos',
            JSON.stringify(await s.call('list_github_repos', {}))
        );
    });

    it.each([
        ['delete_github_repo', {}],
        ['cleanup_dalive_site', {}],
    ])('%s — its refusal stays tiny', async (tool, args) => {
        const s = fakeServer();
        registerCloudResourceTools(s, ctxFactory);
        expectWithinCeiling(tool, JSON.stringify(await s.call(tool, args)));
    });
});

describe('DA.live operations — which sign-in they are built on', () => {
    it('builds on the DA.live session, without consulting the IMS token', async () => {
        mockDaLiveAuth.getAccessToken.mockResolvedValue('fake-dalive-token-not-a-secret');
        mockListOrgSites.mockResolvedValue([]);
        const s = fakeServer();
        registerCloudResourceTools(s, ctxFactory);

        await s.call('list_dalive_sites', { org: 'acme' });

        const provider = (DaLiveOrgOperations as jest.Mock).mock.calls.at(-1)?.[0] as { getAccessToken(): Promise<string | null> };
        await expect(provider.getAccessToken()).resolves.toBe('fake-dalive-token-not-a-secret');
        expect(mockInspectToken).not.toHaveBeenCalled();
    });

    // PL-104 fix 7: the IMS token listed zero sites and was refused (measured 2026-09-12),
    // and Helix refused it on a delete that DA.live then went through with (2026-10-25).
    it.each(['list_dalive_sites', 'cleanup_dalive_site'])(
        '%s never falls back to a valid Adobe IMS token when there is no DA.live session',
        async (tool) => {
            mockDaLiveAuth.getAccessToken.mockResolvedValue(null);
            mockInspectToken.mockResolvedValue({ valid: true, expiresIn: 60, token: 'fake-ims-token-not-a-secret' });
            const s = fakeServer();
            registerCloudResourceTools(s, ctxFactory);

            const res = await s.call(tool, { org: 'acme', site: 'shop', confirm: true, confirmName: 'acme/shop' });

            expect(res).toMatchObject({ needsAuth: 'dalive' });
            expect(DaLiveOrgOperations).not.toHaveBeenCalled();
            expect(mockDeleteAllSiteContent).not.toHaveBeenCalled();
        },
    );
});
