/**
 * A removal while the project itself is being deleted (AB-87): the mesh still comes down in
 * Adobe, but the project's storefront is not republished and its AI bundle is not refreshed,
 * since both go with the project and the storefront may already be gone.
 */

import { mockWithOrgContext } from './appBuilderComponentRunner.orgContextMock';
import './appBuilderComponentRunner.runtimeMock';
import type { Project } from '@/types/base';

jest.mock('@/features/app-builder/services/appConfigPackages', () => ({
    listDeclaredPackageNames: jest.fn().mockResolvedValue([]),
    listDeclaredExtensionPoints: jest.fn().mockResolvedValue([]),
    listDeclaredTriggersAndRules: jest.fn().mockResolvedValue({ triggers: [], rules: [] }),
    detectAppLayout: jest.fn().mockResolvedValue('standalone'),
}));

import { removeAppBuilderComponent } from '@/features/app-builder/services/appBuilderRemoveRun';
import { createDeps, createProject } from './appBuilderComponentRunner.testUtils';

beforeEach(() => {
    jest.clearAllMocks();
    mockWithOrgContext.mockImplementation((_target: unknown, fn: () => Promise<unknown>) => fn());
});

function meshProject(): Project {
    return createProject({
        componentInstances: {
            'commerce-mesh': {
                id: 'commerce-mesh',
                name: 'Mesh',
                type: 'dependency',
                subType: 'mesh',
                status: 'ready',
                path: '/proj/components/commerce-mesh',
            },
        },
        appBuilderComponents: {
            'commerce-mesh': {
                kind: 'mesh',
                status: 'deployed',
                source: { owner: 'skukla', repo: 'commerce-paas-mesh' },
                endpoint: 'https://mesh/graphql',
                providesEnvVars: { MESH_ENDPOINT: 'https://mesh/graphql' },
            },
        },
    });
}

describe('removeAppBuilderComponent with projectGoing', () => {
    it('deletes the mesh in Adobe and clears its record', async () => {
        const project = meshProject();
        const deps = createDeps();

        const result = await removeAppBuilderComponent(project, 'commerce-mesh', deps, {
            projectGoing: true,
        });

        expect(result.success).toBe(true);
        const deleteCall = deps.commandManager.execute.mock.calls.find((c: unknown[]) =>
            String(c[0]).includes('api-mesh:delete')
        );
        expect(deleteCall).toBeDefined();
        expect(project.appBuilderComponents?.['commerce-mesh']).toBeUndefined();
    });

    it('does not republish the storefront or refresh the AI bundle', async () => {
        const deps = createDeps();

        await removeAppBuilderComponent(meshProject(), 'commerce-mesh', deps, {
            projectGoing: true,
        });

        expect(deps.republishStorefront).not.toHaveBeenCalled();
        expect(deps.refreshAiBundle).not.toHaveBeenCalled();
    });

    it('still republishes without it (control)', async () => {
        const deps = createDeps();

        await removeAppBuilderComponent(meshProject(), 'commerce-mesh', deps);

        expect(deps.republishStorefront).toHaveBeenCalledTimes(1);
    });
});
