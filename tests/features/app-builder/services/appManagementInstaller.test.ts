/**
 * appManagementInstaller — post-deploy install/associate orchestration.
 *
 * The client is faked; every assertion that matters here is about the ARGUMENTS
 * the client receives (a mock cannot see a malformed call — so the calls are
 * what these tests pin) and about the derivations feeding them.
 *
 * Fixtures live in `appManagementInstaller.testUtils`, shared with
 * `appManagementInstaller-edges.test.ts`.
 */

import {
    APP_MANAGEMENT_HANDS_BACK,
    deriveAppManagementBaseUrl,
    deriveCommerceTarget,
    installAppManagementApp,
} from '@/features/app-builder/services/appManagementInstaller';
import { buildAppData } from '@/features/app-builder/services/appManagementAppData';
import { AppManagementApiError } from '@/features/app-builder/services/appManagementClient';
import {
    DEPLOYED_URLS,
    NS_BASE,
    makeInstallerClient,
    makeInstallerDeps,
    paasProject,
} from './appManagementInstaller.testUtils';

describe('deriveAppManagementBaseUrl', () => {
    it('cuts any app-management action URL at the package segment', () => {
        expect(deriveAppManagementBaseUrl(DEPLOYED_URLS)).toBe(`${NS_BASE}/app-management`);
    });

    it('returns undefined when no app-management action deployed', () => {
        expect(
            deriveAppManagementBaseUrl({ 'starter-kit/info': `${NS_BASE}/starter-kit/info` })
        ).toBeUndefined();
        expect(deriveAppManagementBaseUrl(undefined)).toBeUndefined();
    });
});

describe('deriveCommerceTarget', () => {
    it('paas: flavor paas + the configured instance URL, trailing slash trimmed', () => {
        expect(deriveCommerceTarget(paasProject())).toEqual({
            commerceBaseUrl: 'https://demo.example.com',
            commerceEnv: 'paas',
        });
    });

    it('accs: flavor saas + the GraphQL endpoint with /graphql stripped', () => {
        const project = paasProject({
            componentSelections: { backend: 'adobe-commerce-accs' },
            componentConfigs: {
                'adobe-commerce-accs': {
                    ACCS_GRAPHQL_ENDPOINT: 'https://na1.api.commerce.adobe.com/tenant-x/graphql',
                },
            },
        });
        expect(deriveCommerceTarget(project)).toEqual({
            commerceBaseUrl: 'https://na1.api.commerce.adobe.com/tenant-x',
            commerceEnv: 'saas',
        });
    });

    it('no Commerce backend → an error naming what was found', () => {
        const project = paasProject({ componentSelections: { backend: undefined } });
        expect(deriveCommerceTarget(project)).toEqual({
            error: expect.stringContaining('no Commerce backend'),
        });
    });

    it('backend selected but endpoint unconfigured → an error saying the address is missing', () => {
        const project = paasProject({ componentConfigs: {} });
        expect(deriveCommerceTarget(project)).toEqual({
            error: expect.stringContaining('no Commerce address'),
        });
    });
});

describe('buildAppData', () => {
    it('maps the persisted Adobe context onto the spec-required eight fields', () => {
        expect(buildAppData(paasProject(), 'app')).toEqual({
            consumerOrgId: '285361',
            orgName: 'Acme Org',
            projectId: 'p-1',
            projectName: 'AcmeBodeaMesh5NgV',
            projectTitle: 'Acme Bodea Mesh',
            workspaceId: 'w-1',
            workspaceName: 'Stage',
            workspaceTitle: 'Stage',
        });
    });

    it('titles fall back to names when absent (real manifests hold subsets)', () => {
        const project = paasProject();
        delete project.adobe?.projectTitle;
        delete project.adobe?.workspaceTitle;
        const data = buildAppData(project, 'app');
        expect(data).toMatchObject({
            projectTitle: 'AcmeBodeaMesh5NgV',
            workspaceTitle: 'Stage',
        });
    });

    // AB-23: an app is deployed into its own workspace, so that is the one Commerce
    // must be told about. The project's workspace is only a fallback, for apps
    // added before AB-23 that have none recorded.
    it("names the component's OWN workspace when it has one", () => {
        const project = paasProject({
            appBuilderComponents: {
                app: {
                    kind: 'integration',
                    status: 'deployed',
                    source: { owner: 'o', repo: 'r' },
                    workspace: { id: 'w-own', name: 'demo-erp', title: 'Northwind ERP' },
                },
            },
        });
        expect(buildAppData(project, 'app')).toMatchObject({
            projectId: 'p-1',
            workspaceId: 'w-own',
            workspaceName: 'demo-erp',
            workspaceTitle: 'Northwind ERP',
        });
    });

    it("titles the component's workspace by its name when it recorded no title", () => {
        const project = paasProject({
            appBuilderComponents: {
                app: {
                    kind: 'integration',
                    status: 'deployed',
                    source: { owner: 'o', repo: 'r' },
                    workspace: { id: 'w-own', name: 'demo-erp' },
                },
            },
        });
        expect(buildAppData(project, 'app')).toMatchObject({ workspaceTitle: 'demo-erp' });
    });

    it('a missing field is an error NAMING it, not a silent partial body', () => {
        const project = paasProject();
        delete project.adobe?.workspaceName;
        expect(buildAppData(project, 'app')).toEqual({
            error: "This project doesn't record its Adobe workspace name.",
        });
    });
});

describe('installAppManagementApp', () => {
    it('associates then reconciles with the DERIVED bodies (the calls are the contract)', async () => {
        const client = makeInstallerClient();
        const result = await installAppManagementApp(
            paasProject(),
            'app',
            DEPLOYED_URLS,
            makeInstallerDeps(client)
        );

        expect(result.status).toBe('installed');
        expect(client.setAssociation).toHaveBeenCalledWith({
            commerceBaseUrl: 'https://demo.example.com',
            commerceEnv: 'paas',
        });
        expect(client.reconcileInstallation).toHaveBeenCalledWith({
            appData: expect.objectContaining({ consumerOrgId: '285361', workspaceId: 'w-1' }),
            ioEventsUrl: 'https://api.adobe.io/events',
            ioEventsEnv: 'prod',
            commerceBaseUrl: 'https://demo.example.com',
            commerceEnv: 'paas',
        });
    });

    it('a 202 (queued) polls the state until it lands succeeded', async () => {
        const client = makeInstallerClient({
            reconcileInstallation: jest
                .fn()
                .mockResolvedValue({ operation: 'install', message: 'queued', id: 'job-1' }),
            getInstallationState: jest
                .fn()
                .mockResolvedValueOnce({ id: 'job-1', status: 'in-progress' })
                .mockResolvedValueOnce({ id: 'job-1', status: 'succeeded' }),
        });
        const result = await installAppManagementApp(
            paasProject(),
            'app',
            DEPLOYED_URLS,
            makeInstallerDeps(client)
        );

        expect(result.status).toBe('installed');
        expect(client.getInstallationState).toHaveBeenCalledTimes(2);
    });

    it('a queued install that lands FAILED hands back to Commerce Admin', async () => {
        const client = makeInstallerClient({
            reconcileInstallation: jest
                .fn()
                .mockResolvedValue({ operation: 'install', message: 'queued', id: 'job-1' }),
            getInstallationState: jest.fn().mockResolvedValue({ id: 'job-1', status: 'failed' }),
        });
        const result = await installAppManagementApp(
            paasProject(),
            'app',
            DEPLOYED_URLS,
            makeInstallerDeps(client)
        );

        expect(result.status).toBe('failed');
        expect(result.detail).toContain(APP_MANAGEMENT_HANDS_BACK);
    });

    it('a RETRYABLE landed failure re-reconciles until it converges (the measured 409 race)', async () => {
        // Measured live 2026-08-27: the app's installer races itself creating
        // registrations; each idempotent reconcile gets further and the fourth
        // landed green (registrations 6 → 8 → 19 → 23 → succeeded).
        const racyError = {
            key: 'STEP_EXECUTION_FAILED',
            message:
                "Failed to create I/O Events registration '…': HTTP 409 Conflict — Error 409 from upstream",
        };
        const client = makeInstallerClient({
            reconcileInstallation: jest
                .fn()
                .mockResolvedValue({ operation: 'install', message: 'queued', id: 'job-1' }),
            getInstallationState: jest
                .fn()
                .mockResolvedValueOnce({ id: 'job-1', status: 'failed', error: racyError })
                .mockResolvedValueOnce({ id: 'job-2', status: 'failed', error: racyError })
                .mockResolvedValueOnce({ id: 'job-3', status: 'succeeded' }),
        });
        const result = await installAppManagementApp(
            paasProject(),
            'app',
            DEPLOYED_URLS,
            makeInstallerDeps(client)
        );

        expect(result.status).toBe('installed');
        expect(client.reconcileInstallation).toHaveBeenCalledTimes(3);
    });

    it('a NON-retryable landed failure never loops — one round, hands back', async () => {
        const client = makeInstallerClient({
            reconcileInstallation: jest
                .fn()
                .mockResolvedValue({ operation: 'install', message: 'queued', id: 'job-1' }),
            getInstallationState: jest.fn().mockResolvedValue({
                id: 'job-1',
                status: 'failed',
                error: { key: 'STEP_EXECUTION_FAILED', message: 'HTTP 403 Forbidden' },
            }),
        });
        const result = await installAppManagementApp(
            paasProject(),
            'app',
            DEPLOYED_URLS,
            makeInstallerDeps(client)
        );

        expect(result.status).toBe('failed');
        expect(client.reconcileInstallation).toHaveBeenCalledTimes(1);
    });

    it('a failure that stays retryable exhausts the rounds and hands back', async () => {
        const racy = {
            id: 'j',
            status: 'failed',
            error: { message: 'HTTP 409 Conflict — Error 409 from upstream' },
        };
        const client = makeInstallerClient({
            reconcileInstallation: jest
                .fn()
                .mockResolvedValue({ operation: 'install', message: 'queued', id: 'j' }),
            getInstallationState: jest.fn().mockResolvedValue(racy),
        });
        const result = await installAppManagementApp(
            paasProject(),
            'app',
            DEPLOYED_URLS,
            makeInstallerDeps(client)
        );

        expect(result.status).toBe('failed');
        expect(result.detail).toContain('transient conflict');
        expect(client.reconcileInstallation).toHaveBeenCalledTimes(5);
    });

    // Measured live 2026-09-26 on a fresh add: the install stopped here minutes after the
    // new workspace credential was created, three immediate retries failed the same way, and
    // the same install succeeded 20 minutes later. Verbatim from the installer's state.
    const credentialNotReady = {
        key: 'STEP_EXECUTION_FAILED',
        message:
            "Failed to create Adobe Commerce event subscription for 'observer.catalog_product_delete_commit_after': " +
            'HTTP 400 Bad Request — The event subscription has been saved, but event metadata has not been created. ' +
            'Check your configuration and synchronize the event metadata. Event metadata creation error: ' +
            'Could not login to Adobe IMS.',
        path: ['installation', 'eventing', 'commerce'],
    };

    it('waits for a new credential before retrying, then installs', async () => {
        const wait = jest.fn().mockResolvedValue(undefined);
        const onProgress = jest.fn();
        const client = makeInstallerClient({
            reconcileInstallation: jest
                .fn()
                .mockResolvedValue({ operation: 'install', message: 'queued', id: 'job-1' }),
            getInstallationState: jest
                .fn()
                .mockResolvedValueOnce({ id: 'job-1', status: 'failed', error: credentialNotReady })
                .mockResolvedValueOnce({ id: 'job-2', status: 'succeeded' }),
        });
        const result = await installAppManagementApp(
            paasProject(),
            'app',
            DEPLOYED_URLS,
            makeInstallerDeps(client, { wait, onProgress })
        );

        expect(result.status).toBe('installed');
        expect(client.reconcileInstallation).toHaveBeenCalledTimes(2);
        expect(wait).toHaveBeenCalledWith(30_000);
        expect(onProgress.mock.calls.map((c) => c[0])).toContain(
            'Waiting for Adobe to activate the new credential (next try in 30 seconds)'
        );
    });

    it('waits longer each time, then hands back saying a later Install will work', async () => {
        const wait = jest.fn().mockResolvedValue(undefined);
        const client = makeInstallerClient({
            reconcileInstallation: jest
                .fn()
                .mockResolvedValue({ operation: 'install', message: 'queued', id: 'j' }),
            getInstallationState: jest
                .fn()
                .mockResolvedValue({ id: 'j', status: 'failed', error: credentialNotReady }),
        });
        const result = await installAppManagementApp(
            paasProject(),
            'app',
            DEPLOYED_URLS,
            makeInstallerDeps(client, { wait })
        );

        const pauses = wait.mock.calls.map((c) => c[0]).filter((ms) => ms >= 30_000);
        expect(pauses).toEqual([30_000, 60_000, 120_000]);
        expect(client.reconcileInstallation).toHaveBeenCalledTimes(4);
        expect(result.status).toBe('failed');
        expect(result.detail).toContain('new credential');
        expect(result.detail).toContain('Install again');
    });

    it('never waits before retrying the installer conflict', async () => {
        const wait = jest.fn().mockResolvedValue(undefined);
        const client = makeInstallerClient({
            reconcileInstallation: jest
                .fn()
                .mockResolvedValue({ operation: 'install', message: 'queued', id: 'j' }),
            getInstallationState: jest
                .fn()
                .mockResolvedValueOnce({
                    id: 'j',
                    status: 'failed',
                    error: { message: 'HTTP 409 Conflict — Error 409 from upstream' },
                })
                .mockResolvedValue({ id: 'j', status: 'succeeded' }),
        });
        await installAppManagementApp(
            paasProject(),
            'app',
            DEPLOYED_URLS,
            makeInstallerDeps(client, { wait })
        );

        expect(wait.mock.calls.map((c) => c[0]).filter((ms) => ms >= 30_000)).toStrictEqual([]);
    });

    it('a 409 already-current reconcile is a SKIP, not a failure', async () => {
        const client = makeInstallerClient({
            reconcileInstallation: jest
                .fn()
                .mockRejectedValue(
                    new AppManagementApiError('Reconcile failed (HTTP 409)', 409, 'already-current')
                ),
        });
        const result = await installAppManagementApp(
            paasProject(),
            'app',
            DEPLOYED_URLS,
            makeInstallerDeps(client)
        );

        expect(result.status).toBe('skipped');
    });

    it('the LIVE no-op shape — 409 with a message and NO reason — is a SKIP too', async () => {
        // Measured 2026-08-27: the real API answers no-op reconciles with
        // {"message": "Installation has already completed successfully."} and
        // no `reason` field, so the spec's closed enum alone misread an
        // installed app as a failed install.
        const client = makeInstallerClient({
            reconcileInstallation: jest
                .fn()
                .mockRejectedValue(
                    new AppManagementApiError(
                        'Reconcile installation failed (HTTP 409)',
                        409,
                        undefined,
                        'Installation has already completed successfully.'
                    )
                ),
        });
        const result = await installAppManagementApp(
            paasProject(),
            'app',
            DEPLOYED_URLS,
            makeInstallerDeps(client)
        );

        expect(result.status).toBe('skipped');
    });

    it('a reconcile call that times out is FOLLOWED, not failed: the app finishing is the outcome', async () => {
        // Measured 2026-09-30: the call aborted at 23:17:59, the app's install state said
        // succeeded at 23:18:00, and the record read "Not installed" for two hours.
        const timeout = Object.assign(new Error('The operation was aborted due to timeout'), {
            name: 'TimeoutError',
        });
        const client = makeInstallerClient({
            reconcileInstallation: jest.fn().mockRejectedValue(timeout),
            getInstallationState: jest.fn().mockResolvedValue({ id: 'i1', status: 'succeeded' }),
        });
        const result = await installAppManagementApp(
            paasProject(),
            'app',
            DEPLOYED_URLS,
            makeInstallerDeps(client)
        );

        expect(result.status).toBe('installed');
        expect(client.getInstallationState).toHaveBeenCalled();
    });

    it('a timed-out call whose installation then FAILS hands back, naming the installer', async () => {
        const timeout = Object.assign(new Error('The operation was aborted due to timeout'), {
            name: 'TimeoutError',
        });
        const client = makeInstallerClient({
            reconcileInstallation: jest.fn().mockRejectedValue(timeout),
            getInstallationState: jest.fn().mockResolvedValue({ id: 'i1', status: 'failed' }),
        });
        const result = await installAppManagementApp(
            paasProject(),
            'app',
            DEPLOYED_URLS,
            makeInstallerDeps(client)
        );

        expect(result.status).toBe('failed');
        expect(result.detail).toContain('installer reported a failure');
        expect(result.detail).toContain(APP_MANAGEMENT_HANDS_BACK);
    });

    it('an association failure fails WITH the hands-back line, never throws', async () => {
        const client = makeInstallerClient({
            setAssociation: jest
                .fn()
                .mockRejectedValue(
                    new AppManagementApiError('Set association failed (HTTP 500)', 500)
                ),
        });
        const result = await installAppManagementApp(
            paasProject(),
            'app',
            DEPLOYED_URLS,
            makeInstallerDeps(client)
        );

        expect(result.status).toBe('failed');
        expect(result.detail).toContain('The install call failed.');
        expect(result.reason).toBe('Set association failed (HTTP 500)');
        expect(result.detail).toContain(APP_MANAGEMENT_HANDS_BACK);
        expect(client.reconcileInstallation).not.toHaveBeenCalled();
    });

    it('no auth available → failed with the hands-back, and no client call at all', async () => {
        const client = makeInstallerClient();
        const deps = makeInstallerDeps(client, { getAuth: jest.fn().mockResolvedValue(undefined) });
        const result = await installAppManagementApp(paasProject(), 'app', DEPLOYED_URLS, deps);

        expect(result.status).toBe('failed');
        expect(client.setAssociation).not.toHaveBeenCalled();
    });

    it('no app-management URL in the deploy → failed naming that, no client call', async () => {
        const client = makeInstallerClient();
        const result = await installAppManagementApp(
            paasProject(),
            'app',
            { 'starter-kit/info': `${NS_BASE}/starter-kit/info` },
            makeInstallerDeps(client)
        );

        expect(result.status).toBe('failed');
        expect(result.detail).toContain('no installer Demo Builder can call');
        expect(client.setAssociation).not.toHaveBeenCalled();
    });
});
