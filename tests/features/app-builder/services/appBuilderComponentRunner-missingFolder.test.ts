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

import * as fs from 'fs';
import * as os from 'os';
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

// A mesh needs no folder: the org context names its workspace. With its own folder gone, the
// delete still runs, from a new empty folder, never from wherever the extension happens to be.
describe('removing an API Mesh whose folder is gone', () => {
    const MESH = 'commerce-mesh';

    function meshProject(path: string | undefined): Project {
        const base = createProject({
            componentInstances: path
                ? { [MESH]: { id: MESH, name: 'API Mesh', type: 'dependency', subType: 'mesh', status: 'deployed', path } }
                : {},
            appBuilderComponents: {
                [MESH]: {
                    kind: 'mesh',
                    name: 'API Mesh',
                    status: 'deployed',
                    source: { owner: 'skukla', repo: 'commerce-paas-mesh' },
                },
            },
        });
        return { ...base, adobe: { ...base.adobe, workspaceTitle: 'Stage' } };
    }

    /** Where each mesh delete ran, and what that folder held at the time. */
    function watchMeshDeletes(deps: ReturnType<typeof createDeps>): Array<{ cwd: string; held: string[] }> {
        const seen: Array<{ cwd: string; held: string[] }> = [];
        (deps.commandManager.execute as jest.Mock).mockImplementation(
            async (command: string, options: { cwd?: string }) => {
                if (command.includes('api-mesh:delete') && options.cwd) {
                    const there = fs.existsSync(options.cwd);
                    seen.push({ cwd: options.cwd, held: there ? fs.readdirSync(options.cwd) : ['<missing>'] });
                }
                return { code: 0, stdout: '', stderr: '' };
            },
        );
        return seen;
    }

    it.each([
        ['no folder recorded', undefined],
        ['a recorded folder that is not on disk', '/proj/components/commerce-mesh'],
    ])('with %s, deletes it from a new empty folder and finishes', async (_case, path) => {
        const deps = createDeps({ componentFolderExists: jest.fn().mockResolvedValue(false) });
        const seen = watchMeshDeletes(deps);

        const result = await removeAppBuilderComponent(meshProject(path), MESH, deps);

        expect(result.success).toBe(true);
        expect(seen).toHaveLength(1);
        expect(seen[0].cwd.startsWith(os.tmpdir())).toBe(true);
        expect(seen[0].held).toStrictEqual([]);
        expect(fs.existsSync(seen[0].cwd)).toBe(false);
        // A mesh is not in Runtime, so nothing about Runtime is said for it.
        expect(result.runtimeCleanup).toBeUndefined();
    });

    it('with the folder present, deletes from that folder as before', async () => {
        const deps = createDeps({ componentFolderExists: jest.fn().mockResolvedValue(true) });
        const calls = (deps.commandManager.execute as jest.Mock).mock.calls;

        await removeAppBuilderComponent(meshProject('/proj/components/commerce-mesh'), MESH, deps);

        const meshCall = calls.find((call: unknown[]) => String(call[0]).includes('api-mesh:delete'));
        expect(meshCall?.[1]).toMatchObject({ cwd: '/proj/components/commerce-mesh' });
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

    it('runs a mesh delete with no folder from a new empty one, never with no folder set', async () => {
        const deps = createDeps();

        await teardownRemote({ orgId: 'org-1' }, undefined, 'mesh', deps);

        const options = (deps.commandManager.execute as jest.Mock).mock.calls[0][1] as { cwd?: string };
        expect(options.cwd?.startsWith(os.tmpdir())).toBe(true);
    });
});
