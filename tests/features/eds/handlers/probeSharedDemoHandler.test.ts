/**
 * probe-shared-demo handler: guards the names, hands the GitHub readers to the
 * probe, returns its answer (Pattern B).
 */

import { handleProbeSharedDemo } from '@/features/eds/handlers/probeSharedDemoHandler';
import { createMockExtensionContext } from '../../../helpers/extensionContextFake';
import { createMockHandlerContext } from '../../../helpers/handlerContextTestHelpers';
import { createMockLogger } from '../../../helpers/loggerFake';
import { createMockSecretStorage } from '../../../helpers/secretStorageFake';

const probe = jest.fn();
jest.mock('@/features/eds/services/storefront/sharedDemoProbe', () => ({
    probeSharedDemo: (...args: unknown[]) => probe(...args),
}));

const fileOperations = { getFileContent: jest.fn() };
const repoOperations = { getRepository: jest.fn() };
const tokenService = { validateToken: jest.fn(), getToken: jest.fn() };
const daAuth = {
    getAccessToken: jest.fn().mockResolvedValue('fake-test-token-not-a-secret'),
    getUserEmail: jest.fn().mockResolvedValue('sc@example.com'),
};
jest.mock('@/features/eds/handlers/edsHelpers', () => ({
    getGitHubServices: () => ({ fileOperations, repoOperations, tokenService }),
    getDaLiveAuthService: () => daAuth,
}));
const accessProbe = jest.fn();
jest.mock('@/features/eds/services/daLive/authoredContentAccess', () => ({
    ...jest.requireActual('@/features/eds/services/daLive/authoredContentAccess'),
    probeAuthoredContentAccess: (...args: unknown[]) => accessProbe(...args),
}));
const adopt = jest.fn();
jest.mock('@/features/eds/handlers/edsGitHubHandlers', () => ({
    adoptExistingGitHubSession: (...args: unknown[]) => adopt(...args),
}));

const READ = {
    outcome: 'read',
    fullName: 'robin/isle5-demo',
    defaultBranch: 'main',
    isTemplate: false,
    kind: 'eds',
    contentPublished: { indexFound: false },
    b2b: 'unknown',
    overrides: [],
    warnings: [],
};

function ctx() {
    return createMockHandlerContext({
        logger: createMockLogger(),
        context: createMockExtensionContext({ secrets: createMockSecretStorage().secrets }),
        sendMessage: jest.fn(),
    });
}

describe('handleProbeSharedDemo', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        tokenService.validateToken.mockResolvedValue({ valid: true, user: { login: 'steve' } });
        tokenService.getToken.mockResolvedValue({ token: 'fake-test-token-not-a-secret' });
        repoOperations.getRepository.mockRejectedValue(new Error('Repository not found'));
    });

    it('adopts the GitHub session VS Code holds when no token is stored', async () => {
        tokenService.getToken.mockResolvedValue(undefined);
        adopt.mockResolvedValueOnce({ account: { label: 'steve' } });
        probe.mockResolvedValue(READ);

        const adopted = await handleProbeSharedDemo(ctx(), { owner: 'robin', repo: 'isle5-demo' });

        expect(adopt).toHaveBeenCalledWith(tokenService);
        expect(adopted.success).toBe(true);
        // The signed-in readers, with the public ones behind them for a token
        // GitHub has stopped accepting.
        expect(probe).toHaveBeenCalledWith(
            expect.objectContaining({ fileOps: fileOperations, repoOps: repoOperations, publicReaders: expect.anything() }),
            'robin',
            'isle5-demo',
            expect.anything(),
        );
    });

    it('reads PUBLICLY when there is no sign-in at all, rather than refusing', async () => {
        // A public repository needs no credential and this probe only reads;
        // refusing here is what stopped an SC importing a colleague's public
        // storefront (2026-09-17).
        tokenService.getToken.mockResolvedValue(undefined);
        adopt.mockResolvedValue(undefined);
        probe.mockResolvedValue(READ);

        const result = await handleProbeSharedDemo(ctx(), { owner: 'robin', repo: 'isle5-demo' });

        expect(result).toEqual({ success: true, result: READ });
        const deps = probe.mock.calls.at(-1)![0] as Record<string, unknown>;
        expect(deps.fileOps).not.toBe(fileOperations);
        expect(deps.repoOps).not.toBe(repoOperations);
        expect(deps.publicReaders).toBeUndefined();
    });

    it('answers the read as the probe gave it, with no other GitHub call', async () => {
        probe.mockResolvedValue(READ);

        const result = await handleProbeSharedDemo(ctx(), { owner: 'robin', repo: 'isle5-demo' });

        expect(result).toEqual({ success: true, result: READ });
        expect(repoOperations.getRepository).not.toHaveBeenCalled();
        expect(tokenService.validateToken).not.toHaveBeenCalled();
    });

    it('returns the probe result for a well-formed request', async () => {
        probe.mockResolvedValue({ outcome: 'unreadable', reason: 'nope' });

        const result = await handleProbeSharedDemo(ctx(), { owner: 'robin', repo: 'isle5-demo' });

        expect(result).toEqual({ success: true, result: { outcome: 'unreadable', reason: 'nope' } });
        expect(probe).toHaveBeenCalledWith(
            expect.objectContaining({ fileOps: fileOperations, repoOps: repoOperations }),
            'robin',
            'isle5-demo',
            expect.anything(),
        );
    });

    it('refuses a request without both names', async () => {
        const result = await handleProbeSharedDemo(ctx(), { owner: 'robin' });

        expect(result).toEqual({
            success: false,
            error: 'Name the repository by its owner and name.',
            agentDetail: 'owner and repo are required',
        });
        expect(probe).not.toHaveBeenCalled();
    });

    it('refuses names outside the safe charset before anything reaches GitHub', async () => {
        const result = await handleProbeSharedDemo(ctx(), { owner: 'robin', repo: 'x;rm -rf' });

        expect(result).toEqual({ success: false, error: expect.stringMatching(/Invalid GitHub repo/) });
        expect(probe).not.toHaveBeenCalled();
    });
});

describe('handleProbeSharedDemo — a link instead of owner and repo', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        tokenService.validateToken.mockResolvedValue({ valid: true, user: { login: 'steve' } });
        tokenService.getToken.mockResolvedValue({ token: 'fake-test-token-not-a-secret' });
        repoOperations.getRepository.mockRejectedValue(new Error('Repository not found'));
        probe.mockResolvedValue(READ);
    });

    it('reads a GitHub link and a site address to the repository', async () => {
        await handleProbeSharedDemo(ctx(), { link: 'https://github.com/robin/isle5-demo' });
        expect(probe).toHaveBeenLastCalledWith(expect.anything(), 'robin', 'isle5-demo', expect.anything());

        await handleProbeSharedDemo(ctx(), { link: 'https://main--isle5-demo--robin.aem.live' });
        expect(probe).toHaveBeenLastCalledWith(expect.anything(), 'robin', 'isle5-demo', expect.anything());
    });

    it('lets owner and repo win over a link, and refuses a link it cannot read', async () => {
        await handleProbeSharedDemo(ctx(), { owner: 'bob', repo: 'shop', link: 'https://github.com/robin/isle5-demo' });
        expect(probe).toHaveBeenLastCalledWith(expect.anything(), 'bob', 'shop', expect.anything());

        const result = await handleProbeSharedDemo(ctx(), { link: 'not a link' });
        expect(result).toEqual({ success: false, error: 'The link is not a GitHub link or a demo site address' });
    });
});

describe('handleProbeSharedDemo — can the SC read the authored DA.live site? (EDS-22)', () => {
    const WITH_SITE = { ...READ, contentSource: { org: 'org-e', site: 'tailspin', indexPath: '/query-index.json' } };

    beforeEach(() => {
        jest.clearAllMocks();
        tokenService.getToken.mockResolvedValue({ token: 'fake-test-token-not-a-secret' });
    });

    it('asks about the content site the repository mounts, with the SC\'s DA.live sign-in', async () => {
        probe.mockResolvedValue(WITH_SITE);
        accessProbe.mockResolvedValue({ level: 'authored' });

        const response = await handleProbeSharedDemo(ctx(), { owner: 'org-e', repo: 'tailspin' });

        expect(accessProbe).toHaveBeenCalledTimes(1);
        const [target, deps] = accessProbe.mock.calls[0];
        expect(target).toEqual({ org: 'org-e', site: 'tailspin' });
        await deps.getAccessToken();
        expect(daAuth.getAccessToken).toHaveBeenCalled();
        expect(response.result).toEqual({ ...WITH_SITE, contentAccess: { level: 'authored' } });
    });

    it('when only published pages are readable, says who must grant what', async () => {
        probe.mockResolvedValue(WITH_SITE);
        accessProbe.mockResolvedValue({ level: 'published-only', reader: 'sc@example.com' });

        const response = await handleProbeSharedDemo(ctx(), { owner: 'org-e', repo: 'tailspin' });

        const read = response.result as typeof WITH_SITE & { contentAccess: unknown; warnings: string[] };
        expect(read.contentAccess).toEqual({ level: 'published-only', reader: 'sc@example.com' });
        expect(read.warnings).toEqual([
            expect.stringContaining('ask the owner of org-e on DA.live to let sc@example.com read tailspin'),
        ]);
    });

    it('asks nothing when the repository mounts no content site', async () => {
        probe.mockResolvedValue(READ);

        const response = await handleProbeSharedDemo(ctx(), { owner: 'robin', repo: 'isle5-demo' });

        expect(accessProbe).not.toHaveBeenCalled();
        expect(response.result).toEqual(READ);
    });
});
