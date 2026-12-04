/**
 * appManagementInstallHandlers — the AB-5 pair.
 *
 * `getAppBuilderInstallStatus` (persisted record + the app's LIVE state) and
 * `installAppBuilderComponent` (re-run the install pass without a redeploy).
 * The client, the runner deps, the catalog loader, and the guards are mocked;
 * assertions pin the ARGUMENTS each collaborator receives and the persisted
 * outcome — a mock cannot see a malformed call.
 */

import type { Project } from '@/types/base';
import { ErrorCode } from '@/types/errorCodes';
import {
    APP_URLS,
    KIT_STATE,
    handleGetAppBuilderInstallStatus,
    handleInstallAppBuilderComponent,
    handleReinstallAppBuilderComponent,
    kitProject,
    mockBuildCustomIntegrationEntry,
    mockBuildDefaultRunnerDeps,
    mockBuildRunnerDepsContext,
    mockClientCtor,
    mockDeveloperPermissions,
    mockEnsureAdobeIOAuth,
    mockGetAppBuilderComponentEntry,
    mockGetInstallationState,
    mockInstallAppManagement,
    mockProgressSteps,
    mockProgressTitles,
    mockResolveAppManagementAuth,
    mockUninstallAppManagement,
    resetInstallHandlerMocks,
    setupMocks,
} from './appManagementInstallHandlers.testUtils';

beforeEach(resetInstallHandlerMocks);

describe('handleGetAppBuilderInstallStatus', () => {
    const INSTALLED = {
        status: 'installed' as const,
        detail: 'Installed.',
        at: '2026-08-27T00:00:00Z',
    };

    it('reads the LIVE state from the app base URL and returns it with the persisted record', async () => {
        const { mockContext } = setupMocks({
            appBuilderComponents: { 'kit-app': { ...KIT_STATE, installation: INSTALLED } },
        });

        const result = (await handleGetAppBuilderInstallStatus(mockContext, {
            id: 'kit-app',
        })) as { success: boolean; data: Record<string, unknown> };

        expect(result.success).toBe(true);
        expect(mockClientCtor).toHaveBeenCalledWith(
            'https://ns.adobeioruntime.net/api/v1/web/app-management',
            expect.objectContaining({ imsOrgId: 'ABC@AdobeOrg' })
        );
        expect(result.data).toEqual({
            id: 'kit-app',
            persisted: INSTALLED,
            live: {
                status: 'succeeded',
                startedAt: '2026-08-27T01:00:00Z',
                completedAt: '2026-08-27T01:02:00Z',
            },
        });
        expect(mockContext.stateManager.saveProject).not.toHaveBeenCalled();
    });

    it('repairs a record that says failed over an app that says succeeded, and redraws the cards', async () => {
        // 2026-09-30: the install call timed out one second before the app finished, and the
        // flyout read "Not installed" for two hours over a working install.
        const { mockContext } = setupMocks(kitProject());

        const result = (await handleGetAppBuilderInstallStatus(mockContext, {
            id: 'kit-app',
        })) as { success: boolean; data: Record<string, unknown> };

        expect(result.data).toMatchObject({
            repaired: true,
            persisted: { status: 'installed', at: '2026-08-27T01:02:00Z' },
        });
        expect((result.data.persisted as { detail: string }).detail).toContain('timed out');
        expect(mockContext.stateManager.saveProject).toHaveBeenCalled();
    });

    it('leaves a failed record alone while the app still says failed', async () => {
        mockGetInstallationState.mockResolvedValue({ id: 'i-1', status: 'failed' });
        const { mockContext } = setupMocks(kitProject());

        const result = (await handleGetAppBuilderInstallStatus(mockContext, {
            id: 'kit-app',
        })) as { success: boolean; data: Record<string, unknown> };

        expect(result.data).not.toHaveProperty('repaired');
        expect(result.data).toMatchObject({ persisted: KIT_STATE.installation });
        expect(mockContext.stateManager.saveProject).not.toHaveBeenCalled();
    });

    it('flattens the step tree to FAILED step names', async () => {
        const { mockContext } = setupMocks(kitProject());
        mockGetInstallationState.mockResolvedValue({
            id: 'i-2',
            status: 'failed',
            startedAt: '2026-08-27T01:00:00Z',
            step: {
                name: 'root',
                id: 'r',
                path: [],
                status: 'failed',
                children: [
                    { name: 'create providers', id: 'a', path: [], status: 'succeeded' },
                    {
                        name: 'registrations',
                        id: 'b',
                        path: [],
                        status: 'failed',
                        children: [
                            { name: 'subscribe events', id: 'c', path: [], status: 'failed' },
                        ],
                    },
                ],
            },
        });

        const result = (await handleGetAppBuilderInstallStatus(mockContext, {
            id: 'kit-app',
        })) as { data: { live: { failedSteps: string[] } } };

        expect(result.data.live.failedSteps).toEqual(['root', 'registrations', 'subscribe events']);
    });

    it('reports never-installed for the API 204', async () => {
        const { mockContext } = setupMocks(kitProject());
        mockGetInstallationState.mockResolvedValue(undefined);

        const result = (await handleGetAppBuilderInstallStatus(mockContext, {
            id: 'kit-app',
        })) as { data: { live: { status: string } } };

        expect(result.data.live.status).toBe('never-installed');
    });

    it('refuses a non-App-Management integration (no install API deployed)', async () => {
        const { mockContext } = setupMocks({
            appBuilderComponents: {
                plain: {
                    kind: 'integration',
                    status: 'deployed',
                    name: 'Plain',
                    source: { owner: 'acme', repo: 'plain' },
                    deployedUrls: { 'web/x': 'https://ns.adobeioruntime.net/api/v1/web/x' },
                },
            },
        });

        const result = await handleGetAppBuilderInstallStatus(mockContext, { id: 'plain' });

        expect(result.success).toBe(false);
        expect(result.code).toBe(ErrorCode.INVALID_OPERATION);
        expect(mockClientCtor).not.toHaveBeenCalled();
    });

    it('answers AUTH_REQUIRED typed — never a dialog — with no sign-in', async () => {
        const { mockContext } = setupMocks(kitProject());
        mockResolveAppManagementAuth.mockResolvedValue(undefined);

        const result = await handleGetAppBuilderInstallStatus(mockContext, { id: 'kit-app' });

        expect(result.success).toBe(false);
        expect(result.code).toBe(ErrorCode.AUTH_REQUIRED);
    });
});

describe('handleInstallAppBuilderComponent', () => {
    it('guards, re-runs the install pass with the persisted URLs, and persists the outcome', async () => {
        const { mockContext, mockProject } = setupMocks(kitProject());
        mockDeveloperPermissions();
        mockInstallAppManagement.mockResolvedValue({ status: 'installed' });

        const result = (await handleInstallAppBuilderComponent(mockContext, {
            id: 'kit-app',
        })) as { success: boolean; installation: { status: string } };

        expect(result.success).toBe(true);
        // The component's id, not its URLs: the id also picks the workspace
        // Commerce is told about (AB-23), and the URLs are read from it.
        expect(mockInstallAppManagement).toHaveBeenCalledWith(
            mockProject,
            'kit-app',
            expect.any(Function),
            { appVersion: undefined }
        );
        // The persisted record is what the drawer and the status read serve.
        expect(result.installation.status).toBe('installed');
        expect(mockContext.stateManager.saveProject).toHaveBeenCalled();
        const saved = (mockContext.stateManager.saveProject as jest.Mock).mock.calls.at(-1)![0];
        expect(saved.appBuilderComponents['kit-app'].installation.status).toBe('installed');
    });

    it('a failed install answers failure with the detail, and still persists it', async () => {
        const { mockContext } = setupMocks(kitProject());
        mockDeveloperPermissions();
        mockInstallAppManagement.mockResolvedValue({
            status: 'failed',
            detail: 'The install call failed (HTTP 500).',
        });

        const result = await handleInstallAppBuilderComponent(mockContext, { id: 'kit-app' });

        expect(result.success).toBe(false);
        expect(result.error).toContain('HTTP 500');
        const saved = (mockContext.stateManager.saveProject as jest.Mock).mock.calls.at(-1)![0];
        expect(saved.appBuilderComponents['kit-app'].installation.status).toBe('failed');
    });

    it('refuses an integration that does not install into Commerce', async () => {
        const { mockContext } = setupMocks(kitProject());
        mockGetAppBuilderComponentEntry.mockReturnValue(undefined);
        mockBuildCustomIntegrationEntry.mockReturnValue({ id: 'kit-app', lifecycle: undefined });

        const result = await handleInstallAppBuilderComponent(mockContext, { id: 'kit-app' });

        expect(result.success).toBe(false);
        expect(result.code).toBe(ErrorCode.INVALID_OPERATION);
        expect(mockInstallAppManagement).not.toHaveBeenCalled();
    });

    it('refuses an undeployed integration — the deploy runs the install itself', async () => {
        const { mockContext } = setupMocks({
            appBuilderComponents: {
                'kit-app': { ...KIT_STATE, status: 'error' },
            },
        });

        const result = await handleInstallAppBuilderComponent(mockContext, { id: 'kit-app' });

        expect(result.success).toBe(false);
        expect(result.error).toContain('not deployed');
        expect(mockInstallAppManagement).not.toHaveBeenCalled();
    });

    it('a failed guard blocks before the installer runs', async () => {
        const { mockContext } = setupMocks(kitProject());
        mockEnsureAdobeIOAuth.mockResolvedValue({ authenticated: false });

        const result = await handleInstallAppBuilderComponent(mockContext, { id: 'kit-app' });

        expect(result.success).toBe(false);
        expect(result.code).toBe(ErrorCode.AUTH_REQUIRED);
        expect(mockInstallAppManagement).not.toHaveBeenCalled();
    });
});

/**
 * The decisions the first pass left unconstrained: the two entry guards both
 * handlers share, the failure paths, and the ARGUMENTS the collaborators receive
 * — the lifecycle resolver's source shape, the runner-deps services, and the
 * step text the progress notification carries.
 */

describe('both handlers refuse before they touch anything', () => {
    it('the status read needs an id, even with no payload at all', async () => {
        // The MCP surface can call a handler with nothing. Reaching for
        // `payload.id` there throws before the typed refusal is ever built.
        const { mockContext } = setupMocks(kitProject());

        const result = await handleGetAppBuilderInstallStatus(mockContext);

        expect(result.success).toBe(false);
        expect(result.code).toBe(ErrorCode.CONFIG_INVALID);
        expect(mockClientCtor).not.toHaveBeenCalled();
    });

    it('the install needs an id, even with no payload at all', async () => {
        const { mockContext } = setupMocks(kitProject());

        const result = await handleInstallAppBuilderComponent(mockContext);

        expect(result.success).toBe(false);
        expect(result.code).toBe(ErrorCode.CONFIG_INVALID);
        expect(mockInstallAppManagement).not.toHaveBeenCalled();
    });

    it('the status read names an integration the project does not have', async () => {
        const { mockContext } = setupMocks({ appBuilderComponents: {} });

        const result = await handleGetAppBuilderInstallStatus(mockContext, { id: 'ghost' });

        expect(result.success).toBe(false);
        expect(result.code).toBe(ErrorCode.PROJECT_NOT_FOUND);
        expect(mockClientCtor).not.toHaveBeenCalled();
    });

    it('the install names an integration the project does not have', async () => {
        const { mockContext } = setupMocks({ appBuilderComponents: {} });

        const result = await handleInstallAppBuilderComponent(mockContext, { id: 'ghost' });

        expect(result.success).toBe(false);
        expect(result.code).toBe(ErrorCode.PROJECT_NOT_FOUND);
        expect(mockInstallAppManagement).not.toHaveBeenCalled();
    });

    it('the install refuses a MESH — this pass is for integrations only', async () => {
        // The keyed map holds both kinds under one shape, so the kind check is
        // the only thing standing between a mesh id and the Commerce installer.
        const { mockContext } = setupMocks({
            appBuilderComponents: {
                mesh: {
                    kind: 'mesh',
                    status: 'deployed',
                    name: 'API Mesh',
                    source: { owner: 'adobe', repo: 'mesh' },
                    deployedUrls: APP_URLS,
                },
            },
        });

        const result = await handleInstallAppBuilderComponent(mockContext, { id: 'mesh' });

        expect(result.success).toBe(false);
        expect(result.code).toBe(ErrorCode.PROJECT_NOT_FOUND);
        expect(mockInstallAppManagement).not.toHaveBeenCalled();
    });
});

describe('the status read when the app itself errors', () => {
    it('answers in our words, the reason going to an agent', async () => {
        const { mockContext } = setupMocks(kitProject());
        mockGetInstallationState.mockRejectedValue(new Error('gateway timeout'));

        const result = await handleGetAppBuilderInstallStatus(mockContext, { id: 'kit-app' });

        expect(result.success).toBe(false);
        expect(result.error).toBe('Could not read the install state.');
        expect(result.agentDetail).toBe('gateway timeout');
    });

    it('hands an agent a non-Error rejection rather than [object Object]', async () => {
        const { mockContext } = setupMocks(kitProject());
        mockGetInstallationState.mockRejectedValue('socket closed');

        const result = await handleGetAppBuilderInstallStatus(mockContext, { id: 'kit-app' });

        expect(result.success).toBe(false);
        expect(result.agentDetail).toBe('socket closed');
    });
});

describe('the install pass and what it hands its collaborators', () => {
    it('identifies a seeded kit under a custom id from its PERSISTED source', async () => {
        // A kit installed under a custom id has no catalog row, so the lifecycle
        // comes from recognising the repo it was seeded from. Handing the
        // recogniser an empty object, or the slug instead of the display name,
        // silently makes it a plain integration that cannot install.
        const { mockContext } = setupMocks(kitProject());
        mockDeveloperPermissions();
        mockGetAppBuilderComponentEntry.mockReturnValue(undefined);
        mockBuildCustomIntegrationEntry.mockReturnValue({
            id: 'kit-app',
            lifecycle: 'app-management',
        });

        const result = await handleInstallAppBuilderComponent(mockContext, { id: 'kit-app' });

        expect(mockBuildCustomIntegrationEntry).toHaveBeenCalledWith(
            {
                owner: 'adobe',
                repo: 'commerce-integration-starter-kit',
                branch: 'main',
                name: 'Kit App',
            },
            'kit-app'
        );
        expect(result.success).toBe(true);
    });

    it('names the integration the way a user would recognise it, not by its slug', async () => {
        const { mockContext } = setupMocks(kitProject());
        mockDeveloperPermissions();

        await handleInstallAppBuilderComponent(mockContext, { id: 'kit-app' });

        expect(mockProgressTitles.join(' ')).toContain('Kit App');
    });

    it('hands the runner-deps builder the auth and command services', async () => {
        // ADR-015: these are fetched at the handler boundary and passed down. An
        // empty context object typechecks and fails at the first deploy step.
        const { mockContext, mockProject } = setupMocks(kitProject());
        mockDeveloperPermissions();

        await handleInstallAppBuilderComponent(mockContext, { id: 'kit-app' });

        expect(mockBuildRunnerDepsContext).toHaveBeenCalledWith(
            expect.anything(),
            mockProject,
            expect.objectContaining({
                authManager: expect.anything(),
                commandManager: expect.anything(),
            })
        );
    });

    it('refuses when the install pass is not wired into the deps', async () => {
        const { mockContext } = setupMocks(kitProject());
        mockDeveloperPermissions();
        mockBuildDefaultRunnerDeps.mockReturnValue(
            {} as unknown as ReturnType<typeof mockBuildDefaultRunnerDeps>
        );

        const result = await handleInstallAppBuilderComponent(mockContext, { id: 'kit-app' });

        expect(result.success).toBe(false);
        expect(result.error).toContain('install pass is not available');
        expect(mockInstallAppManagement).not.toHaveBeenCalled();
    });

    it('forwards the runner’s stage to the notification, never the finer step', async () => {
        // The runner reports a coarse stage and a fine step. The notification shows
        // the stage — the short set of words that fits after its title — and the fine
        // step goes to the progress modal's second row (PL-59 phase 2, owner
        // 2026-09-19). The cost, accepted then: a long install's retry rounds show in
        // the modal, not in the notification.
        const { mockContext } = setupMocks(kitProject());
        mockDeveloperPermissions();

        await handleInstallAppBuilderComponent(mockContext, { id: 'kit-app' });
        const forward = mockBuildDefaultRunnerDeps.mock.calls[0][1] as (
            message: string,
            subMessage?: string
        ) => void;
        // The guard's own first step has already been reported by now.
        mockProgressSteps.length = 0;
        forward('Registering events', 'provider 2 of 3');
        forward('Creating providers');

        expect(mockProgressSteps).toStrictEqual(['Registering events', 'Creating providers']);
    });
});

describe('handleReinstallAppBuilderComponent', () => {
    function refusedProject(): Partial<Project> {
        return {
            appBuilderComponents: {
                'kit-app': {
                    ...KIT_STATE,
                    installation: {
                        status: 'failed',
                        detail: 'Commerce cannot upgrade the installed app in place.',
                        at: '2026-09-17T00:00:00Z',
                        needsReinstall: true,
                    },
                },
            },
        };
    }

    it('uninstalls, then installs the deployed version, and records the fresh install', async () => {
        const { mockContext, mockProject } = setupMocks(refusedProject());
        mockDeveloperPermissions();
        const order: string[] = [];
        mockUninstallAppManagement.mockImplementation(async () => {
            order.push('uninstall');
            return { status: 'uninstalled' };
        });
        mockInstallAppManagement.mockImplementation(async () => {
            order.push('install');
            return { status: 'installed', version: '0.2.0' };
        });

        const result = (await handleReinstallAppBuilderComponent(mockContext, {
            id: 'kit-app',
        })) as { success: boolean; installation: Record<string, unknown> };

        expect(result.success).toBe(true);
        expect(order).toEqual(['uninstall', 'install']);
        expect(mockUninstallAppManagement).toHaveBeenCalledWith(
            mockProject,
            'kit-app',
            expect.any(Function)
        );
        expect(mockInstallAppManagement).toHaveBeenCalledWith(
            mockProject,
            'kit-app',
            expect.any(Function),
            {
                appVersion: undefined,
            }
        );
        expect(mockProgressTitles.some((title) => title.startsWith('Reinstalling'))).toBe(true);
        const saved = (mockContext.stateManager.saveProject as jest.Mock).mock.calls.at(-1)![0];
        expect(saved.appBuilderComponents['kit-app'].installation).toMatchObject({
            status: 'installed',
            version: '0.2.0',
        });
        expect(saved.appBuilderComponents['kit-app'].installation.needsReinstall).toBeUndefined();
    });

    // The repair an SC has no other way to make: Commerce can lose what an app
    // registered — another copy of the same app uninstalling took its webhooks with
    // it (2026-09-22, live) — and the app still reports itself installed, so the
    // install pass answers "skipped" and nothing comes back. A reinstall is the one
    // pass that starts from nothing, so it may be asked for at any time.
    it('started from the integrations screen, it narrates in the modal and opens no notification', async () => {
        const { mockContext } = setupMocks(refusedProject());
        mockDeveloperPermissions();
        mockUninstallAppManagement.mockResolvedValue({ status: 'uninstalled' });
        mockInstallAppManagement.mockResolvedValue({ status: 'installed', version: '0.2.0' });

        const result = await handleReinstallAppBuilderComponent(mockContext, { id: 'kit-app', progress: 'modal' });

        expect(result.success).toBe(true);
        expect(mockProgressTitles).toStrictEqual([]);
        expect(mockContext.sendMessage).toHaveBeenCalledWith(
            'operationProgress',
            expect.objectContaining({ id: 'kit-app' }),
        );
    });

    it('reinstalls an app Commerce never refused to upgrade — the repair for a lost install', async () => {
        const { mockContext } = setupMocks(kitProject());
        mockDeveloperPermissions();
        mockUninstallAppManagement.mockResolvedValue({ status: 'uninstalled' });
        mockInstallAppManagement.mockResolvedValue({ status: 'installed', version: '0.2.0' });

        const result = await handleReinstallAppBuilderComponent(mockContext, { id: 'kit-app' });

        expect(result.success).toBe(true);
        expect(mockUninstallAppManagement).toHaveBeenCalled();
        expect(mockInstallAppManagement).toHaveBeenCalled();
    });

    it('still refuses an integration that is not deployed', async () => {
        const project = kitProject();
        project.appBuilderComponents!['kit-app']!.status = 'error';
        const { mockContext } = setupMocks(project);

        const result = await handleReinstallAppBuilderComponent(mockContext, { id: 'kit-app' });

        expect(result).toEqual({
            success: false,
            error: '"kit-app" is not deployed yet — deploy it first (the deploy runs the install).',
            code: ErrorCode.INVALID_OPERATION,
        });
        expect(mockUninstallAppManagement).not.toHaveBeenCalled();
        expect(mockInstallAppManagement).not.toHaveBeenCalled();
    });

    it('keeps asking for a reinstall when the uninstall fails', async () => {
        const { mockContext } = setupMocks(refusedProject());
        mockDeveloperPermissions();
        mockUninstallAppManagement.mockResolvedValue({
            status: 'failed',
            detail: 'The uninstall call failed.',
            reason: 'HTTP 500',
        });

        const result = await handleReinstallAppBuilderComponent(mockContext, { id: 'kit-app' });

        expect(result.success).toBe(false);
        expect(result.error).toContain('nothing was reinstalled. The uninstall call failed.');
        expect(result.agentDetail).toBe('HTTP 500');
        expect(mockInstallAppManagement).not.toHaveBeenCalled();
        const saved = (mockContext.stateManager.saveProject as jest.Mock).mock.calls.at(-1)![0];
        expect(saved.appBuilderComponents['kit-app'].installation.needsReinstall).toBe(true);
    });

    it('a failed guard blocks before anything is uninstalled', async () => {
        const { mockContext } = setupMocks(refusedProject());
        mockEnsureAdobeIOAuth.mockResolvedValue({ authenticated: false });

        const result = await handleReinstallAppBuilderComponent(mockContext, { id: 'kit-app' });

        expect(result.code).toBe(ErrorCode.AUTH_REQUIRED);
        expect(mockUninstallAppManagement).not.toHaveBeenCalled();
    });

    it('refuses when the uninstall is not wired, persisting nothing', async () => {
        const { mockContext } = setupMocks(refusedProject());
        mockDeveloperPermissions();
        mockBuildDefaultRunnerDeps.mockReturnValue({
            installAppManagement: mockInstallAppManagement,
        } as unknown as ReturnType<typeof mockBuildDefaultRunnerDeps>);

        const result = await handleReinstallAppBuilderComponent(mockContext, { id: 'kit-app' });

        expect(result).toMatchObject({ success: false, error: 'The reinstall is not available.' });
        expect(mockContext.stateManager.saveProject).not.toHaveBeenCalled();
        expect(mockInstallAppManagement).not.toHaveBeenCalled();
    });
});
