/**
 * A GitHub account a company manages (AI-87): told by its name before anything is made, and by
 * GitHub's refusal, which used to read as an expired sign-in.
 *
 * GitHub's words are the ones an SC met in beta.153: "Unauthorized: As an Enterprise Managed User,
 * you cannot access this content".
 */

import {
    createTokenService,
    GitHubRepoLifecycle,
    mockRequest,
} from './githubRepoLifecycle.testUtils';
import { outcomeOf } from '@/features/ai/server/agentOutcome';
import { asText } from '@/features/ai/server/mcpToolResult';
import { knownGitHubPlain } from '@/features/eds/services/errorFormatters';
import {
    companyManagedCode,
    companyManagedHandoff,
    isCompanyManagedLogin,
} from '@/features/eds/services/github/companyManagedAccount';
import { ErrorCode } from '@/types/errorCodes';
import { createMockLogger } from '../../../../helpers/loggerFake';

const REFUSAL = 'Unauthorized: As an Enterprise Managed User, you cannot access this content';

describe('isCompanyManagedLogin', () => {
    it.each([
        ['jdoe_acme', true],
        ['jdoe', false],
        // A name an SC picks can hold a hyphen, never an underscore.
        ['jdoe-acme', false],
        [undefined, false],
    ])('%s: %s', (login, managed) => {
        expect(isCompanyManagedLogin(login)).toBe(managed);
    });
});

describe("GitHub's refusal", () => {
    it('is not told as an expired sign-in, which would bring the same account back', () => {
        const said = knownGitHubPlain(new Error(REFUSAL));

        expect(said).toContain('your company manages');
        expect(said).not.toMatch(/expired|sign in again/i);
        // CONTROL: one that did expire still says so.
        expect(knownGitHubPlain(new Error('Bad credentials'))).toMatch(/expired/);
    });

    it('carries its own code, and no other failure does', () => {
        expect(companyManagedCode(new Error(REFUSAL))).toEqual({
            code: ErrorCode.GITHUB_ACCOUNT_MANAGED,
        });
        expect(companyManagedCode(new Error('Bad credentials'))).toStrictEqual({});
    });

    it.each([
        [
            'from a template',
            (ops: GitHubRepoLifecycle) => ops.createFromTemplate('adobe', 'tpl', 'site'),
        ],
        ['empty', (ops: GitHubRepoLifecycle) => ops.createEmptyRepository('site')],
    ])(
        'names the account when a repository is created %s, and keeps the raw words',
        async (_, create) => {
            mockRequest.mockRejectedValue(Object.assign(new Error(REFUSAL), { status: 403 }));
            const tokens = Object.assign(createTokenService(), {
                validateToken: jest
                    .fn()
                    .mockResolvedValue({ valid: true, user: { login: 'jdoe_acme' } }),
            });

            const thrown = await create(new GitHubRepoLifecycle(tokens, createMockLogger())).catch(
                (e: unknown) => e
            );

            expect(thrown).toMatchObject({
                plain: expect.stringContaining('signed in to GitHub as jdoe_acme'),
                message: REFUSAL,
            });
            // The code is read from the words, so it survives each door the failure passes through.
            expect(companyManagedCode(thrown)).toEqual({ code: ErrorCode.GITHUB_ACCOUNT_MANAGED });
            // Reading who it is must not sign anyone out.
            expect(tokens.validateToken).toHaveBeenCalledWith({ clearInvalid: false });
        }
    );
});

it('sends the agent to the switch, not to another sign-in', () => {
    const answer = companyManagedHandoff('jdoe_acme');

    expect(answer).toMatchObject({
        needsAuth: 'github',
        enterpriseManaged: true,
        login: 'jdoe_acme',
    });
    expect(answer.next).toContain('switchAccount:true');
    // What VS Code tells the SC: not "Sign in to GitHub", which they are.
    expect(outcomeOf(asText(answer))).toEqual({ kind: 'needsUser', text: 'Switch to your personal GitHub account' });
});
