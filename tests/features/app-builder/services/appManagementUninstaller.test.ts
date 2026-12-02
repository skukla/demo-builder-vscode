/**
 * appManagementUninstaller — the pre-remove Commerce uninstall pass (AB-4).
 *
 * Mirrors the installer suite: the client is faked and the assertions pin the
 * ARGUMENTS it receives (a mock cannot see a malformed call) plus the outcome
 * shaping. Fixture shapes are the installer suite's — the live 2026-08-27
 * deployedUrls form and the full Adobe context.
 */

import {
    AppManagementApiError,
    AppManagementClient,
} from '@/features/app-builder/services/appManagementClient';
import {
    APP_MANAGEMENT_HANDS_BACK,
    IO_EVENTS_ENV,
    IO_EVENTS_URL,
} from '@/features/app-builder/services/appManagementInstaller';
import {
    uninstallAppManagementApp,
    type AppManagementUninstallDeps,
    type UninstallerClient,
} from '@/features/app-builder/services/appManagementUninstaller';
import { TIMEOUTS } from '@/core/utils/timeoutConfig';
import type { Project } from '@/types/base';
import { createMockLogger } from '../../../helpers/loggerFake';
import { createMockProject } from '../../../helpers/projectFake';

// The real client is only stood up by the DEFAULT factory test; every other test
// injects its own. `requireActual` keeps AppManagementApiError a real class so the
// module's `instanceof` check still means something.
jest.mock('@/features/app-builder/services/appManagementClient', () => ({
    ...jest.requireActual('@/features/app-builder/services/appManagementClient'),
    AppManagementClient: jest.fn(),
}));

const NS_BASE = 'https://285361-acmebodeamesh5ngv-stage.adobeioruntime.net/api/v1/web';

/** The uninstaller's own budget arithmetic: TIMEOUTS.LONG over a 5s poll interval. */
const POLL_ROUNDS = Math.ceil(TIMEOUTS.LONG / 5000);

const DEPLOYED_URLS = {
    'starter-kit/info': `${NS_BASE}/starter-kit/info`,
    'app-management/installation': `${NS_BASE}/app-management/installation`,
};

function paasProject(): Project {
    return createMockProject({
        name: 'demo',
        path: '/tmp/demo',
        adobe: {
            organization: '285361',
            organizationName: 'Acme Org',
            projectId: 'p-1',
            projectName: 'AcmeBodeaMesh5NgV',
            projectTitle: 'Acme Bodea Mesh',
            workspace: 'w-1',
            workspaceName: 'Stage',
            workspaceTitle: 'Stage',
        },
        componentSelections: { backend: 'adobe-commerce-paas' },
        componentConfigs: {
            'adobe-commerce-paas': { ADOBE_COMMERCE_URL: 'https://demo.example.com/' },
        },
    });
}

function makeClient(overrides: Partial<jest.Mocked<UninstallerClient>> = {}) {
    return {
        // Default: synchronous 200 answer (no id → nothing to poll).
        startUninstallation: jest.fn().mockResolvedValue({ message: 'done' }),
        getUninstallationState: jest.fn().mockResolvedValue({ id: 'u1', status: 'succeeded' }),
        clearUninstallationState: jest.fn().mockResolvedValue(undefined),
        clearAssociation: jest.fn().mockResolvedValue(undefined),
        ...overrides,
    } as jest.Mocked<UninstallerClient>;
}

function makeDeps(
    client: UninstallerClient,
    overrides: Partial<AppManagementUninstallDeps> = {}
): AppManagementUninstallDeps {
    return {
        getAuth: jest.fn().mockResolvedValue({
            accessToken: 'fake-test-pw-not-a-secret',
            imsOrgId: 'ABC@AdobeOrg',
        }),
        logger: createMockLogger(),
        clientFactory: () => client,
        wait: async () => undefined,
        ...overrides,
    };
}

describe('uninstallAppManagementApp', () => {
    it('starts the uninstall with the FULL spec-required body, then clears both records', async () => {
        const client = makeClient();
        const result = await uninstallAppManagementApp(
            paasProject(), 'app',
            DEPLOYED_URLS,
            makeDeps(client)
        );

        expect(result.status).toBe('uninstalled');
        expect(client.startUninstallation).toHaveBeenCalledWith({
            appData: {
                consumerOrgId: '285361',
                orgName: 'Acme Org',
                projectId: 'p-1',
                projectName: 'AcmeBodeaMesh5NgV',
                projectTitle: 'Acme Bodea Mesh',
                workspaceId: 'w-1',
                workspaceName: 'Stage',
                workspaceTitle: 'Stage',
            },
            ioEventsUrl: IO_EVENTS_URL,
            ioEventsEnv: IO_EVENTS_ENV,
            commerceBaseUrl: 'https://demo.example.com',
            commerceEnv: 'paas',
        });
        expect(client.clearUninstallationState).toHaveBeenCalled();
        expect(client.clearAssociation).toHaveBeenCalled();
    });

    it('polls a queued (202) uninstall to terminal before clearing', async () => {
        const client = makeClient({
            startUninstallation: jest.fn().mockResolvedValue({ message: 'queued', id: 'u-9' }),
            getUninstallationState: jest
                .fn()
                .mockResolvedValueOnce({ id: 'u-9', status: 'in-progress' })
                .mockResolvedValueOnce({ id: 'u-9', status: 'succeeded' }),
        });

        const result = await uninstallAppManagementApp(
            paasProject(), 'app',
            DEPLOYED_URLS,
            makeDeps(client)
        );

        expect(result.status).toBe('uninstalled');
        expect(client.getUninstallationState).toHaveBeenCalledTimes(2);
        expect(client.clearAssociation).toHaveBeenCalled();
    });

    it('skips with no app-management URL — never deployed means nothing installed', async () => {
        const client = makeClient();
        const result = await uninstallAppManagementApp(
            paasProject(), 'app',
            { 'starter-kit/info': `${NS_BASE}/starter-kit/info` },
            makeDeps(client)
        );

        expect(result.status).toBe('skipped');
        expect(client.startUninstallation).not.toHaveBeenCalled();
    });

    it('a 409 from the start call is "nothing installed", not a failure', async () => {
        const client = makeClient({
            startUninstallation: jest
                .fn()
                .mockRejectedValue(
                    new AppManagementApiError(
                        'Start uninstallation failed (HTTP 409)',
                        409,
                        'not-installed'
                    )
                ),
        });

        const result = await uninstallAppManagementApp(
            paasProject(), 'app',
            DEPLOYED_URLS,
            makeDeps(client)
        );

        expect(result.status).toBe('skipped');
    });

    it('a failed terminal state carrying the 409 self-race signature is retried', async () => {
        const client = makeClient({
            startUninstallation: jest
                .fn()
                .mockResolvedValueOnce({ message: 'queued', id: 'u-1' })
                .mockResolvedValueOnce({ message: 'queued', id: 'u-2' }),
            getUninstallationState: jest
                .fn()
                .mockResolvedValueOnce({
                    id: 'u-1',
                    status: 'failed',
                    error: { message: 'HTTP 409 Conflict — Error 409 from upstream' },
                })
                .mockResolvedValueOnce({ id: 'u-2', status: 'succeeded' }),
        });

        const result = await uninstallAppManagementApp(
            paasProject(), 'app',
            DEPLOYED_URLS,
            makeDeps(client)
        );

        expect(result.status).toBe('uninstalled');
        expect(client.startUninstallation).toHaveBeenCalledTimes(2);
    });

    it('a non-retryable failed state fails with the hands-back line', async () => {
        const client = makeClient({
            startUninstallation: jest.fn().mockResolvedValue({ message: 'queued', id: 'u-1' }),
            getUninstallationState: jest
                .fn()
                .mockResolvedValue({ id: 'u-1', status: 'failed', error: { message: 'boom' } }),
        });

        const result = await uninstallAppManagementApp(
            paasProject(), 'app',
            DEPLOYED_URLS,
            makeDeps(client)
        );

        expect(result.status).toBe('failed');
        expect(result.detail).toContain('uninstaller reported a failure');
        expect(result.detail).toContain(APP_MANAGEMENT_HANDS_BACK);
        expect(client.startUninstallation).toHaveBeenCalledTimes(1);
        expect(client.clearAssociation).not.toHaveBeenCalled();
    });

    it('a clear-records failure does not demote a successful uninstall', async () => {
        const warn = jest.fn();
        const client = makeClient({
            clearAssociation: jest.fn().mockRejectedValue(new Error('nope')),
        });
        const deps = makeDeps(client, {
            logger: createMockLogger({ warn }),
        });

        const result = await uninstallAppManagementApp(paasProject(), 'app', DEPLOYED_URLS, deps);

        expect(result.status).toBe('uninstalled');
        expect(warn).toHaveBeenCalledWith(expect.stringContaining('association'));
    });

    it('fails typed (never throws) when no auth is available', async () => {
        const client = makeClient();
        const deps = makeDeps(client, { getAuth: jest.fn().mockResolvedValue(undefined) });

        const result = await uninstallAppManagementApp(paasProject(), 'app', DEPLOYED_URLS, deps);

        expect(result.status).toBe('failed');
        expect(result.detail).toContain('Sign in to Adobe');
        expect(client.startUninstallation).not.toHaveBeenCalled();
    });

    it('names the UNINSTALL call in the no-sign-in refusal', async () => {
        const deps = makeDeps(makeClient(), { getAuth: jest.fn().mockResolvedValue(undefined) });

        const result = await uninstallAppManagementApp(paasProject(), 'app', DEPLOYED_URLS, deps);

        expect(result.detail).toBe(
            'Sign in to Adobe to uninstall the app. ' +
                APP_MANAGEMENT_HANDS_BACK
        );
    });

    it('constructs the real client from the derived base URL and the resolved auth', async () => {
        const constructed = AppManagementClient as unknown as jest.Mock;
        constructed.mockReset();
        constructed.mockImplementation(() => makeClient());
        const deps = makeDeps(makeClient(), { clientFactory: undefined });

        const result = await uninstallAppManagementApp(paasProject(), 'app', DEPLOYED_URLS, deps);

        expect(result.status).toBe('uninstalled');
        expect(constructed).toHaveBeenCalledWith(`${NS_BASE}/app-management`, {
            accessToken: 'fake-test-pw-not-a-secret',
            imsOrgId: 'ABC@AdobeOrg',
        });
    });

    it('fails without calling the API when the project has no Commerce backend', async () => {
        const client = makeClient();
        const project = createMockProject({
            ...paasProject(),
            componentSelections: {},
        });

        const result = await uninstallAppManagementApp(project, 'app', DEPLOYED_URLS, makeDeps(client));

        expect(result.status).toBe('failed');
        expect(result.detail).toContain('no Commerce backend');
        expect(client.startUninstallation).not.toHaveBeenCalled();
    });

    it('fails without calling the API when the Adobe context is incomplete', async () => {
        const client = makeClient();
        const base = paasProject();
        const project = createMockProject({
            ...base,
            adobe: { ...base.adobe, workspaceName: undefined },
        });

        const result = await uninstallAppManagementApp(project, 'app', DEPLOYED_URLS, makeDeps(client));

        expect(result.status).toBe('failed');
        expect(result.detail).toContain("This project doesn't record its Adobe ");
        expect(client.startUninstallation).not.toHaveBeenCalled();
    });

    it('hands back — without clearing anything — when the poll budget runs out', async () => {
        const client = makeClient({
            startUninstallation: jest.fn().mockResolvedValue({ message: 'queued', id: 'u-1' }),
            getUninstallationState: jest.fn().mockResolvedValue({ id: 'u-1', status: 'in-progress' }),
        });

        const result = await uninstallAppManagementApp(
            paasProject(), 'app',
            DEPLOYED_URLS,
            makeDeps(client)
        );

        expect(result.status).toBe('failed');
        expect(result.detail).toContain('still running');
        expect(client.getUninstallationState).toHaveBeenCalledTimes(POLL_ROUNDS);
        expect(client.clearUninstallationState).not.toHaveBeenCalled();
        expect(client.clearAssociation).not.toHaveBeenCalled();
    });

    it('gives a self-racing uninstall a bounded number of rounds, then hands back', async () => {
        const client = makeClient({
            startUninstallation: jest.fn().mockResolvedValue({ message: 'queued', id: 'u-1' }),
            getUninstallationState: jest.fn().mockResolvedValue({
                id: 'u-1',
                status: 'failed',
                error: { message: 'HTTP 409 Conflict — Error 409 from upstream' },
            }),
        });

        const result = await uninstallAppManagementApp(
            paasProject(), 'app',
            DEPLOYED_URLS,
            makeDeps(client)
        );

        expect(result.status).toBe('failed');
        expect(result.detail).toContain('transient conflict');
        expect(client.startUninstallation).toHaveBeenCalledTimes(5);
        expect(client.clearAssociation).not.toHaveBeenCalled();
    });

    it('narrates the first round plainly and every later one as a retry', async () => {
        const onProgress = jest.fn();
        const client = makeClient({
            startUninstallation: jest
                .fn()
                .mockResolvedValueOnce({ message: 'queued', id: 'u-1' })
                .mockResolvedValueOnce({ message: 'queued', id: 'u-2' }),
            getUninstallationState: jest
                .fn()
                .mockResolvedValueOnce({
                    id: 'u-1',
                    status: 'failed',
                    error: { message: 'HTTP 409 Conflict — Error 409 from upstream' },
                })
                .mockResolvedValueOnce({ id: 'u-2', status: 'succeeded' }),
        });

        await uninstallAppManagementApp(
            paasProject(), 'app',
            DEPLOYED_URLS,
            makeDeps(client, { onProgress })
        );

        const messages = onProgress.mock.calls.map((call) => call[0]);
        expect(messages).toHaveLength(2);
        expect(messages[0]).toContain('Removing the app');
        expect(messages[1]).toContain('round 2');
    });

    it('a 409 that is not an App Management error is still a failure, not a skip', async () => {
        const notOurs = Object.assign(new Error('gateway said 409'), { status: 409 });
        const client = makeClient({
            startUninstallation: jest.fn().mockRejectedValue(notOurs),
        });

        const result = await uninstallAppManagementApp(
            paasProject(), 'app',
            DEPLOYED_URLS,
            makeDeps(client)
        );

        expect(result.status).toBe('failed');
        expect(result.detail).toMatch(/^The uninstall call failed\. /);
        expect(result.reason).toBe('gateway said 409');
    });

    it('an App Management error that is not a 409 is a failure, not a skip', async () => {
        const client = makeClient({
            startUninstallation: jest
                .fn()
                .mockRejectedValue(
                    new AppManagementApiError('Start uninstallation failed (HTTP 500)', 500)
                ),
        });

        const result = await uninstallAppManagementApp(
            paasProject(), 'app',
            DEPLOYED_URLS,
            makeDeps(client)
        );

        expect(result.status).toBe('failed');
        expect(result.detail).toMatch(/^The uninstall call failed\. /);
        expect(result.reason).toContain('HTTP 500');
    });
});
