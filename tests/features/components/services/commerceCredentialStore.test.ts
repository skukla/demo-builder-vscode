/**
 * One place knows where a Commerce credential lives.
 *
 * Phase 1 of `.rptc/complete/component-secret-routing/` — a read that checks
 * SecretStorage and falls back to `componentConfigs`. Nothing writes to
 * SecretStorage yet, so in production every lookup misses and falls through.
 *
 * **That is exactly why the SecretStorage branch is tested directly here.** It is
 * unreachable in production until phase 2, which makes it the kind of code that
 * ships broken and is discovered by the migration that depends on it. These tests
 * are the only thing standing behind it until then.
 *
 * The other rule under test is both-halves-or-nothing. A project half-migrated —
 * id moved, secret not — must read as "no credential", never as a usable pair with
 * an empty secret, because the service answers a blank secret with a 401 that
 * looks like a bad credential rather than a missing one.
 */

import {
    commerceSecretKey,
    resolvePaasAdminPair,
} from '@/features/components/services/commerceCredentialStore';

const PROJECT_ID = '/Users/someone/projects/demo';
const FAKE_SECRET = 'fake-test-pw-not-a-secret';

/** A SecretStorage stand-in holding exactly what it is given. */
function secretStore(entries: Record<string, string> = {}) {
    return {
        get: jest.fn(async (key: string) => entries[key]),
    };
}

const FROM_CONFIG = 'secret-from-config';
const FROM_STORAGE = 'secret-from-storage';
const ADMIN_FROM_STORAGE = 'password-from-storage';
const BOTH_STORED = 'ssecret';

const accsConfigs = {
    'adobe-commerce-paas': {
        ADOBE_COMMERCE_ADMIN_USERNAME: 'id-from-config',
        ADOBE_COMMERCE_ADMIN_PASSWORD: FROM_CONFIG,
    },
};

const paasConfigs = {
    'adobe-commerce-paas': {
        ADOBE_COMMERCE_ADMIN_USERNAME: 'admin',
        ADOBE_COMMERCE_ADMIN_PASSWORD: FAKE_SECRET,
    },
};

describe('the key scheme', () => {
    it('is per-project and per-component, so two projects never collide', () => {
        const a = commerceSecretKey('/p/one', 'adobe-commerce-paas', 'ADOBE_COMMERCE_ADMIN_PASSWORD');
        const b = commerceSecretKey('/p/two', 'adobe-commerce-paas', 'ADOBE_COMMERCE_ADMIN_PASSWORD');

        expect(a).not.toBe(b);
    });

    it('does NOT share the App Builder namespace', () => {
        // Sharing it would silently reinterpret every already-stored App Builder
        // secret, whose middle segment is a component id from a different catalog.
        expect(commerceSecretKey('p', 'c', 'V')).not.toContain('appBuilderComponentSecret');
    });

    // The key is persisted: credentials already saved sit under exactly this string, so a
    // changed prefix or order would strand every one of them for existing projects.
    it('keeps the stored key byte for byte: prefix, project, component, variable', () => {
        expect(
            commerceSecretKey('/p/one', 'adobe-commerce-paas', 'ADOBE_COMMERCE_ADMIN_PASSWORD'),
        ).toBe('demoBuilder.componentSecret./p/one.adobe-commerce-paas.ADOBE_COMMERCE_ADMIN_PASSWORD');
    });
});

describe('falling back to componentConfigs (today, every read)', () => {
    it('reads the ACCS pair from config when SecretStorage is absent', async () => {
        const pair = await resolvePaasAdminPair({}, accsConfigs);

        expect(pair).toEqual({ username: 'id-from-config', password: FROM_CONFIG });
    });

    it('reads the PaaS pair from config when SecretStorage is absent', async () => {
        const pair = await resolvePaasAdminPair({}, paasConfigs);

        expect(pair).toEqual({ username: 'admin', password: FAKE_SECRET });
    });

    it('falls through when SecretStorage holds nothing — the state shipping today', async () => {
        const secrets = secretStore();

        const pair = await resolvePaasAdminPair({ secrets, projectId: PROJECT_ID }, accsConfigs);

        expect(secrets.get).toHaveBeenCalled(); // it really looked
        expect(pair).toEqual({ username: 'id-from-config', password: FROM_CONFIG });
    });

    it('never consults the store without a projectId — there would be no key', async () => {
        const secrets = secretStore();

        await resolvePaasAdminPair({ secrets }, accsConfigs);

        expect(secrets.get).not.toHaveBeenCalled();
    });
});

describe('SecretStorage wins (phase 2, unreachable in production today)', () => {
    it('prefers the stored ACCS secret over the config copy', async () => {
        const secrets = secretStore({
            [commerceSecretKey(PROJECT_ID, 'adobe-commerce-paas', 'ADOBE_COMMERCE_ADMIN_PASSWORD')]:
                'secret-from-storage',
        });

        const pair = await resolvePaasAdminPair({ secrets, projectId: PROJECT_ID }, accsConfigs);

        // The id still comes from config — a half-migrated project is the NORMAL
        // state during phase 2's write-through, not an edge case.
        expect(pair).toEqual({ username: 'id-from-config', password: FROM_STORAGE });
    });

    it('prefers the stored PaaS password over the config copy', async () => {
        const secrets = secretStore({
            [commerceSecretKey(PROJECT_ID, 'adobe-commerce-paas', 'ADOBE_COMMERCE_ADMIN_PASSWORD')]:
                'password-from-storage',
        });

        const pair = await resolvePaasAdminPair({ secrets, projectId: PROJECT_ID }, paasConfigs);

        expect(pair).toEqual({ username: 'admin', password: ADMIN_FROM_STORAGE });
    });

    it('resolves a pair that lives ENTIRELY in storage, with no config at all', async () => {
        // The end state phase 3 converges on. If this fails, the migration has
        // nowhere to land.
        const secrets = secretStore({
            [commerceSecretKey(PROJECT_ID, 'adobe-commerce-paas', 'ADOBE_COMMERCE_ADMIN_USERNAME')]: 'sid',
            [commerceSecretKey(PROJECT_ID, 'adobe-commerce-paas', 'ADOBE_COMMERCE_ADMIN_PASSWORD')]:
                'ssecret',
        });

        const pair = await resolvePaasAdminPair({ secrets, projectId: PROJECT_ID }, {});

        expect(pair).toEqual({ username: 'sid', password: BOTH_STORED });
    });
});

describe('both halves or nothing', () => {
    it('returns undefined when only the ACCS id is present', async () => {
        const pair = await resolvePaasAdminPair({}, {
            'adobe-commerce-paas': { ADOBE_COMMERCE_ADMIN_USERNAME: 'lonely' },
        });

        expect(pair).toBeUndefined();
    });

    it('returns undefined when only the PaaS username is present', async () => {
        const pair = await resolvePaasAdminPair({}, {
            'adobe-commerce-paas': { ADOBE_COMMERCE_ADMIN_USERNAME: 'admin' },
        });

        expect(pair).toBeUndefined();
    });

    it('returns undefined for a half-migrated project with a missing secret', async () => {
        // id in storage, secret nowhere. Reporting this as configured would send a
        // blank secret to the service, whose 401 reads as "wrong credential".
        const secrets = secretStore({
            [commerceSecretKey(PROJECT_ID, 'adobe-commerce-paas', 'ADOBE_COMMERCE_ADMIN_USERNAME')]: 'sid',
        });

        const pair = await resolvePaasAdminPair({ secrets, projectId: PROJECT_ID }, {});

        expect(pair).toBeUndefined();
    });

    it('treats an empty stored value as absent, not as a credential', async () => {
        const secrets = secretStore({
            [commerceSecretKey(PROJECT_ID, 'adobe-commerce-paas', 'ADOBE_COMMERCE_ADMIN_PASSWORD')]: '',
        });

        const pair = await resolvePaasAdminPair({ secrets, projectId: PROJECT_ID }, accsConfigs);

        // Empty falls through to config rather than winning as ''.
        expect(pair?.password).toBe('secret-from-config');
    });
});

describe('no credential anywhere', () => {
    it('returns undefined rather than a partial object', async () => {
        expect(await resolvePaasAdminPair({}, {})).toBeUndefined();
        expect(await resolvePaasAdminPair({}, {})).toBeUndefined();
        expect(await resolvePaasAdminPair({}, undefined)).toBeUndefined();
    });
});
