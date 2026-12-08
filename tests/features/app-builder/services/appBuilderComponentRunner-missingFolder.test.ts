/**
 * Removing an integration whose folder on this computer is gone (AB-97, AB-98).
 *
 * Found in the beta.154 walk, 2026-12-08: an agent's delete_project removed a project whose
 * integration had no folder. `aio app undeploy` ran anyway, from whatever folder the
 * extension was in, inside the project's namespace; it failed harmlessly that day, and the
 * leftover check, with nothing declared to look for, called the namespace clean. The delete
 * answered plain success. Here the undeploy never runs without the folder, and the removal
 * says the code may still be in Adobe instead of saying done.
 */

import { mockWithOrgContext } from './appBuilderComponentRunner.orgContextMock';
import { TEST_RUNTIME_ENV, mockFetchRuntimeCredentials } from './appBuilderComponentRunner.runtimeMock';
import type { Project } from '@/types/base';

jest.mock('@/features/app-builder/services/appConfigPackages', () => ({
    detectAppLayout: jest.fn().mockResolvedValue('standalone'),
    listDeclaredPackageNames: jest.fn().mockResolvedValue([]),
    listDeclaredExtensionPoints: jest.fn().mockResolvedValue([]),
    listDeclaredTriggersAndRules: jest.fn().mockResolvedValue({ triggers: [], rules: [] }),
}));

import { removeAppBuilderComponent } from '@/features/app-builder/services/appBuilderRemoveRun';
import { mergeCleanup, teardownRemote } from '@/features/app-builder/services/appBuilderComponentTeardown';
import { createDeps, createProject } from './appBuilderComponentRunner.testUtils';

const ID = 'scratch-integration';

function integrationProject(path: string | undefined): Project {
    return createProject({
        componentInstances: path
            ? {
                  [ID]: {
                      id: ID,
                      name: 'Scratch Integration',
                      type: 'app-builder',
                      subType: 'app',
                      status: 'deployed',
                      path,
                  },
              }
            : {},
        appBuilderComponents: {
            [ID]: {
                kind: 'integration',
                name: 'Scratch Integration',
                status: 'deployed',
                source: { owner: 'skukla', repo: 'app-builder-shell' },
            },
        },
    });
}

function ranUndeploy(deps: ReturnType<typeof createDeps>): boolean {
    return (deps.commandManager.execute as jest.Mock).mock.calls.some((call: unknown[]) =>
        String(call[0]).includes('app undeploy'),
    );
}

beforeEach(() => {
    jest.clearAllMocks();
    mockWithOrgContext.mockImplementation((_target: unknown, fn: () => Promise<unknown>) => fn());
});

describe('removing an integration whose folder is gone', () => {
    it.each([
        ['no folder recorded', undefined],
        ['a recorded folder that is not on disk', '/proj/components/scratch-integration'],
    ])('with %s, never runs the undeploy and stops, naming the namespace', async (_case, path) => {
        const deps = createDeps({ componentFolderExists: jest.fn().mockResolvedValue(false) });

        const result = await removeAppBuilderComponent(integrationProject(path), ID, deps);

        expect(ranUndeploy(deps)).toBe(false);
        expect(result).toMatchObject({ success: false, code: 'COMPONENT_REMOVAL_STOPPED' });
        expect(result.error).toContain('folder on this computer is missing');
        expect(result.error).toContain(TEST_RUNTIME_ENV.AIO_RUNTIME_NAMESPACE);
        expect(result.runtimeCleanup).toMatchObject({ verified: false, notUndeployed: true });
    });

    it('Remove anyway finishes and its result still says the code may be left', async () => {
        const deps = createDeps({ componentFolderExists: jest.fn().mockResolvedValue(false) });

        const result = await removeAppBuilderComponent(integrationProject(undefined), ID, deps, {
            force: true,
        });

        expect(ranUndeploy(deps)).toBe(false);
        expect(result.success).toBe(true);
        expect(result.runtimeCleanup).toMatchObject({ verified: false, notUndeployed: true });
        expect(result.runtimeCleanup?.note).toContain(TEST_RUNTIME_ENV.AIO_RUNTIME_NAMESPACE);
    });

    it('a namespace it cannot read is said too, without a name', async () => {
        const deps = createDeps({ componentFolderExists: jest.fn().mockResolvedValue(false) });
        mockFetchRuntimeCredentials.mockRejectedValueOnce(new Error('download failed'));

        const result = await removeAppBuilderComponent(integrationProject(undefined), ID, deps);

        expect(result).toMatchObject({ success: false, code: 'COMPONENT_REMOVAL_STOPPED' });
        expect(result.error).toContain('its Runtime namespace');
    });

    // Its Commerce Admin registration cannot be read without the folder, and unknown is left:
    // a workspace of its own must not be deleted out from under it (review C1).
    it('keeps a workspace of its own instead of letting it take what was not undeployed', async () => {
        const deps = createDeps({ componentFolderExists: jest.fn().mockResolvedValue(false) });
        const base = integrationProject(undefined);
        const own = { id: 'ws-own', name: 'ScratchOwn', title: 'Scratch' };
        const project: Project = {
            ...base,
            appBuilderComponents: { [ID]: { ...base.appBuilderComponents![ID], workspace: own } },
        };

        const result = await removeAppBuilderComponent(project, ID, deps);

        expect(result).toMatchObject({ success: false, code: 'COMPONENT_REMOVAL_STOPPED' });
        expect(result.runtimeCleanup?.goneWithWorkspace).toBeUndefined();
        expect(ranUndeploy(deps)).toBe(false);
    });

    it('with the folder present, undeploys as before', async () => {
        const deps = createDeps({ componentFolderExists: jest.fn().mockResolvedValue(true) });

        await removeAppBuilderComponent(integrationProject('/proj/components/x'), ID, deps);

        expect(ranUndeploy(deps)).toBe(true);
    });
});

describe('mergeCleanup', () => {
    it('keeps the not-undeployed mark when a system summary is merged in', () => {
        const own = { verified: false, deleted: [], failed: [], notUndeployed: true };
        const systems = { verified: true, deleted: [], failed: [] };

        expect(mergeCleanup(own, systems)?.notUndeployed).toBe(true);
    });
});

describe('teardownRemote', () => {
    it('refuses an app undeploy with no folder, running nothing', async () => {
        const deps = createDeps();

        await expect(teardownRemote({ orgId: 'org-1' }, undefined, 'integration', deps)).rejects.toThrow(/folder/);
        expect(deps.commandManager.execute).not.toHaveBeenCalled();
    });
});
