/**
 * Removing an API Mesh whose delete Adobe refuses (AB-99).
 *
 * The command executor runs with `reject: false`, so a refused `aio api-mesh:delete` (wrong
 * workspace, expired sign-in) answers a non-zero exit instead of throwing. The removal used
 * to ignore it, drop the mesh's record and say done, while the mesh could still be in Adobe
 * with nothing in the project pointing to it. Here a refused delete stops the removal and
 * keeps the record; Remove Anyway finishes and says where the mesh may still be. "No mesh
 * found" means it is already gone, and the removal finishes as before.
 */

import { mockWithOrgContext } from './appBuilderComponentRunner.orgContextMock';
import type { Project } from '@/types/base';

jest.mock('@/features/app-builder/services/appConfigPackages', () => ({
    detectAppLayout: jest.fn().mockResolvedValue('standalone'),
    listDeclaredPackageNames: jest.fn().mockResolvedValue([]),
    listDeclaredExtensionPoints: jest.fn().mockResolvedValue([]),
    listDeclaredTriggersAndRules: jest.fn().mockResolvedValue({ triggers: [], rules: [] }),
}));

import { teardownRemote } from '@/features/app-builder/services/appBuilderComponentTeardown';
import { removeAppBuilderComponent } from '@/features/app-builder/services/appBuilderRemoveRun';
import { createDeps, createProject } from './appBuilderComponentRunner.testUtils';

const MESH = 'commerce-mesh';
const REFUSED = { code: 2, stdout: '', stderr: 'Error: Unable to delete mesh. Check the details and try again.' };
/** The CLI's own words for a workspace with no mesh (aio-cli-plugin-api-mesh delete.js). */
const NO_MESH = {
    code: 2,
    stdout: '',
    stderr: 'Error: Unable to delete mesh. No mesh found for Org(ORG) -> Project(P) -> Workspace(W). Check the details and try again.',
};

function meshProject(): Project {
    const base = createProject({
        componentInstances: {
            [MESH]: { id: MESH, name: 'API Mesh', type: 'dependency', subType: 'mesh', status: 'deployed', path: '/proj/components/commerce-mesh' },
        },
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

/** Deps whose mesh delete answers `result`; every other command succeeds. */
function depsWithMeshDelete(result: { code: number; stdout: string; stderr: string }) {
    const deps = createDeps({ componentFolderExists: jest.fn().mockResolvedValue(true) });
    (deps.commandManager.execute as jest.Mock).mockImplementation(async (command: string) =>
        String(command).includes('api-mesh:delete') ? result : { code: 0, stdout: '', stderr: '' },
    );
    return deps;
}

beforeEach(() => {
    jest.clearAllMocks();
    mockWithOrgContext.mockImplementation((_target: unknown, fn: () => Promise<unknown>) => fn());
});

describe('removing an API Mesh whose delete is refused', () => {
    it('stops, keeps the record and the folder, and says the mesh was not deleted', async () => {
        const deps = depsWithMeshDelete(REFUSED);
        const project = meshProject();

        const result = await removeAppBuilderComponent(project, MESH, deps);

        expect(result).toMatchObject({ success: false, code: 'COMPONENT_REMOVAL_STOPPED' });
        expect(result.error).toContain('was not deleted');
        expect(result.error).toContain('Stage');
        expect(result.agentDetail).toContain('Unable to delete mesh');
        expect(project.appBuilderComponents?.[MESH]?.removalStopped).toBe(result.error);
        expect(deps.componentManager.removeComponent).not.toHaveBeenCalled();
        expect(deps.saveProject).toHaveBeenCalledWith(project);
    });

    it('Remove Anyway finishes and warns that the mesh may still be in the workspace', async () => {
        const deps = depsWithMeshDelete(REFUSED);
        const project = meshProject();

        const result = await removeAppBuilderComponent(project, MESH, deps, { force: true });

        expect(result.success).toBe(true);
        expect(result.warnings?.join(' ')).toContain('may still be in the Adobe workspace Stage');
        expect(deps.componentManager.removeComponent).toHaveBeenCalled();
        expect(result.runtimeCleanup).toBeUndefined();
    });

    it('a delete that finds no mesh means it is already gone, and the removal finishes', async () => {
        const deps = depsWithMeshDelete(NO_MESH);

        const result = await removeAppBuilderComponent(meshProject(), MESH, deps);

        expect(result.success).toBe(true);
        expect(result.warnings).toBeUndefined();
    });
});

describe('teardownRemote for a mesh', () => {
    // Exit 2 is what the CLI's own error() answers; any non-zero exit is a failure.
    it.each([1, 2])('throws on a delete that exits %i', async (code) => {
        const deps = depsWithMeshDelete({ ...REFUSED, code });

        await expect(teardownRemote({ orgId: 'org-1' }, undefined, 'mesh', deps)).rejects.toThrow(
            /api-mesh:delete/,
        );
    });

    it('accepts "No mesh found" as already gone', async () => {
        const deps = depsWithMeshDelete(NO_MESH);

        await expect(teardownRemote({ orgId: 'org-1' }, undefined, 'mesh', deps)).resolves.toBeUndefined();
    });
});
