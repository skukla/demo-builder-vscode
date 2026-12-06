/**
 * GitHubRepoLifecycle — an ORGANIZATION's refusals reach the SC in words that say
 * what to do (EDS-17), instead of "missing delete_repo scope" or a bare 403. The
 * wording itself is pinned in githubOrgRefusal.test.ts; this suite pins that the
 * create and delete 403 branches consult it, and that an ordinary 403 on delete
 * still blames the scope. Those tests moved from githubRepoOperations-orgRefusals.test.ts
 * with the code on 2026-10-08 (EDS-8). The company-managed account's refusal (AI-87) was
 * added here later.
 */

import { createTokenService, GitHubRepoLifecycle, mockRequest } from './githubRepoLifecycle.testUtils';
import { createMockLogger } from '../../../../helpers/loggerFake';
import type { GitHubTokenService } from '@/features/eds/services/github/githubTokenService';
import type { GitHubTokenValidation } from '@/features/eds/services/types';

const SAML = 'Resource protected by organization SAML enforcement. You must grant your OAuth token access to this organization.';
const CREATE = 'You need admin access to the organization before adding a repository to it.';

function refusal(message: string, headers: Record<string, string> = {}) {
    return Object.assign(new Error(message), { status: 403, response: { headers, data: { message } } });
}

describe('GitHubRepoLifecycle — organization refusals', () => {
    let logger: ReturnType<typeof createMockLogger>;
    const build = () => new GitHubRepoLifecycle(createTokenService(), logger);

    beforeEach(() => {
        jest.clearAllMocks();
        logger = createMockLogger();
    });

    it('deleteRepository names single sign-on instead of blaming the delete_repo scope', async () => {
        mockRequest.mockRejectedValue(refusal(SAML));
        await expect(build().deleteRepository('acme', 'site')).rejects.toThrow(/single sign-on/);
    });

    it('createFromTemplate in an org the SC cannot create in says what to ask an owner for', async () => {
        mockRequest.mockRejectedValue(refusal(CREATE));
        await expect(build().createFromTemplate('adobe', 'tpl', 'site', false, 'acme')).rejects.toThrow(
            /Ask an owner of acme to create an empty repository/,
        );
    });

    it('createEmptyRepository in an org the SC cannot create in says the same', async () => {
        mockRequest.mockRejectedValue(refusal(CREATE));
        await expect(build().createEmptyRepository('site', false, 'acme')).rejects.toThrow(
            /Ask an owner of acme to create an empty repository/,
        );
    });

    it('an ordinary 403 keeps the message it always had, and tells the SC to sign in again', async () => {
        mockRequest.mockRejectedValue(refusal('Must have admin rights to Repository.'));
        const failure = build().deleteRepository('acme', 'site');
        await expect(failure).rejects.toThrow('delete_repo scope');
        await expect(failure).rejects.toMatchObject({
            plain: "Your GitHub sign-in isn't allowed to delete repositories. Sign in to GitHub again and allow it.",
        });
    });
});

/**
 * A company-managed account's refusal (AI-87) names the account and says to switch, on both create
 * paths. The account is read with `clearInvalid: false`: the token is fine, only the account is
 * wrong, so reading it must not sign the SC out.
 */
describe('GitHubRepoLifecycle — company-managed account refusals', () => {
    const MANAGED = 'As an Enterprise Managed User, you cannot access this content';

    function managedTokens(user: GitHubTokenValidation['user']) {
        const validateToken = jest.fn().mockResolvedValue({ valid: true, user });
        const tokens = { getToken: jest.fn().mockResolvedValue({ token: 'ghp_test' }), validateToken };
        return { tokens: tokens as unknown as GitHubTokenService, validateToken };
    }

    beforeEach(() => {
        jest.clearAllMocks();
    });

    it('createFromTemplate names the managed account and keeps its sign-in', async () => {
        const { tokens, validateToken } = managedTokens({
            login: 'sam_acme',
            email: null,
            name: null,
            avatarUrl: null,
        });
        mockRequest.mockRejectedValue(new Error(MANAGED));

        const failure = new GitHubRepoLifecycle(tokens, createMockLogger()).createFromTemplate(
            'adobe',
            'tpl',
            'site',
        );

        await expect(failure).rejects.toMatchObject({
            plain: expect.stringContaining("You're signed in to GitHub as sam_acme, an account your company manages."),
        });
        expect(validateToken).toHaveBeenCalledWith({ clearInvalid: false });
    });

    it('createEmptyRepository says the same when GitHub does not say which account it is', async () => {
        const { tokens } = managedTokens(undefined);
        mockRequest.mockRejectedValue(new Error(MANAGED));

        await expect(
            new GitHubRepoLifecycle(tokens, createMockLogger()).createEmptyRepository('site'),
        ).rejects.toMatchObject({
            plain: expect.stringContaining("You're signed in to GitHub with an account your company manages."),
        });
    });
});
