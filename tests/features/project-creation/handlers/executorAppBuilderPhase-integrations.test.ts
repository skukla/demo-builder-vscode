/**
 * RENAMED from `executor.appBuilderIntegrations.test.ts` on 2026-09-07 (PL-45): these tests
 * exercise symbols defined in `executorAppBuilderPhase.ts`, and the old filename
 * paired the suite with `executor.ts`, which only re-exports them —
 * so every kill was credited to a module these tests never constrain.
 * The import now names the declaring module directly.
 * The suite's own description follows.
 */

/**
 * Executor - App Builder Integrations Phase
 *
 * Unit tests for `executeAppBuilderIntegrationsPhase` — the creation-flow phase
 * that deploys each selected App Builder "integration" via the SHARED Model B
 * runner (`addAppBuilderComponent`). Mesh-kind selections install through the
 * mesh phase and MUST be excluded here.
 *
 * Every external boundary is mocked (catalog loader, runner, deps factory,
 * ServiceLocator permission gate) — no live Adobe/aio/git calls. Written BEFORE
 * the phase exists (strict RED).
 */

// ---- catalog loader (entry resolution) -------------------------------------
const mockGetAppBuilderComponentEntry = jest.fn();
const mockBuildCustomIntegrationEntry = jest.fn();
jest.mock('@/features/components/services/appBuilderComponentCatalogLoader', () => ({
    getAppBuilderComponentEntry: (...a: unknown[]) => mockGetAppBuilderComponentEntry(...a),
    buildCustomIntegrationEntry: (...a: unknown[]) => mockBuildCustomIntegrationEntry(...a),
    // The replace-first check reads the pair's bound system from here; none for these entries.
    getAppBuilderComponentCatalog: () => [],
}));

// ---- Model B runner (the live engine — fully mocked) -----------------------
const mockAddAppBuilderComponent = jest.fn();
const mockRemoveAppBuilderComponent = jest.fn();
jest.mock('@/features/app-builder/services/appBuilderAddRun', () => ({
    addAppBuilderComponent: (...a: unknown[]) => mockAddAppBuilderComponent(...a),
}));
jest.mock('@/features/app-builder/services/appBuilderRemoveRun', () => ({
    removeAppBuilderComponent: (...a: unknown[]) => mockRemoveAppBuilderComponent(...a),
}));

// ---- runner deps factory + context builder ---------------------------------
const mockBuildDefaultRunnerDeps = jest.fn(() => ({ _deps: true }));
const mockBuildRunnerDepsContext = jest.fn(async () => ({ _ctx: true }));
jest.mock('@/features/project-creation/services/appBuilderComponentRunnerDeps', () => ({
    buildDefaultRunnerDeps: (...a: unknown[]) => mockBuildDefaultRunnerDeps(...(a as [])),
    buildRunnerDepsContext: (...a: unknown[]) => mockBuildRunnerDepsContext(...(a as [])),
}));

// ---- permission gate -------------------------------------------------------
const mockTestDeveloperPermissions = jest.fn();
// Stable identities: the runner-deps context is asserted BY REFERENCE below, so
// each locator call has to hand back the same object the handler should forward.
const mockCommandExecutor = { execute: jest.fn() };
const mockAuthService = { testDeveloperPermissions: mockTestDeveloperPermissions };
jest.mock('@/core/di/serviceLocator', () => ({
    ServiceLocator: {
        getAuthenticationService: () => mockAuthService,
        // ADR-015 (2026-08-28): the handler resolves these when assembling
        // runner deps, so the module mock must answer them.
        getCommandExecutor: () => mockCommandExecutor,
    },
}));

import { createMockHandlerContext } from '../../../helpers/handlerContextTestHelpers';
import { reportPhase, withPhaseSinks } from '@/core/utils/agentPhaseChannel';
import { creationReporter } from '@/features/project-creation/handlers/creationProgress';
import { stepFailureOfError } from '@/features/project-creation/services/stepFailure';
import { OPERATION_STAGES } from '@/core/utils/operationStages';
import { createMockProject } from '../../../helpers/projectFake';
import { createMockStateManager } from '../../../helpers/stateManagerFake';
import type { Project } from '@/types/base';
import {
    executeAppBuilderIntegrationsPhase,
    creationConfig as config,
    INTEGRATION_ENTRY,
    MESH_ENTRY,
} from './executorAppBuilderPhase.testUtils';
import { plain } from '@/core/utils/plainText';

const context = createMockHandlerContext();
const project = createMockProject({ name: 'demo' });
const progressTracker = jest.fn();

beforeEach(() => {
    jest.clearAllMocks();
    mockAddAppBuilderComponent.mockResolvedValue({ success: true });
    mockTestDeveloperPermissions.mockResolvedValue({ hasPermissions: true });
});

describe('executeAppBuilderIntegrationsPhase', () => {
    it('is a no-op when no integration ids are selected (no permission check)', async () => {
        await executeAppBuilderIntegrationsPhase(
            context,
            project,
            config({ selectedAppBuilderComponents: [] }),
            progressTracker
        );

        expect(mockAddAppBuilderComponent).not.toHaveBeenCalled();
        expect(mockTestDeveloperPermissions).not.toHaveBeenCalled();
    });

    it('deploys a single catalog integration via addAppBuilderComponent', async () => {
        mockGetAppBuilderComponentEntry.mockReturnValue(INTEGRATION_ENTRY);

        await executeAppBuilderIntegrationsPhase(
            context,
            project,
            config({ selectedAppBuilderComponents: ['erp-sync'] }),
            progressTracker
        );

        expect(mockTestDeveloperPermissions).toHaveBeenCalledTimes(1);
        // The runner deps are built ONCE from the located services — an empty
        // context here strands the runner with no auth or command executor.
        expect(mockBuildRunnerDepsContext).toHaveBeenCalledWith(context, project, {
            authManager: mockAuthService,
            commandManager: mockCommandExecutor,
        });
        expect(mockBuildDefaultRunnerDeps).toHaveBeenCalledWith({ _ctx: true }, expect.any(Function));
        expect(mockAddAppBuilderComponent).toHaveBeenCalledTimes(1);
        expect(mockAddAppBuilderComponent).toHaveBeenCalledWith(
            project,
            INTEGRATION_ENTRY,
            expect.anything()
        );
        // The API subscribe (union reconcile, inside the runner) is communicated.
        expect(progressTracker).toHaveBeenCalledWith(
            OPERATION_STAGES.deployingIntegrations.label,
            expect.any(Number),
            'Enabling APIs'
        );
    });

    it('resolves a custom-source id via buildCustomIntegrationEntry and deploys it', async () => {
        mockGetAppBuilderComponentEntry.mockReturnValue(undefined);
        const customEntry = { ...INTEGRATION_ENTRY, id: 'owner-custom-app' };
        mockBuildCustomIntegrationEntry.mockReturnValue(customEntry);

        await executeAppBuilderIntegrationsPhase(
            context,
            project,
            config({
                selectedAppBuilderComponents: ['owner-custom-app'],
                appBuilderComponentSources: {
                    'owner-custom-app': { owner: 'owner', repo: 'custom-app' },
                },
            }),
            progressTracker
        );

        // The sources-map key travels as the explicit instance id (shell instancing).
        expect(mockBuildCustomIntegrationEntry).toHaveBeenCalledWith(
            { owner: 'owner', repo: 'custom-app' },
            'owner-custom-app'
        );
        expect(mockAddAppBuilderComponent).toHaveBeenCalledWith(
            project,
            customEntry,
            expect.anything()
        );
    });

    it('deploys TWO shell-sourced instances under distinct ids and names', async () => {
        mockGetAppBuilderComponentEntry.mockReturnValue(undefined);
        // Pass-through mirroring the real builder's instance-identity contract.
        mockBuildCustomIntegrationEntry.mockImplementation((source, id) => ({
            id,
            name:
                (source as { name?: string; repo: string }).name ??
                (source as { repo: string }).repo,
            description: '',
            kind: 'integration' as const,
            source,
        }));

        await executeAppBuilderIntegrationsPhase(
            context,
            project,
            config({
                selectedAppBuilderComponents: ['order-sync', 'firefly-image-gen'],
                appBuilderComponentSources: {
                    'order-sync': {
                        owner: 'skukla',
                        repo: 'app-builder-shell',
                        name: 'Order Sync',
                    },
                    'firefly-image-gen': {
                        owner: 'skukla',
                        repo: 'app-builder-shell',
                        name: 'Firefly Image Gen',
                    },
                },
            }),
            progressTracker
        );

        expect(mockBuildCustomIntegrationEntry).toHaveBeenCalledWith(
            { owner: 'skukla', repo: 'app-builder-shell', name: 'Order Sync' },
            'order-sync'
        );
        expect(mockBuildCustomIntegrationEntry).toHaveBeenCalledWith(
            { owner: 'skukla', repo: 'app-builder-shell', name: 'Firefly Image Gen' },
            'firefly-image-gen'
        );
        expect(mockAddAppBuilderComponent).toHaveBeenCalledTimes(2);
        const deployedEntries = mockAddAppBuilderComponent.mock.calls.map(
            (c) => c[1] as { id: string; name: string; kind: string }
        );
        expect(deployedEntries).toEqual([
            expect.objectContaining({ id: 'order-sync', name: 'Order Sync', kind: 'integration' }),
            expect.objectContaining({
                id: 'firefly-image-gen',
                name: 'Firefly Image Gen',
                kind: 'integration',
            }),
        ]);
    });

    it('excludes a mesh-kind selection (deploys nothing)', async () => {
        mockGetAppBuilderComponentEntry.mockReturnValue(MESH_ENTRY);

        await executeAppBuilderIntegrationsPhase(
            context,
            project,
            config({ selectedAppBuilderComponents: ['commerce-paas-mesh'] }),
            progressTracker
        );

        expect(mockAddAppBuilderComponent).not.toHaveBeenCalled();
        expect(mockTestDeveloperPermissions).not.toHaveBeenCalled();
    });

    it('throws when the developer-permission gate fails (never calls the runner)', async () => {
        mockGetAppBuilderComponentEntry.mockReturnValue(INTEGRATION_ENTRY);
        mockTestDeveloperPermissions.mockResolvedValue({
            hasPermissions: false,
            error: 'Developer access required',
        });

        await expect(
            executeAppBuilderIntegrationsPhase(
                context,
                project,
                config({ selectedAppBuilderComponents: ['erp-sync'] }),
                progressTracker
            )
        ).rejects.toThrow('Developer access required');

        expect(mockAddAppBuilderComponent).not.toHaveBeenCalled();
    });

    it("throws our sentence with the run's own words behind it, which the pause offers Retry by", async () => {
        mockGetAppBuilderComponentEntry.mockReturnValue(INTEGRATION_ENTRY);
        mockAddAppBuilderComponent.mockResolvedValue({
            success: false,
            error: "The app didn't deploy.",
            agentDetail: 'aio app deploy timed out',
        });

        const thrown = await executeAppBuilderIntegrationsPhase(
            context,
            project,
            config({ selectedAppBuilderComponents: ['erp-sync'] }),
            progressTracker
        ).catch((error: unknown) => error);

        expect(stepFailureOfError(thrown, plain('The step failed'))).toMatchObject({
            reason: "The app didn't deploy.",
            retryable: true,
            agentDetail: 'aio app deploy timed out',
        });
    });

    it('throws with the runner error when a deployment fails', async () => {
        mockGetAppBuilderComponentEntry.mockReturnValue(INTEGRATION_ENTRY);
        mockAddAppBuilderComponent.mockResolvedValue({ success: false, error: 'clone failed' });

        await expect(
            executeAppBuilderIntegrationsPhase(
                context,
                project,
                config({ selectedAppBuilderComponents: ['erp-sync'] }),
                progressTracker
            )
        ).rejects.toThrow('clone failed');
    });

    // Folded into one numbered step (owner, 2026-10-16: "Fold"): line 1 is the step
    // creation is on, and each integration's own step is line 2, under its name.
    describe('integration deploys fold into the one creation step', () => {
        type Report = (stage: string, step?: string, position?: { index: number; total: number; name?: string }) => void;
        const runnerReport = (): Report => (mockBuildDefaultRunnerDeps.mock.calls[0] as unknown[])[1] as Report;

        it("shows the integration's own step on line 2, under its name", async () => {
            mockGetAppBuilderComponentEntry.mockReturnValue(INTEGRATION_ENTRY);
            mockAddAppBuilderComponent.mockImplementation(async () => {
                runnerReport()(OPERATION_STAGES.deployingApp.label);
                return { success: true };
            });

            await executeAppBuilderIntegrationsPhase(context, project, config({ selectedAppBuilderComponents: ['erp-sync'] }), progressTracker);

            expect(progressTracker).toHaveBeenLastCalledWith(
                OPERATION_STAGES.deployingIntegrations.label,
                expect.any(Number),
                `${INTEGRATION_ENTRY.name}: ${OPERATION_STAGES.deployingApp.label}`,
            );
        });

        it('names the member of a pair the runner is on, and the moment it reports', async () => {
            mockGetAppBuilderComponentEntry.mockReturnValue(INTEGRATION_ENTRY);
            mockAddAppBuilderComponent.mockImplementation(async () => {
                runnerReport()(OPERATION_STAGES.installingIntoCommerce.label, 'Registering webhooks', {
                    index: 2,
                    total: 2,
                    name: 'Tailspin ERP',
                });
                return { success: true };
            });

            await executeAppBuilderIntegrationsPhase(context, project, config({ selectedAppBuilderComponents: ['erp-sync'] }), progressTracker);

            expect(progressTracker).toHaveBeenLastCalledWith(
                OPERATION_STAGES.deployingIntegrations.label,
                expect.any(Number),
                'Tailspin ERP: Registering webhooks',
            );
        });

        it('shows a plain line from deeper in under the integration it is for', async () => {
            mockGetAppBuilderComponentEntry.mockReturnValue(INTEGRATION_ENTRY);
            mockAddAppBuilderComponent.mockImplementation(async () => {
                runnerReport()(OPERATION_STAGES.loadingErpDemoData.label);
                reportPhase('Reading Commerce companies');
                return { success: true };
            });

            await executeAppBuilderIntegrationsPhase(context, project, config({ selectedAppBuilderComponents: ['erp-sync'] }), progressTracker);

            expect(progressTracker).toHaveBeenLastCalledWith(
                OPERATION_STAGES.deployingIntegrations.label,
                expect.any(Number),
                `${INTEGRATION_ENTRY.name}: Reading Commerce companies`,
            );
        });

        it('never reports a step other than the one creation is on', async () => {
            mockGetAppBuilderComponentEntry.mockReturnValue(INTEGRATION_ENTRY);
            mockAddAppBuilderComponent.mockImplementation(async () => {
                runnerReport()(OPERATION_STAGES.subscribingApis.label);
                runnerReport()(OPERATION_STAGES.deployingApp.label, 'Running aio app deploy');
                reportPhase('Uploading actions');
                return { success: true };
            });

            await executeAppBuilderIntegrationsPhase(context, project, config({ selectedAppBuilderComponents: ['erp-sync'] }), progressTracker);

            const steps = new Set(progressTracker.mock.calls.map((call) => call[0]));
            expect([...steps]).toStrictEqual([OPERATION_STAGES.deployingIntegrations.label]);
        });

        it('drops a plain line that arrives before any step has started', async () => {
            mockGetAppBuilderComponentEntry.mockReturnValue(INTEGRATION_ENTRY);
            mockAddAppBuilderComponent.mockImplementation(async () => {
                reportPhase('Reading Commerce companies');
                return { success: true };
            });

            await executeAppBuilderIntegrationsPhase(context, project, config({ selectedAppBuilderComponents: ['erp-sync'] }), progressTracker);

            // Nothing to file it under, so the screen keeps the phase's own two lines.
            expect(progressTracker.mock.calls.map((call) => call[2])).toStrictEqual([
                'Enabling APIs',
                'Deploying ERP Sync',
            ]);
        });

        // With creation's own reporter, which also tells an agent: what it tells the
        // agent must not come back round as a line from deeper in.
        it('numbers the step on the creation screen, and tells the agent each line once', async () => {
            mockGetAppBuilderComponentEntry.mockReturnValue(INTEGRATION_ENTRY);
            mockAddAppBuilderComponent.mockImplementation(async () => {
                runnerReport()(OPERATION_STAGES.deployingApp.label);
                return { success: true };
            });
            const sendMessage = jest.fn().mockResolvedValue(undefined);
            const creation = creationReporter(sendMessage, 0);
            creation.numberFrom([OPERATION_STAGES.settingUpProject.label, OPERATION_STAGES.deployingIntegrations.label]);
            const agent: string[] = [];

            await withPhaseSinks([(line) => agent.push(line)], () =>
                executeAppBuilderIntegrationsPhase(context, project, config({ selectedAppBuilderComponents: ['erp-sync'] }), creation.report),
            );

            expect(sendMessage).toHaveBeenLastCalledWith('creationProgress', expect.objectContaining({
                currentOperation: OPERATION_STAGES.deployingIntegrations.label,
                message: `${INTEGRATION_ENTRY.name}: ${OPERATION_STAGES.deployingApp.label}`,
                position: { index: 2, total: 2 },
            }));
            expect(agent).toStrictEqual([
                'Deploying integrations (2 of 2) — Enabling APIs',
                'Deploying integrations (2 of 2) — Deploying ERP Sync',
                `Deploying integrations (2 of 2) — ${INTEGRATION_ENTRY.name}: ${OPERATION_STAGES.deployingApp.label}`,
            ]);
        });
    });

    // A copied project deploys its integrations here, into the Adobe project its original
    // already deployed to (owner, 2026-10-08): the original's same-named deployment goes first.
    describe('a same-named deployment another local project put into the same Adobe project', () => {
        function other(name: string, adobeProjectId = project.adobe?.projectId): Project {
            return createMockProject({
                name: 'tailspin',
                path: '/projects/tailspin',
                adobe: { projectId: adobeProjectId, organization: 'org' },
                appBuilderComponents: {
                    'erp-sync': { kind: 'integration', status: 'deployed', name, source: { owner: 'acme', repo: 'erp-sync' } },
                },
            });
        }

        function contextWith(held: Project) {
            return createMockHandlerContext({
                stateManager: createMockStateManager({
                    getAllProjects: jest.fn().mockResolvedValue([{ name: held.name, path: held.path, lastModified: new Date() }]),
                    loadProjectFromPath: jest.fn().mockResolvedValue(held),
                }),
            });
        }

        beforeEach(() => {
            mockGetAppBuilderComponentEntry.mockReturnValue(INTEGRATION_ENTRY);
            mockRemoveAppBuilderComponent.mockResolvedValue({ success: true });
        });

        it('removes it from that project before this one deploys', async () => {
            const held = other('ERP Sync');

            await executeAppBuilderIntegrationsPhase(contextWith(held), project, config({ selectedAppBuilderComponents: ['erp-sync'] }), progressTracker);

            expect(mockRemoveAppBuilderComponent).toHaveBeenCalledWith(held, 'erp-sync', expect.anything());
            expect(mockRemoveAppBuilderComponent.mock.invocationCallOrder[0]).toBeLessThan(
                mockAddAppBuilderComponent.mock.invocationCallOrder[0],
            );
        });

        it('fails the creation, with the reason, when that removal did not finish', async () => {
            mockRemoveAppBuilderComponent.mockResolvedValue({ success: false, error: 'Nothing was removed.' });

            await expect(
                executeAppBuilderIntegrationsPhase(contextWith(other('ERP Sync')), project, config({ selectedAppBuilderComponents: ['erp-sync'] }), progressTracker),
            ).rejects.toThrow("tailspin's ERP Sync is still deployed");
            expect(mockAddAppBuilderComponent).not.toHaveBeenCalled();
        });

        it('deploys beside a deployment of a different name, and one in a different Adobe project', async () => {
            await executeAppBuilderIntegrationsPhase(contextWith(other('Sync B')), project, config({ selectedAppBuilderComponents: ['erp-sync'] }), progressTracker);
            await executeAppBuilderIntegrationsPhase(contextWith(other('ERP Sync', 'another-adobe-project')), project, config({ selectedAppBuilderComponents: ['erp-sync'] }), progressTracker);

            expect(mockRemoveAppBuilderComponent).not.toHaveBeenCalled();
            expect(mockAddAppBuilderComponent).toHaveBeenCalledTimes(2);
        });
    });
});
