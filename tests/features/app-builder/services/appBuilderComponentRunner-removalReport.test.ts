/**
 * Deploy-contract runner — a removal's clean-ups (linked cards plan, step 4).
 * The clean-ups only the deployed code can do run before anything is
 * undeployed: a failure stops the removal with nothing removed, unless the SC
 * removes anyway, which reports what stays behind. Also: the ERP's records are
 * wiped, a system's leftover Runtime package is reported with its
 * integration's, and a missing local instance does not stop the removal.
 */

import { mockWithOrgContext } from './appBuilderComponentRunner.orgContextMock';
import './appBuilderComponentRunner.runtimeMock';
import { plain } from '@/core/utils/plainText';
import type { AppBuilderComponentCatalogEntry } from '@/types/appBuilderComponents';
import type { AppBuilderComponentState, ComponentInstance } from '@/types/base';

jest.setTimeout(5000);

jest.mock('@/features/app-builder/services/appConfigPackages', () => ({
    listDeclaredPackageNames: jest.fn().mockResolvedValue([]),
    listDeclaredExtensionPoints: jest.fn().mockResolvedValue([]),
    listDeclaredTriggersAndRules: jest.fn().mockResolvedValue({ triggers: [], rules: [] }),
    detectAppLayout: jest.fn().mockResolvedValue('extension'),
}));

import { createDeps, createProject } from './appBuilderComponentRunner.testUtils';
import { removeAppBuilderComponent } from '@/features/app-builder/services/appBuilderRemoveRun';
import { createSuccessResult } from '../../../helpers/commandResultFake';
import { MISSING_LICENCE_REFUSAL } from '../../../helpers/adobeConsoleRefusals';

const SYSTEM: AppBuilderComponentCatalogEntry = {
    id: 'demo-erp',
    name: 'ERP',
    description: 'the ERP',
    kind: 'system',
    boundTo: 'erp-integration',
    wipe: { action: 'admin', path: 'wipe' },
    source: { owner: 'skukla', repo: 'demo-erp', branch: 'main' },
};

const INTEGRATION: AppBuilderComponentCatalogEntry = {
    id: 'erp-integration',
    name: 'ERP integration',
    description: 'the integration',
    kind: 'integration',
    layout: 'extension',
    lifecycle: 'app-management',
    source: { owner: 'skukla', repo: 'commerce-erp-integration', branch: 'main' },
};

function instance(id: string): ComponentInstance {
    return { id, name: id, type: 'app-builder', status: 'ready', path: `/proj/components/${id}` };
}

function state(kind: AppBuilderComponentState['kind'], name: string): AppBuilderComponentState {
    return { kind, name, status: 'deployed', source: { owner: 'skukla', repo: 'x' } };
}

function pairedProject() {
    return createProject({
        componentInstances: { 'erp-integration': instance('erp-integration'), 'demo-erp': instance('demo-erp') },
        appBuilderComponents: {
            'erp-integration': { ...state('integration', 'ERP integration'), systems: ['demo-erp'] },
            'demo-erp': { ...state('system', 'Nordwind'), usedBy: 'erp-integration' },
        },
    });
}

beforeEach(() => {
    jest.clearAllMocks();
    mockWithOrgContext.mockImplementation((_target: unknown, fn: () => Promise<unknown>) => fn());
});

const failedUninstall = () =>
    jest.fn(async () => ({ status: 'failed' as const, detail: plain('timed out'), reason: 'POST /installation 504' }));

function undeployCount(deps: ReturnType<typeof createDeps>): number {
    return deps.commandManager.execute.mock.calls.filter((call) => String(call[0]) === 'aio app undeploy').length;
}

describe('a clean-up that does not finish', () => {
    it('stops the removal with nothing undeployed, says why, and records it on the component asked', async () => {
        const project = pairedProject();
        const deps = createDeps({ catalog: [SYSTEM, INTEGRATION], uninstallAppManagement: failedUninstall() });

        const result = await removeAppBuilderComponent(project, 'erp-integration', deps);

        const error =
            'Nothing was removed. ERP integration could not be uninstalled from Commerce (timed out); ' +
            'removing anyway leaves its webhooks and event subscriptions in Commerce. ' +
            'Remove again to retry, or remove anyway.';
        // The call's own words go to an agent, beside the sentence.
        expect(result).toEqual({
            success: false,
            error,
            code: 'COMPONENT_REMOVAL_STOPPED',
            agentDetail: 'POST /installation 504',
        });
        expect(undeployCount(deps)).toBe(0);
        expect(Object.keys(project.appBuilderComponents ?? {})).toEqual(['erp-integration', 'demo-erp']);
        expect(project.appBuilderComponents?.['erp-integration']?.removalStopped).toBe(error);
        expect(deps.saveProject).toHaveBeenLastCalledWith(project);
    });

    it('a thrown uninstall stops it the same way', async () => {
        const deps = createDeps({
            catalog: [SYSTEM, INTEGRATION],
            uninstallAppManagement: jest.fn(async () => {
                throw new Error('socket hang up');
            }),
        });

        const result = await removeAppBuilderComponent(pairedProject(), 'erp-integration', deps);

        // Only the network's words are translated; the sentence saying what was left stays.
        expect(result.error).toContain('could not be uninstalled from Commerce (No answer came in time);');
        expect(result.code).toBe('COMPONENT_REMOVAL_STOPPED');
    });

    // AB-18: a project whose credential uses a profile the SC is not a developer on
    // refuses the credential read the clean-up needs. Say why, in words they can act on.
    it('says in plain words when Adobe refuses the credential the clean-up needs', async () => {
        const deps = createDeps({
            catalog: [SYSTEM, INTEGRATION],
            uninstallAppManagement: jest.fn(async () => {
                throw new Error(MISSING_LICENCE_REFUSAL);
            }),
        });

        const result = await removeAppBuilderComponent(pairedProject(), 'erp-integration', deps);

        expect(result.error).toContain(
            'ERP integration could not be uninstalled from Commerce (Adobe refused this because ' +
                'your login is not a developer on every product profile',
        );
        expect(result.error).not.toContain('ERR_MSG_OPERATION_NOT_ALLOWED');
    });

    it('removing anyway goes ahead, removes both, and says what stays behind', async () => {
        const project = pairedProject();
        const deps = createDeps({ catalog: [SYSTEM, INTEGRATION], uninstallAppManagement: failedUninstall() });

        const result = await removeAppBuilderComponent(project, 'erp-integration', deps, { force: true });

        expect(result.success).toBe(true);
        expect(result.warnings).toEqual([
            'ERP integration could not be uninstalled from Commerce (timed out); ' +
                'its webhooks and event subscriptions in Commerce stay behind.',
        ]);
        expect(result.agentDetail).toBe('POST /installation 504');
        expect(undeployCount(deps)).toBe(2);
        expect(project.appBuilderComponents).toStrictEqual({});
    });

    it('finished clean-ups add no warning', async () => {
        const deps = createDeps({
            catalog: [SYSTEM, INTEGRATION],
            uninstallAppManagement: jest.fn(async () => ({ status: 'uninstalled' as const })),
            wipeSystemRecords: jest.fn(async () => ({ status: 'wiped' as const })),
        });

        const result = await removeAppBuilderComponent(pairedProject(), 'erp-integration', deps);

        expect(result).toMatchObject({ success: true });
        expect(result).not.toHaveProperty('warnings');
    });
});

describe("the ERP's records", () => {
    it('are wiped once, before anything is undeployed, with the ERP entry, its URLs and its name', async () => {
        const project = pairedProject();
        const order: string[] = [];
        const wipeSystemRecords = jest.fn(async () => {
            order.push('wipe');
            return { status: 'wiped' as const };
        });
        const deps = createDeps({ catalog: [SYSTEM, INTEGRATION], wipeSystemRecords });
        deps.commandManager.execute.mockImplementation(async (command: string) => {
            if (command === 'aio app undeploy') order.push('undeploy');
            return createSuccessResult(command.includes(' list --json') ? '[]' : undefined);
        });

        await removeAppBuilderComponent(project, 'erp-integration', deps);

        expect(order).toEqual(['wipe', 'undeploy', 'undeploy']);
        expect(wipeSystemRecords).toHaveBeenCalledWith(project, SYSTEM, undefined, 'Nordwind');
    });

    it('a failed wipe stops the pair before the integration is undeployed', async () => {
        const project = pairedProject();
        const deps = createDeps({
            catalog: [SYSTEM, INTEGRATION],
            wipeSystemRecords: jest.fn(async () => ({ status: 'failed' as const, detail: plain('it refused to delete them'), reason: '401: unauthorized' })),
        });

        const result = await removeAppBuilderComponent(project, 'demo-erp', deps);

        expect(result.code).toBe('COMPONENT_REMOVAL_STOPPED');
        expect(result.error).toContain("Nordwind's records could not be deleted (it refused to delete them)");
        expect(result.agentDetail).toBe('401: unauthorized');
        expect(undeployCount(deps)).toBe(0);
        // The removal was asked of the ERP and ran as the integration's.
        expect(project.appBuilderComponents?.['erp-integration']?.removalStopped).toBe(result.error);
    });

    it('an ERP whose integration is gone wipes on its own removal', async () => {
        const project = pairedProject();
        delete project.appBuilderComponents?.['erp-integration'];
        const wipeSystemRecords = jest.fn(async () => ({ status: 'wiped' as const }));
        const deps = createDeps({ catalog: [SYSTEM, INTEGRATION], wipeSystemRecords });

        const result = await removeAppBuilderComponent(project, 'demo-erp', deps);

        expect(result.success).toBe(true);
        expect(wipeSystemRecords).toHaveBeenCalledTimes(1);
    });
});

describe('the system removed after its integration', () => {
    it('a system that fails is named in the result, and the integration stays removed', async () => {
        const project = pairedProject();
        const deps = createDeps({ catalog: [SYSTEM, INTEGRATION] });
        deps.saveProject.mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error('disk full'));

        const result = await removeAppBuilderComponent(project, 'erp-integration', deps);

        expect(result.success).toBe(true);
        expect(result.warnings).toEqual([
            'Nordwind was not removed: it stopped partway. Remove it from its card.',
        ]);
        expect(project.appBuilderComponents).not.toHaveProperty('erp-integration');
    });

    it("a system's leftover Runtime package is reported with the integration's", async () => {
        const deps = createDeps({ catalog: [SYSTEM, INTEGRATION] });
        deps.commandManager.execute.mockImplementation(async (command: string) => {
            if (command === 'aio runtime package list --json') {
                return createSuccessResult(JSON.stringify([{ name: 'demo-erp' }]));
            }
            if (command.startsWith('aio runtime package delete demo-erp')) {
                throw new Error('forbidden');
            }
            return createSuccessResult(command.includes(' list --json') ? '[]' : undefined);
        });

        const result = await removeAppBuilderComponent(pairedProject(), 'erp-integration', deps);

        expect(result.runtimeCleanup).toEqual({ verified: true, deleted: [], failed: ['demo-erp'] });
    });
});

describe('a component whose local instance is already gone', () => {
    it('is still cleared from the project, with its system', async () => {
        const project = pairedProject();
        const deps = createDeps({ catalog: [SYSTEM, INTEGRATION] });
        deps.componentManager.removeComponent.mockRejectedValue(new Error('Component erp-integration not found'));

        const result = await removeAppBuilderComponent(project, 'erp-integration', deps);

        expect(result.success).toBe(true);
        expect(project.appBuilderComponents).toStrictEqual({});
    });
});
