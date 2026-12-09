/**
 * Can the GitHub sign-in write to the storefront, and the words when it cannot (EDS-129).
 *
 * A template update used to clone, back up, fetch and patch, then fail at the push with
 * only "Could not push the update to GitHub." These pin the check that runs before the
 * clone and the reading of git's own refusal, both ending in the same plain words.
 */

import {
    cannotWriteSaid,
    pushRefusedReason,
    readPushRefusal,
    writeAccessRefusal,
} from '@/features/updates/services/githubWriteAccess';
import { createMockLogger } from '../../../helpers/loggerFake';

const WAYS_OUT = 'Sign in to GitHub in VS Code as an account that can write to it, or give';

describe('cannotWriteSaid', () => {
    it('names the signed-in account, the repository and both ways out', () => {
        expect(cannotWriteSaid({ account: 'pat-demo', repo: 'org-e/tailspin' })).toBe(
            'GitHub is signed in as pat-demo, which cannot write to org-e/tailspin. ' +
                `${WAYS_OUT} pat-demo write access to org-e/tailspin on github.com. ` +
                'Nothing was changed.'
        );
    });

    it('still says what to do when the account is not known', () => {
        const said = cannotWriteSaid({ repo: 'org-e/tailspin' });
        expect(said).toContain('cannot write to org-e/tailspin');
        expect(said).toContain(WAYS_OUT);
        expect(said).toContain('Nothing was changed.');
    });
});

describe('pushRefusedReason', () => {
    it('is one clause, for the line that reads "the update was not finished: …"', () => {
        expect(pushRefusedReason({ account: 'pat-demo', repo: 'org-e/tailspin' })).toBe(
            'GitHub refused the push because pat-demo cannot write to org-e/tailspin; sign in to ' +
                'GitHub in VS Code as an account that can, or give pat-demo write access on github.com'
        );
    });
});

describe('readPushRefusal', () => {
    it("reads the repository and account from git's permission refusal", () => {
        const stderr =
            'remote: Permission to org-e/tailspin.git denied to pat-demo.\n' +
            "fatal: unable to access 'https://github.com/org-e/tailspin.git/': " +
            'The requested URL returned error: 403\n';
        expect(readPushRefusal(stderr)).toEqual({ account: 'pat-demo', repo: 'org-e/tailspin' });
    });

    it('leaves a bare 403 alone: single sign-on answers 403 to an account that can write', () => {
        const stderr =
            "fatal: unable to access 'https://github.com/x/y.git/': " +
            'The requested URL returned error: 403';
        expect(readPushRefusal(stderr)).toBeUndefined();
    });

    it('leaves any other push failure alone', () => {
        expect(
            readPushRefusal('remote: error: GH006: Protected branch update failed')
        ).toBeUndefined();
        expect(readPushRefusal('fatal: unable to access: Could not resolve host')).toBeUndefined();
    });
});

describe('writeAccessRefusal', () => {
    function access(check: unknown, login?: string) {
        const checkRepositoryAccess = jest.fn().mockResolvedValue(check);
        const validateToken = jest
            .fn()
            .mockResolvedValue(login ? { valid: true, user: { login } } : { valid: false });
        return {
            github: { repoOperations: { checkRepositoryAccess }, tokenService: { validateToken } },
            checkRepositoryAccess,
            validateToken,
        };
    }

    it('says nothing when the sign-in can write', async () => {
        const { github, checkRepositoryAccess, validateToken } = access({ hasAccess: true });

        await expect(
            writeAccessRefusal(github, 'org-e', 'tailspin', createMockLogger())
        ).resolves.toBeUndefined();
        expect(checkRepositoryAccess).toHaveBeenCalledWith('org-e', 'tailspin');
        expect(validateToken).not.toHaveBeenCalled();
    });

    it('refuses with the account when the sign-in cannot write', async () => {
        const { github, validateToken } = access(
            { hasAccess: false, denial: 'no-write', error: 'x' },
            'pat-demo'
        );

        const said = await writeAccessRefusal(github, 'org-e', 'tailspin', createMockLogger());

        expect(said).toBe(cannotWriteSaid({ account: 'pat-demo', repo: 'org-e/tailspin' }));
        // A reader: asking who is signed in must not sign anyone out.
        expect(validateToken).toHaveBeenCalledWith({ clearInvalid: false });
    });

    it("stops with the organization's own single sign-on explanation", async () => {
        const sso = 'org-e requires single sign-on. Authorize this sign-in for it on github.com.';
        const { github, validateToken } = access({
            hasAccess: false,
            denial: 'org-refusal',
            error: sso,
        });

        await expect(
            writeAccessRefusal(github, 'org-e', 'tailspin', createMockLogger())
        ).resolves.toBe(sso);
        expect(validateToken).not.toHaveBeenCalled();
    });

    it.each([
        // Gone, or brand new and not visible yet: the clone says so in its own words.
        ['not-found'],
        // A 403 on the read can be a rate limit: the push still decides.
        ['refused'],
        // No permissions shown, as for a token that is not a person's: the push decides.
        ['unknown'],
    ])('lets the update go on when the answer is %s', async (denial) => {
        const { github } = access({ hasAccess: false, denial, error: 'x' }, 'pat-demo');

        await expect(
            writeAccessRefusal(github, 'org-e', 'tailspin', createMockLogger())
        ).resolves.toBeUndefined();
    });

    it('lets the update go on, and logs, when the check could not run', async () => {
        const logger = createMockLogger();
        const { github, checkRepositoryAccess } = access({ hasAccess: true });
        checkRepositoryAccess.mockRejectedValue(new Error('gateway'));

        await expect(
            writeAccessRefusal(github, 'org-e', 'tailspin', logger)
        ).resolves.toBeUndefined();
        expect(logger.warn).toHaveBeenCalledTimes(1);
    });
});
