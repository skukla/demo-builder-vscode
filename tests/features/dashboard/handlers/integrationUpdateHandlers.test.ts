/**
 * integrationUpdateHandlers — Update does a real update, and the integrations
 * screen asks which integrations have one (AB-13, step 5).
 *
 * The runner's update and the runner deps are mocked; the check service is
 * real, driven through the deps' clone check. Assertions pin the arguments
 * each collaborator receives and the order the pair is updated in.
 */

import type { AppBuilderComponentState, Project } from '@/types/base';


const mockCheckComponentSource = jest.fn();
const mockReadAppVersion = jest.fn();
const mockBuildDefaultRunnerDeps = jest.fn((..._args: unknown[]) => ({
    checkComponentSource: mockCheckComponentSource,
    readAppVersion: mockReadAppVersion,
}));
jest.mock('@/features/project-creation/services/appBuilderComponentRunnerDeps', () => ({
    buildDefaultRunnerDeps: (...a: unknown[]) => mockBuildDefaultRunnerDeps(...a),
    buildRunnerDepsContext: jest.fn(async () => ({})),
    resolveAppManagementAuth: jest.fn(),
}));

const mockUpdate = jest.fn();
jest.mock('@/features/app-builder/services/appBuilderRedeployRun', () => ({
    updateAppBuilderComponent: (...a: unknown[]) => mockUpdate(...a),
}));

const mockCatalog = jest.fn();
jest.mock('@/features/components/services/appBuilderComponentCatalogLoader', () => ({
    getAppBuilderComponentCatalog: () => mockCatalog(),
    getAppBuilderComponentEntry: jest.fn(),
    buildCustomIntegrationEntry: jest.fn(),
    entryFitsProjectAxes: jest.fn().mockReturnValue(true),
}));

jest.mock('@/core/di/serviceLocator', () => ({
    ServiceLocator: {
        getAuthenticationService: jest.fn(() => ({
            getTokenManager: () => ({ inspectToken: jest.fn(async () => ({ valid: false })) }),
            getCachedOrganization: jest.fn(),
        })),
        getCommandExecutor: jest.fn(() => ({ execute: jest.fn() })),
    },
}));

const mockEnsureAdobeIOAuth = jest.fn();
jest.mock('@/core/auth/adobeAuthGuard', () => ({
    ensureAdobeIOAuth: (...a: unknown[]) => mockEnsureAdobeIOAuth(...a),
}));
jest.mock('@/features/authentication/services/detectProjectOrgMismatch', () => ({
    detectProjectOrgMismatch: jest.fn().mockResolvedValue({ reachable: true }),
}));

jest.mock('@/features/dashboard/handlers/statusHandlers', () => ({
    handleRequestStatus: jest.fn().mockResolvedValue({ success: true }),
}));
const mockSendStatus = jest.fn();
const mockSendSnapshot = jest.fn();
const mockSendOperationProgress = jest.fn();
jest.mock('@/features/dashboard/commands/showDashboard', () => ({
    ProjectDashboardWebviewCommand: {
        refreshStatus: jest.fn(),
    },
}));
jest.mock('@/features/dashboard/services/projectPanelPushes', () => ({
    sendAppBuilderComponentStatusUpdate: (...a: unknown[]) => mockSendStatus(...a),
    sendAppBuilderComponentsSnapshot: (...a: unknown[]) => mockSendSnapshot(...a),
}));

// Below the mocks on purpose: they hoist above these imports. The shared wall
// comes before the subject, or the subject binds to the real modules first.
import { createDashboardProject, setupMocks } from './dashboardHandlers.testUtils';
import {
    handleCheckIntegrationUpdates,
    handleUpdateAppBuilderComponent,
} from '@/features/dashboard/handlers/integrationUpdateHandlers';
import { ErrorCode } from '@/types/errorCodes';

const SOURCE = { owner: 'skukla', repo: 'commerce-erp-integration', branch: 'main' };

function deployed(overrides: Partial<AppBuilderComponentState> = {}): AppBuilderComponentState {
    return { kind: 'integration', status: 'deployed', name: 'ERP integration', source: SOURCE, ...overrides };
}

function pairProject(erp: Partial<AppBuilderComponentState> = {}): Partial<Project> {
    return {
        appBuilderComponents: {
            'erp-integration': deployed(),
            'demo-erp': deployed({ kind: 'system', name: 'Nordwind', ...erp }),
        },
        componentInstances: {
            'erp-integration': { id: 'erp-integration', name: 'ERP integration', status: 'ready', path: '/p/erp-integration' },
            'demo-erp': { id: 'demo-erp', name: 'Nordwind', status: 'ready', path: '/p/demo-erp' },
        },
    };
}

/** setupMocks replaces the auth service; the guard's role check needs its answer back. */
function setup(overrides: Partial<Project>) {
    const mocks = setupMocks(overrides);
    // Progress goes back to the screen that started the operation: this records it.
    mocks.mockContext.sendMessage = async (type: string, payload?: unknown): Promise<void> => {
        if (type === 'operationProgress') mockSendOperationProgress(payload);
    };
    const { ServiceLocator } = require('@/core/di/serviceLocator');
    ServiceLocator.getAuthenticationService().testDeveloperPermissions = jest
        .fn()
        .mockResolvedValue({ hasPermissions: true });
    return mocks;
}

beforeEach(() => {
    jest.clearAllMocks();
    mockEnsureAdobeIOAuth.mockResolvedValue({ authenticated: true });
    mockCatalog.mockReturnValue([{ id: 'demo-erp', kind: 'system', boundTo: 'erp-integration' }]);
    mockCheckComponentSource.mockResolvedValue({ status: 'current' });
    mockReadAppVersion.mockResolvedValue(undefined);
    mockUpdate.mockResolvedValue({ success: true, detail: 'Updated the integration from a to b.' });
    mockBuildDefaultRunnerDeps.mockReturnValue({
        checkComponentSource: mockCheckComponentSource,
        readAppVersion: mockReadAppVersion,
    });
});

describe('handleCheckIntegrationUpdates', () => {
    it('records the updates it finds, saves, and refreshes the grid', async () => {
        const { mockContext, mockProject } = setup(pairProject());
        const onDisk = { ...createDashboardProject(pairProject()), name: 'Renamed meanwhile' };
        jest.mocked(mockContext.stateManager.loadProjectFromPath).mockResolvedValue(onDisk);
        mockCheckComponentSource.mockImplementation(async (path: string) =>
            path === '/p/demo-erp' ? { status: 'available', to: 'abc123' } : { status: 'current' },
        );

        const result = await handleCheckIntegrationUpdates(mockContext);

        expect(result).toEqual({
            success: true,
            data: {
                updates: [
                    { id: 'erp-integration', available: false },
                    { id: 'demo-erp', available: true },
                ],
            },
        });
        expect(mockCheckComponentSource).toHaveBeenCalledWith('/p/demo-erp', 'main', undefined);
        expect(mockProject.appBuilderComponents?.['demo-erp']?.updateAvailable?.commit).toBe('abc123');
        // Saved on the project as it is now, not on the copy the check read before its fetches.
        expect(mockContext.stateManager.saveProject).toHaveBeenCalledWith(onDisk);
        expect(onDisk.appBuilderComponents?.['demo-erp']?.updateAvailable?.commit).toBe('abc123');
        expect(mockSendSnapshot).toHaveBeenCalledTimes(1);
    });

    it.each([
        ['newer code', { deployedCommit: 'abc123' }],
        ['the same code again', { lastDeployed: '2026-12-03T12:00:00.000Z' }],
    ])('leaves an integration that was deployed meanwhile with %s as that deploy left it', async (_what, deploy) => {
        const { mockContext } = setup(pairProject());
        const onDisk = createDashboardProject(pairProject());
        const deployed = onDisk.appBuilderComponents?.['demo-erp'];
        if (deployed) Object.assign(deployed, deploy);
        jest.mocked(mockContext.stateManager.loadProjectFromPath).mockResolvedValue(onDisk);
        mockCheckComponentSource.mockImplementation(async (path: string) =>
            path === '/p/demo-erp' ? { status: 'available', to: 'abc123' } : { status: 'current' },
        );

        await handleCheckIntegrationUpdates(mockContext);

        expect(deployed).not.toHaveProperty('updateAvailable');
    });

    it('saves nothing and pushes nothing when no answer changed', async () => {
        const { mockContext } = setup(pairProject());

        await handleCheckIntegrationUpdates(mockContext);

        expect(mockContext.stateManager.saveProject).not.toHaveBeenCalled();
        expect(mockSendSnapshot).not.toHaveBeenCalled();
    });

    it('runs no Adobe guard: it reads only GitHub and the clones', async () => {
        const { mockContext } = setup(pairProject());

        await handleCheckIntegrationUpdates(mockContext);

        expect(mockEnsureAdobeIOAuth).not.toHaveBeenCalled();
    });

    it('answers a refusal when the check is not wired', async () => {
        const { mockContext } = setup(pairProject());
        mockBuildDefaultRunnerDeps.mockReturnValue({} as ReturnType<typeof mockBuildDefaultRunnerDeps>);

        await expect(handleCheckIntegrationUpdates(mockContext)).resolves.toEqual({
            success: false,
            error: 'Checking for updates is not available here.',
        });
    });
});

describe('handleUpdateAppBuilderComponent', () => {
    it('tells an agent why the app did not install into Commerce, beside what the update did', async () => {
        const { mockContext } = setup(pairProject());
        mockUpdate.mockResolvedValue({
            success: true,
            detail: 'Updated the integration from a to b.',
            agentDetail: 'subscribe answered 400',
        });

        const result = await handleUpdateAppBuilderComponent(mockContext, { id: 'erp-integration' });

        expect(result).toEqual({
            success: true,
            agentDetail: 'Updated the integration from a to b. subscribe answered 400',
        });
    });

    it('updates the integration through the runner and answers its agentDetail', async () => {
        const { mockContext, mockProject } = setup(pairProject());

        const result = await handleUpdateAppBuilderComponent(mockContext, { id: 'erp-integration' });

        expect(result).toEqual({ success: true, agentDetail: 'Updated the integration from a to b.' });
        expect(mockUpdate).toHaveBeenCalledTimes(1);
        expect(mockUpdate).toHaveBeenCalledWith(mockProject, 'erp-integration', expect.anything());
        expect(mockSendStatus).toHaveBeenCalledWith('erp-integration', 'deployed', undefined);
        expect(mockSendSnapshot).toHaveBeenCalled();
    });

    it('updates the ERP first when it has an update', async () => {
        const { mockContext } = setup(pairProject({ updateAvailable: { commit: 'abc', checkedAt: 'x' } }));

        await handleUpdateAppBuilderComponent(mockContext, { id: 'erp-integration' });

        expect(mockUpdate.mock.calls.map((call) => call[1])).toEqual(['demo-erp', 'erp-integration']);
    });

    it('follows the stored link, not the catalog, to the system it updates first', async () => {
        const { mockContext } = setup({
            appBuilderComponents: {
                'erp-integration': deployed({ systems: ['erp-b'] }),
                'erp-b': deployed({ kind: 'system', usedBy: 'erp-integration', updateAvailable: { commit: 'b', checkedAt: 'x' } }),
                'demo-erp': deployed({ kind: 'system', updateAvailable: { commit: 'a', checkedAt: 'x' } }),
            },
        });

        await handleUpdateAppBuilderComponent(mockContext, { id: 'erp-integration' });

        expect(mockUpdate.mock.calls.map((call) => call[1])).toEqual(['erp-b', 'erp-integration']);
    });

    it('leaves the integration alone when the ERP update fails', async () => {
        const { mockContext } = setup(pairProject({ updateAvailable: { commit: 'abc', checkedAt: 'x' } }));
        mockUpdate.mockResolvedValueOnce({ success: false, error: 'npm ERR! ERESOLVE' });

        const result = await handleUpdateAppBuilderComponent(mockContext, { id: 'erp-integration' });

        expect(result).toEqual({
            success: false,
            error: 'Nordwind did not update, so ERP integration was left as it is: npm ERR! ERESOLVE',
            code: undefined,
        });
        expect(mockUpdate).toHaveBeenCalledTimes(1);
        expect(mockSendStatus).toHaveBeenCalledWith('demo-erp', 'error', 'npm ERR! ERESOLVE');
    });

    // The pair updates as a unit from EITHER card (owner, 2026-09-18): its code
    // changes together, and updating one half leaves a mismatch nothing warns about.
    it("from the ERP's card: the ERP, then the integration when it has newer code too", async () => {
        const { mockContext } = setup({
            ...pairProject({ updateAvailable: { commit: 'abc', checkedAt: 'x' } }),
            appBuilderComponents: {
                'erp-integration': deployed({ updateAvailable: { commit: 'def', checkedAt: 'x' } }),
                'demo-erp': deployed({ kind: 'system', name: 'Nordwind', updateAvailable: { commit: 'abc', checkedAt: 'x' } }),
            },
        });

        await handleUpdateAppBuilderComponent(mockContext, { id: 'demo-erp' });

        expect(mockUpdate.mock.calls.map((call) => call[1])).toEqual(['demo-erp', 'erp-integration']);
    });

    it("from the ERP's card: the ERP alone when the integration has nothing newer", async () => {
        const { mockContext } = setup(pairProject({ updateAvailable: { commit: 'abc', checkedAt: 'x' } }));

        await handleUpdateAppBuilderComponent(mockContext, { id: 'demo-erp' });

        expect(mockUpdate.mock.calls.map((call) => call[1])).toEqual(['demo-erp']);
    });

    it('a card whose last deploy failed can update: Update does Retry\'s job too', async () => {
        const { mockContext } = setup({
            ...pairProject(),
            appBuilderComponents: {
                'erp-integration': deployed({ status: 'error', updateAvailable: { commit: 'def', checkedAt: 'x' } }),
                'demo-erp': deployed({ kind: 'system', name: 'Nordwind', status: 'error' }),
            },
        });

        const result = await handleUpdateAppBuilderComponent(mockContext, { id: 'erp-integration' });

        expect(result.success).toBe(true);
        expect(mockUpdate.mock.calls.map((call) => call[1])).toEqual(['demo-erp', 'erp-integration']);
    });

    it('redeploys the ERP first when its last deploy failed, even with nothing newer', async () => {
        // Bodea, 2026-09-18: an earlier Update fetched the ERP's code and then
        // failed to deploy. The ERP had no update left to record, so a pair update
        // skipped it and left its card failed.
        const { mockContext } = setup({
            ...pairProject(),
            appBuilderComponents: {
                'erp-integration': deployed({ status: 'error', updateAvailable: { commit: 'def', checkedAt: 'x' } }),
                'demo-erp': deployed({ kind: 'system', name: 'Nordwind', status: 'error' }),
            },
        });

        await handleUpdateAppBuilderComponent(mockContext, { id: 'erp-integration' });

        expect(mockUpdate.mock.calls.map((call) => call[1])).toEqual(['demo-erp', 'erp-integration']);
    });

    it('every card the click covers says so at once: the rest wait their turn', async () => {
        const { mockContext } = setup(pairProject({ updateAvailable: { commit: 'abc', checkedAt: 'x' } }));
        const seen: unknown[][] = [];
        mockSendStatus.mockImplementation((...args: unknown[]) => { seen.push(args.slice(0, 3)); });

        await handleUpdateAppBuilderComponent(mockContext, { id: 'erp-integration' });

        const waiting = seen.findIndex((call) => call[0] === 'erp-integration' && call[2] === 'Waiting to update');
        const erpUpdating = seen.findIndex((call) => call[0] === 'demo-erp' && call[2] === 'Updating');
        const integrationUpdating = seen.findIndex((call) => call[0] === 'erp-integration' && call[2] === 'Updating');
        expect(waiting).toBeGreaterThanOrEqual(0);
        expect(waiting).toBeLessThan(erpUpdating);
        expect(erpUpdating).toBeLessThan(integrationUpdating);
    });

    it('a failed ERP update returns the waiting integration to its own status, saying why', async () => {
        const { mockContext } = setup(pairProject({ updateAvailable: { commit: 'abc', checkedAt: 'x' } }));
        mockUpdate.mockResolvedValueOnce({ success: false, error: 'npm ERR! ERESOLVE' });

        await handleUpdateAppBuilderComponent(mockContext, { id: 'erp-integration' });

        expect(mockSendStatus).toHaveBeenCalledWith(
            'erp-integration',
            'deployed',
            'Left as it is: Nordwind did not update.',
        );
    });

    it("passes the runner's refusal through, with the row in error", async () => {
        const { mockContext } = setup(pairProject());
        mockUpdate.mockResolvedValue({ success: false, error: 'The folder has changes of its own (a.js).' });

        const result = await handleUpdateAppBuilderComponent(mockContext, { id: 'erp-integration' });

        expect(result).toMatchObject({ success: false, error: 'The folder has changes of its own (a.js).' });
        expect(mockSendStatus).toHaveBeenLastCalledWith(
            'erp-integration',
            'error',
            'The folder has changes of its own (a.js).',
        );
    });

    it('a failed guard blocks before anything updates', async () => {
        const { mockContext } = setup(pairProject());
        mockEnsureAdobeIOAuth.mockResolvedValue({ authenticated: false });

        const result = await handleUpdateAppBuilderComponent(mockContext, { id: 'erp-integration' });

        expect(result.code).toBe(ErrorCode.AUTH_REQUIRED);
        expect(mockUpdate).not.toHaveBeenCalled();
    });

    it('refuses an undeployed integration, an unknown id and a missing id', async () => {
        const { mockContext } = setup({
            appBuilderComponents: {
                broken: deployed({ status: 'not-deployed' }),
            },
        });

        await expect(handleUpdateAppBuilderComponent(mockContext, { id: 'broken' })).resolves.toMatchObject({
            success: false,
            code: ErrorCode.INVALID_OPERATION,
        });
        await expect(handleUpdateAppBuilderComponent(mockContext, { id: 'nope' })).resolves.toMatchObject({
            code: ErrorCode.PROJECT_NOT_FOUND,
        });
        await expect(handleUpdateAppBuilderComponent(mockContext, {})).resolves.toMatchObject({
            code: ErrorCode.CONFIG_INVALID,
        });
        expect(mockUpdate).not.toHaveBeenCalled();
    });
});

/** The real builder hands its progress reporter on as the deps' `onProgress`; so does this. */
function keepReporter(): void {
    mockBuildDefaultRunnerDeps.mockImplementation((...args: unknown[]) => ({
        checkComponentSource: mockCheckComponentSource,
        readAppVersion: mockReadAppVersion,
        onProgress: args[1],
    }));
}

// PL-59, adopted when develop merged in: an Update started on the integrations
// screen narrates to its modal, like Deploy, Install and Remove.
describe('handleUpdateAppBuilderComponent — started from the integrations screen', () => {
    it('runs in the modal, ends there, and opens no notification', async () => {
        const vscode = jest.requireMock('vscode') as { window: { withProgress: (...args: unknown[]) => unknown } };
        const withProgress = jest.spyOn(vscode.window, 'withProgress');
        const { mockContext } = setup(pairProject());

        await handleUpdateAppBuilderComponent(mockContext, { id: 'erp-integration', progress: 'modal' });

        expect(mockSendOperationProgress).toHaveBeenNthCalledWith(1, {
            id: 'erp-integration',
            state: 'running',
            startedAt: expect.any(Number),
        });
        expect(mockSendOperationProgress).toHaveBeenLastCalledWith(
            expect.objectContaining({ id: 'erp-integration', state: 'succeeded' }),
        );
        expect(withProgress).not.toHaveBeenCalled();
    });

    it('says which of the pair each update is on: the ERP 1 of 2, the integration 2 of 2', async () => {
        keepReporter();
        const { mockContext } = setup(pairProject({ updateAvailable: { commit: 'abc', checkedAt: 'x' } }));
        mockUpdate.mockImplementation(async (_project, _id, deps: { onProgress?: (m: string) => void }) => {
            deps.onProgress?.('Deploying the app');
            return { success: true, detail: 'done' };
        });

        await handleUpdateAppBuilderComponent(mockContext, { id: 'erp-integration', progress: 'modal' });

        const positions = mockSendOperationProgress.mock.calls
            .map(([payload]) => payload)
            .filter((payload) => payload.stage === 'Deploying the app')
            .map((payload) => payload.position);
        expect(positions).toEqual([
            { index: 1, total: 2, name: 'Nordwind' },
            { index: 2, total: 2, name: 'ERP integration' },
        ]);
    });

    it('a single update carries no count', async () => {
        keepReporter();
        const { mockContext } = setup(pairProject());
        mockUpdate.mockImplementation(async (_project, _id, deps: { onProgress?: (m: string) => void }) => {
            deps.onProgress?.('Deploying the app');
            return { success: true, detail: 'done' };
        });

        await handleUpdateAppBuilderComponent(mockContext, { id: 'erp-integration', progress: 'modal' });

        const running = mockSendOperationProgress.mock.calls
            .map(([payload]) => payload)
            .filter((payload) => payload.stage === 'Deploying the app');
        expect(running).toHaveLength(1);
        expect(running[0].position).toBeUndefined();
    });

    it('ends the modal with the refusal when the card cannot update', async () => {
        const { mockContext } = setup({
            appBuilderComponents: { 'erp-integration': deployed({ status: 'not-deployed' }) },
        });

        await handleUpdateAppBuilderComponent(mockContext, { id: 'erp-integration', progress: 'modal' });

        expect(mockSendOperationProgress).toHaveBeenLastCalledWith({
            id: 'erp-integration',
            state: 'failed',
            error: '"erp-integration" is not deployed; deploy it instead of updating it.',
            startedAt: expect.any(Number),
            tookMs: expect.any(Number),
        });
    });
});

// AB-73: the extension's update check runs the same check and the same pair
// update for ANY project, through these two boundary functions.
describe('checkProjectIntegrationUpdates and updateIntegrationPairFor — a project that is not the open one', () => {
    const { checkProjectIntegrationUpdates, updateIntegrationPairFor, integrationUpdateProbe } =
        jest.requireActual('@/features/dashboard/handlers/integrationUpdateHandlers');

    function otherProject(): Project {
        return {
            ...createDashboardProject(pairProject({ updateAvailable: { commit: 'abc', checkedAt: 'x' } })),
            name: 'Other',
            path: '/p/other',
        };
    }

    it('the check records the answer in place without making the project current', async () => {
        const { mockContext } = setup(pairProject());
        const other = otherProject();
        const onDisk = otherProject();
        jest.mocked(mockContext.stateManager.loadProjectFromPath).mockResolvedValue(onDisk);
        mockCheckComponentSource.mockResolvedValue({ status: 'available', to: 'def456' });

        const checked = await checkProjectIntegrationUpdates(mockContext, other);

        expect(checked?.reports.map((r: { id: string; available: boolean }) => r.available)).toEqual([true, true]);
        expect(other.appBuilderComponents?.['erp-integration']?.updateAvailable?.commit).toBe('def456');
        expect(onDisk.appBuilderComponents?.['erp-integration']?.updateAvailable?.commit).toBe('def456');
        expect(mockContext.stateManager.saveProjectConfigOnly).toHaveBeenCalledWith(onDisk);
        expect(mockContext.stateManager.saveProject).not.toHaveBeenCalled();
    });

    it('the probe answers from the check and the org step of the guard chain', async () => {
        const { mockContext } = setup(pairProject());
        const { detectProjectOrgMismatch } = jest.requireMock('@/features/authentication/services/detectProjectOrgMismatch');
        detectProjectOrgMismatch.mockResolvedValueOnce({ reachable: false });

        const probe = integrationUpdateProbe(mockContext);
        const other = otherProject();

        expect(await probe.inOtherOrg(other)).toBe(true);
        expect(detectProjectOrgMismatch).toHaveBeenLastCalledWith(expect.anything(), other, mockContext.logger);
        expect(await probe.check(otherProject())).toMatchObject({ reports: expect.any(Array) });
    });

    it('the probe leaves a pair selectable when the org step cannot tell, so the full chain decides at apply', async () => {
        const { mockContext } = setup(pairProject());
        const { detectProjectOrgMismatch } = jest.requireMock('@/features/authentication/services/detectProjectOrgMismatch');
        detectProjectOrgMismatch.mockResolvedValueOnce(undefined);

        expect(await integrationUpdateProbe(mockContext).inOtherOrg(otherProject())).toBe(false);
    });

    // The check runs when the window loads, before the SC has asked for anything. The
    // org list's ordinary read falls back to `aio console org list`, which opens a
    // browser to sign in when the session has expired (2026-10-11: a reload re-signed
    // the owner in unasked). So the ARGUMENT is what matters here, and the real
    // detector is driven with it: a mocked detector answers the same whatever it is
    // handed, which is how the wrong read went unnoticed.
    describe('the probe reads the org list without ever opening a browser', () => {
        const actual = jest.requireActual('@/features/authentication/services/detectProjectOrgMismatch');
        const { detectProjectOrgMismatch } = jest.requireMock(
            '@/features/authentication/services/detectProjectOrgMismatch',
        );

        function authManagerReaching(orgs: Array<{ id: string; code: string; name: string }> | undefined) {
            const getOrganizations = jest.fn(async () => {
                throw new Error('the browser-capable read was used');
            });
            const getOrganizationsSdkOnly = jest.fn(async () => orgs);
            const authManager = {
                getOrganizations,
                getEntityServices: async () => ({ orgReads: { getOrganizationsSdkOnly } }),
            };
            return { authManager, getOrganizations, getOrganizationsSdkOnly };
        }

        function contextWith(authManager: unknown) {
            const { mockContext } = setup(pairProject());
            (mockContext as { authManager?: unknown }).authManager = authManager;
            return mockContext;
        }

        function projectInOrg(organization: string): Project {
            const project = otherProject();
            project.adobe = { ...project.adobe, organization };
            return project;
        }

        it('says a project is in another org from the SDK-only list', async () => {
            const { authManager, getOrganizations, getOrganizationsSdkOnly } = authManagerReaching([
                { id: 'ORG-A', code: 'ORG-A@AdobeOrg', name: 'Org A' },
            ]);
            detectProjectOrgMismatch.mockImplementationOnce(actual.detectProjectOrgMismatch);

            const inOtherOrg = await integrationUpdateProbe(contextWith(authManager)).inOtherOrg(projectInOrg('ORG-B'));

            expect(inOtherOrg).toBe(true);
            expect(getOrganizationsSdkOnly).toHaveBeenCalledTimes(1);
            expect(getOrganizations).not.toHaveBeenCalled();
        });

        it('says a project is in this org from the SDK-only list', async () => {
            const { authManager, getOrganizations } = authManagerReaching([
                { id: 'ORG-A', code: 'ORG-A@AdobeOrg', name: 'Org A' },
            ]);
            detectProjectOrgMismatch.mockImplementationOnce(actual.detectProjectOrgMismatch);

            const inOtherOrg = await integrationUpdateProbe(contextWith(authManager)).inOtherOrg(projectInOrg('ORG-A'));

            expect(inOtherOrg).toBe(false);
            expect(getOrganizations).not.toHaveBeenCalled();
        });

        it('cannot tell when the session has expired, and still asks for no sign-in', async () => {
            const { authManager, getOrganizations } = authManagerReaching(undefined);
            detectProjectOrgMismatch.mockImplementationOnce(actual.detectProjectOrgMismatch);

            const inOtherOrg = await integrationUpdateProbe(contextWith(authManager)).inOtherOrg(projectInOrg('ORG-B'));

            expect(inOtherOrg).toBe(false);
            expect(getOrganizations).not.toHaveBeenCalled();
        });
    });

    it('the pair update runs the guards, updates in order, saves in place, and telegraphs no rows of the open project', async () => {
        const { mockContext } = setup(pairProject());
        const other = otherProject();
        const report = jest.fn();

        const result = await updateIntegrationPairFor(mockContext, other, 'erp-integration', report);

        expect(result).toEqual({ success: true, detail: 'Updated the integration from a to b.' });
        expect(mockEnsureAdobeIOAuth).toHaveBeenCalledTimes(1);
        expect(mockUpdate.mock.calls.map((call) => [call[0], call[1]])).toEqual([[other, 'demo-erp'], [other, 'erp-integration']]);
        expect(mockSendStatus).not.toHaveBeenCalled();
        // The other project's record is saved in place, never made current.
        const depsCtx = mockBuildDefaultRunnerDeps.mock.calls[0][0] as { saveProject: (p: Project) => Promise<void> };
        await depsCtx.saveProject(other);
        expect(mockContext.stateManager.saveProjectConfigOnly).toHaveBeenCalledWith(other);
        expect(mockContext.stateManager.saveProject).not.toHaveBeenCalled();
    });

    it('a failed guard refuses before anything updates, in the guard\'s own words', async () => {
        const { mockContext } = setup(pairProject());
        const { detectProjectOrgMismatch } = jest.requireMock('@/features/authentication/services/detectProjectOrgMismatch');
        detectProjectOrgMismatch.mockResolvedValueOnce({ reachable: false });

        const result = await updateIntegrationPairFor(mockContext, otherProject(), 'erp-integration', jest.fn());

        expect(result).toMatchObject({ success: false, blocked: true, error: expect.stringContaining('different Adobe organization') });
        expect(mockUpdate).not.toHaveBeenCalled();
    });
});
