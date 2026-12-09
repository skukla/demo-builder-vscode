/**
 * A template update whose GitHub sign-in cannot write to the storefront (EDS-129).
 *
 * It used to clone, back up, fetch and patch, and only then learn at the push that
 * GitHub refused this account, saying "Could not push the update to GitHub." Now it
 * asks first and stops before any clone; and a push that is still refused says who.
 */

import {
    edsProject,
    failOn,
    gitCalls,
    mockCheckAccess,
    mockMkdtemp,
    mockValidateToken,
    pushed,
    resetFakes,
    service,
} from './templateSyncService.testUtils';
import type { BoilerplateBase } from '@/features/updates/services/boilerplateBase';
import { cannotWriteSaid } from '@/features/updates/services/githubWriteAccess';

const STOREFRONT = { githubRepo: 'org-e/tailspin' };
const SAID = cannotWriteSaid({ account: 'pat-demo', repo: 'org-e/tailspin' });

beforeEach(() => {
    resetFakes();
});

describe('before the clone', () => {
    it.each(['merge', 'reset'] as const)(
        'asks GitHub about the storefront repository (%s)',
        async (strategy) => {
            await service().syncWithTemplate(edsProject(STOREFRONT), { strategy });

            expect(mockCheckAccess).toHaveBeenCalledWith('org-e', 'tailspin');
            // CONTROL: with write access the update goes on to push.
            expect(pushed()).toBe(true);
        }
    );

    it.each(['merge', 'reset'] as const)(
        'stops, cloning nothing, when the sign-in cannot write (%s)',
        async (strategy) => {
            mockCheckAccess.mockResolvedValue({ hasAccess: false, denial: 'no-write', error: 'x' });

            const result = await service().syncWithTemplate(edsProject(STOREFRONT), { strategy });

            expect(gitCalls()).toStrictEqual([]);
            expect(mockMkdtemp).not.toHaveBeenCalled();
            expect(result).toMatchObject({ success: false, strategy, said: SAID, error: SAID });
            expect(mockValidateToken).toHaveBeenCalledWith({ clearInvalid: false });
        }
    );

    it('stops the Adobe boilerplate update the same way', async () => {
        mockCheckAccess.mockResolvedValue({ hasAccess: false, denial: 'no-write', error: 'x' });

        const base: BoilerplateBase = {
            template: { owner: 'adobe-commerce', repo: 'boilerplate-b2b-template' },
            commit: 'aaa1111',
            lkgSource: { owner: 'org-e', repo: 'patches', lkgFile: 'b2b/last-known-good' },
            found: 'first-commit',
        };

        const result = await service().syncBoilerplate(edsProject(STOREFRONT), {
            base,
            tested: 'ccc3333',
        });

        expect(gitCalls()).toStrictEqual([]);
        expect(result).toMatchObject({ success: false, said: SAID });
    });

    it("stops on an organization's single sign-on with its own explanation", async () => {
        const sso = 'org-e requires single sign-on. Authorize this sign-in for it on github.com.';
        mockCheckAccess.mockResolvedValue({ hasAccess: false, denial: 'org-refusal', error: sso });

        const result = await service().syncWithTemplate(edsProject(STOREFRONT), {
            strategy: 'reset',
        });

        expect(gitCalls()).toStrictEqual([]);
        expect(result).toMatchObject({ success: false, said: sso, error: sso });
    });

    it('goes on to the clone when the repository is not found, which says so itself', async () => {
        mockCheckAccess.mockResolvedValue({ hasAccess: false, denial: 'not-found', error: 'x' });

        await service().syncWithTemplate(edsProject(STOREFRONT), { strategy: 'reset' });

        expect(gitCalls()[0]).toMatch(/^git clone /);
    });
});

describe('a push that is still refused', () => {
    it("says who GitHub refused, read from git's own answer", async () => {
        failOn(
            /^git push/,
            'remote: Permission to org-e/tailspin.git denied to pat-demo.\n' +
                "fatal: unable to access 'https://github.com/org-e/tailspin.git/': The requested URL returned error: 403"
        );

        const result = await service().syncWithTemplate(edsProject(STOREFRONT), {
            strategy: 'reset',
        });

        expect(result).toMatchObject({ success: false, said: SAID, error: SAID });
    });

    it.each([
        ['a protected branch', 'remote: error: GH006: Protected branch update failed'],
        // Single sign-on answers 403 too, to an account that can write.
        [
            'a bare 403',
            "fatal: unable to access 'https://github.com/org-e/tailspin.git/': The requested URL returned error: 403",
        ],
    ])('keeps the plain push sentence for %s', async (_what, stderr) => {
        failOn(/^git push/, stderr);

        const result = await service().syncWithTemplate(edsProject(STOREFRONT), {
            strategy: 'reset',
        });

        expect(result.said).toBe('Could not push the update to GitHub.');
    });
});
