/**
 * What another GitHub account's sign-in changes in the wizard (AI-87): the old account's own name
 * as the DA.live namespace sent the work that went on to the old account's name.
 */

import { afterAccountSwitch } from '@/features/eds/ui/helpers/switchedGitHubAccount';
import type { EDSConfig } from '@/types/webview';

const user = { login: 'personal', email: null, name: null, avatarUrl: null };

const config = (overrides: Partial<EDSConfig>): EDSConfig => ({
    accsHost: '',
    storeViewCode: '',
    customerGroup: '',
    repoName: 'my-store',
    daLiveOrg: 'jdoe_acme',
    daLiveSite: 'my-store',
    repoMode: 'new',
    ...overrides,
});

describe('afterAccountSwitch', () => {
    it.each<[string, Partial<EDSConfig>, string | undefined, string]>([
        ["follows the account when it was the old account's own", {}, 'jdoe_acme', 'personal'],
        ['keeps an organization the SC chose', { daLiveOrg: 'team' }, 'jdoe_acme', 'team'],
        ['keeps the one of a repository that already exists', { repoMode: 'existing' }, 'jdoe_acme', 'jdoe_acme'],
        ['stays empty on a first sign-in', { daLiveOrg: '' }, undefined, ''],
    ])('the DA.live namespace %s', (_, overrides, previous, expected) => {
        expect(afterAccountSwitch(config(overrides), previous, user).edsConfig?.daLiveOrg).toBe(expected);
    });

    it("drops the old account's repositories and holds the new account", () => {
        const next = afterAccountSwitch(config({}), 'jdoe_acme', user);

        expect(next).toHaveProperty('githubReposCache', undefined);
        expect(next.edsConfig).toMatchObject({ repoName: 'my-store', githubAuth: { isAuthenticated: true, user } });
    });
});
