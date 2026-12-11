/**
 * The GitHub handlers.
 *
 * create-github-repo: the wizard's pre-create button. For an added demo it asks for the source
 * check; for a shipped brand it does not.
 *
 * The failure words (PL-124 slice 2b): each handler that reaches GitHub answers a known GitHub
 * failure with the GitHub translator's plain sentence, not GitHub's own words. A failure nothing
 * knows still passes its message through, as before, until slice 5 (the control).
 */

import * as vscode from 'vscode';
import {
    handleCheckGitHubAuth,
    handleCreateGitHubRepo,
    handleGetGitHubRepos,
    handleGitHubChangeAccount,
    handleGitHubOAuth,
} from '@/features/eds/handlers/edsGitHubHandlers';
import { createRepoFromSource } from '@/features/eds/handlers/storefrontSetup/storefrontSetupPhase1';
import type { HandlerContext, HandlerResponse } from '@/types/handlers';
import { createMockExtensionContext } from '../../../helpers/extensionContextFake';
import { createMockHandlerContext } from '../../../helpers/handlerContextTestHelpers';
import { createMockLogger } from '../../../helpers/loggerFake';
import { createMockSecretStorage } from '../../../helpers/secretStorageFake';
import { plain, PlainError } from '@/core/utils/plainText';

// Own vscode mock: the doors sign in through authentication.getSession, which the shared mock lacks.
jest.mock('vscode', () => ({
    authentication: { getSession: jest.fn() },
    window: { setStatusBarMessage: jest.fn() },
}));
jest.mock('@/features/eds/handlers/storefrontSetup/storefrontSetupPhase1', () => ({
    createRepoFromSource: jest.fn(),
}));
const tokenService = {
    getToken: jest.fn(),
    validateToken: jest.fn(),
    storeToken: jest.fn(),
    clearToken: jest.fn(),
    getUserOrgs: jest.fn(),
};
const repoOperations = { listUserRepositories: jest.fn() };
const repoLifecycle = { waitForContent: jest.fn() };
jest.mock('@/features/eds/handlers/edsHelpers', () => ({
    getGitHubServices: () => ({ tokenService, repoOperations, repoLifecycle }),
}));
// The create door builds the shared template reset, which runs git through the executor.
jest.mock('@/core/di/serviceLocator', () => ({
    ServiceLocator: { getCommandExecutor: () => ({ execute: jest.fn() }) },
}));

const EXPIRED = 'Your GitHub session has expired. Please sign in again to continue.';
const getSession = vscode.authentication.getSession as jest.Mock;
const mockCreate = createRepoFromSource as jest.Mock;
const services = {
    repoOps: repoOperations,
    repoLifecycle,
    templateSync: expect.objectContaining({ resetRepository: expect.any(Function) }),
};

function ctx(): HandlerContext {
    return createMockHandlerContext({
        logger: createMockLogger(),
        context: createMockExtensionContext({ secrets: createMockSecretStorage().secrets }),
        sendMessage: jest.fn(),
    });
}

describe('handleCreateGitHubRepo', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        repoLifecycle.waitForContent.mockResolvedValue(true);
        mockCreate.mockResolvedValue({
            fullName: 'steve/new-demo',
            name: 'new-demo',
            htmlUrl: 'https://github.com/steve/new-demo',
        });
    });

    it('passes the added-demo flag through, so the source is checked before generating', async () => {
        const result = await handleCreateGitHubRepo(ctx(), {
            repoName: 'new-demo',
            templateOwner: 'robin',
            templateRepo: 'isle5-demo',
            fromAddedDemo: true,
        });
        expect(mockCreate).toHaveBeenCalledWith(
            services,
            { newRepoName: 'new-demo', isPrivate: false, fromAddedDemo: true },
            'robin',
            'isle5-demo',
            expect.anything(),
        );
        expect(repoLifecycle.waitForContent).toHaveBeenCalledWith('steve', 'new-demo');
        expect(result).toEqual({
            success: true,
            data: {
                owner: 'steve',
                name: 'new-demo',
                url: 'https://github.com/steve/new-demo',
                fullName: 'steve/new-demo',
            },
        });
    });

    it('takes the plain template path for a shipped brand', async () => {
        await handleCreateGitHubRepo(ctx(), {
            repoName: 'new-demo',
            templateOwner: 'adobe-commerce',
            templateRepo: 'boilerplate-b2b-template',
        });
        expect(mockCreate).toHaveBeenCalledWith(
            services,
            expect.objectContaining({ fromAddedDemo: false }),
            'adobe-commerce',
            'boilerplate-b2b-template',
            expect.anything(),
        );
    });
});

/** Each door, with the one GitHub call that will fail under it, and what that door says when it does. */
const doors: Array<[string, (failure: Error) => void, (c: HandlerContext) => Promise<HandlerResponse>, string]> = [
    [
        'check auth',
        (failure) => tokenService.getToken.mockRejectedValue(failure),
        handleCheckGitHubAuth,
        "Couldn't check the GitHub sign-in.",
    ],
    ['OAuth', (failure) => getSession.mockRejectedValue(failure), handleGitHubOAuth, "Couldn't sign in to GitHub."],
    [
        'change account',
        (failure) => tokenService.clearToken.mockRejectedValue(failure),
        handleGitHubChangeAccount,
        "Couldn't change the GitHub account.",
    ],
    [
        'create repo',
        (failure) => mockCreate.mockRejectedValue(failure),
        (c) => handleCreateGitHubRepo(c, { repoName: 'new-demo', templateOwner: 'acme', templateRepo: 'tpl' }),
        "The repository new-demo couldn't be created.",
    ],
];

describe('a GitHub door that fails', () => {
    it.each(doors)('%s: says an expired session in plain words', async (_door, failWith, open) => {
        failWith(new Error('Bad credentials'));

        const result = await open(ctx());

        expect(result).toMatchObject({ success: false, error: EXPIRED });
    });

    it.each(doors)('%s: CONTROL, a failure nothing knows says what was not done, raw words aside', async (_door, failWith, open, notDone) => {
        failWith(new Error('something odd happened'));

        const result = await open(ctx());

        expect(result).toMatchObject({ success: false, error: notDone, agentDetail: 'something odd happened' });
    });

    it('check auth: the screen is told the same plain sentence', async () => {
        const c = ctx();
        tokenService.getToken.mockRejectedValue(new Error('Bad credentials'));

        await handleCheckGitHubAuth(c);

        expect(c.sendMessage).toHaveBeenCalledWith('github-auth-status', expect.objectContaining({ error: EXPIRED }));
    });
});

// The repository list's service always throws a PlainError (githubRepoOperations.ts), so these
// fakes throw what it throws: its sentence, with GitHub's own words as the raw text behind it.
describe('the repository list door that fails', () => {
    it.each([
        ['a known cause says itself', new PlainError(plain(EXPIRED), 'Failed to list repositories: Bad credentials'), EXPIRED],
        [
            'an unknown cause says the generic line',
            new PlainError(plain('Failed to list repositories'), 'Failed to list repositories: something odd happened'),
            'Failed to list repositories',
        ],
    ])('%s, on the screen and in the answer', async (_case, thrown, said) => {
        const c = ctx();
        repoOperations.listUserRepositories.mockRejectedValue(thrown);

        const result = await handleGetGitHubRepos(c);

        expect(result).toMatchObject({ success: false, error: said });
        expect(c.sendMessage).toHaveBeenCalledWith('get-github-repos-error', expect.objectContaining({ error: said }));
    });

    // PL-106: read off GitHub's raw words, sent beside the plain ones.
    it.each([
        ['a timeout', 'Failed to list repositories: request timed out', true],
        ['a refusal', 'Failed to list repositories: Bad credentials', false],
    ])('says whether a retry can help %s', async (_case, raw, retryable) => {
        const c = ctx();
        repoOperations.listUserRepositories.mockRejectedValue(new PlainError(plain('Failed to list repositories'), raw));

        await handleGetGitHubRepos(c);

        expect(c.sendMessage).toHaveBeenCalledWith('get-github-repos-error', expect.objectContaining({ retryable }));
    });
});
