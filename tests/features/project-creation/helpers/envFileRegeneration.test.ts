/**
 * Unit tests for regenerateProjectEnvFiles and regenerateComponentEnvFile - the
 * shared .env regeneration path used by EDS Reset and the Configure screen.
 *
 * These tests pin Configure/Reset .env output to the canonical generateComponentEnvFile
 * path: per-component registry-driven resolution (including derivedFrom), no root .env,
 * and a graceful skip for installed components missing a registry definition.
 *
 * The last describe block was moved here on 2026-12-06 from two suites named for
 * other files (envFileGenerator-serviceVars and envFileGenerator-resolution), so
 * the mutation run of envFileRegeneration.ts, which reads only suites named for
 * it, finds them. No assertion changed in the move; the fixture component is
 * built by one helper where the two suites had one each.
 */

import { promises as fsPromises } from 'fs';
import * as path from 'path';
import {
    regenerateComponentEnvFile,
    regenerateProjectEnvFiles,
} from '@/features/project-creation/helpers/envFileRegeneration';
import {
    ComponentRegistry,
    EnvVarDefinition,
    TransformedComponentDefinition,
} from '@/types/components';
import type { Project } from '@/types/base';
import { createMockLogger, sharedEnvVars } from './envFileGenerator.testUtils';
import { createMockSecretStorage } from '../../../helpers/secretStorageFake';
import { createMockProject } from '../../../helpers/projectFake';

jest.mock('fs', () => ({
    promises: {
        writeFile: jest.fn(),
    },
}));

jest.mock('@/features/project-creation/helpers/formatters', () => ({
    formatGroupName: (group: string) =>
        group
            .split('-')
            .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
            .join(' '),
}));

function buildRegistry(): ComponentRegistry {
    return {
        envVars: sharedEnvVars,
        components: {
            frontends: [
                {
                    id: 'eds-storefront',
                    name: 'EDS Storefront',
                    type: 'frontend',
                    configuration: {
                        requiredEnvVars: ['API_URL'],
                        optionalEnvVars: [],
                    },
                },
            ],
            backends: [],
            dependencies: [],
            mesh: [],
            integrations: [],
        },
        services: {},
    } as unknown as ComponentRegistry;
}

function buildProject(overrides: Partial<Project> = {}): Project {
    return createMockProject({
        name: 'Acme Demo',
        path: '/test/acme',
        componentSelections: { backend: 'adobe-commerce-paas' },
        componentInstances: {
            'eds-storefront': { id: 'eds-storefront', name: 'eds-storefront', status: 'ready', path: '/test/acme/eds-storefront' },
        },
        componentConfigs: {
            'eds-storefront': { API_URL: 'https://api.example.com' },
        },
        ...overrides,
    });
}

/**
 * ADR-015 (2026-08-28): the secret store is handed in rather than fetched, so
 * this suite passes a plain fake at each call site.
 */
const secretsFake = createMockSecretStorage().secrets;

describe('regenerateProjectEnvFiles', () => {
    beforeEach(() => {
        jest.clearAllMocks();
    });

    it('writes a per-component .env via the canonical generator (resolved values)', async () => {
        await regenerateProjectEnvFiles(
            buildProject(),
            buildRegistry(),
            createMockLogger(),
            secretsFake
        );

        expect(fsPromises.writeFile).toHaveBeenCalledTimes(1);
        const [filePath, content] = (fsPromises.writeFile as jest.Mock).mock.calls[0];
        expect(filePath).toBe(path.join('/test/acme/eds-storefront', '.env'));
        expect(content).toContain('API_URL=https://api.example.com');
        // Canonical header proves it went through generateComponentEnvFile (not a flat dump)
        expect(content).toContain('# EDS Storefront - Environment Configuration');
    });

    it('does NOT write a project root .env (root is owned by ProjectConfigWriter)', async () => {
        await regenerateProjectEnvFiles(
            buildProject(),
            buildRegistry(),
            createMockLogger(),
            secretsFake
        );

        const rootPath = path.join('/test/acme', '.env');
        const wroteRoot = (fsPromises.writeFile as jest.Mock).mock.calls.some(
            ([p]) => p === rootPath
        );
        expect(wroteRoot).toBe(false);
    });

    it('skips installed components that have no path', async () => {
        const project = buildProject({
            componentInstances: {
                'eds-storefront': {
                    id: 'eds-storefront',
                    name: 'EDS Storefront',
                    status: 'ready',
                    path: '/test/acme/eds-storefront',
                },
                // Installed on record, but no path on disk.
                'ghost-component': { id: 'ghost-component', name: 'Ghost', status: 'ready' },
            },
        });

        await regenerateProjectEnvFiles(project, buildRegistry(), createMockLogger(), secretsFake);

        expect(fsPromises.writeFile).toHaveBeenCalledTimes(1);
    });

    it('warns and skips an installed component missing a registry definition', async () => {
        const logger = createMockLogger();
        const project = buildProject({
            componentInstances: {
                'eds-storefront': {
                    id: 'eds-storefront',
                    name: 'EDS Storefront',
                    status: 'ready',
                    path: '/test/acme/eds-storefront',
                },
                'unknown-comp': {
                    id: 'unknown-comp',
                    name: 'Unknown',
                    status: 'ready',
                    path: '/test/acme/unknown',
                },
            },
        });

        await regenerateProjectEnvFiles(project, buildRegistry(), logger, secretsFake);

        expect(fsPromises.writeFile).toHaveBeenCalledTimes(1);
        expect(logger.warn).toHaveBeenCalledTimes(1);
    });

    // ADR-011 D3 Steps 07+09: MESH_ENDPOINT must resolve from the keyed mesh
    // entry — a keyed-only project (post-Step-07, no meshState) regenerates the
    // same .env content.
    it('resolves MESH_ENDPOINT from the keyed mesh entry (keyed-only project)', async () => {
        const registry = buildRegistry();
        (
            registry.components.frontends[0] as unknown as {
                configuration: { requiredEnvVars: string[] };
            }
        ).configuration.requiredEnvVars = ['API_URL', 'MESH_ENDPOINT'];

        const project = buildProject({
            appBuilderComponents: {
                mesh: {
                    kind: 'mesh',
                    status: 'deployed',
                    source: { owner: '', repo: '' },
                    endpoint: 'https://keyed-mesh.adobe.io/graphql',
                },
            },
        });

        await regenerateProjectEnvFiles(project, registry, createMockLogger(), secretsFake);

        const [, content] = (fsPromises.writeFile as jest.Mock).mock.calls[0];
        expect(content).toContain('MESH_ENDPOINT=https://keyed-mesh.adobe.io/graphql');
    });
});

const MOVED_ENV_VARS: Record<string, Omit<EnvVarDefinition, 'key'>> = {
    OWN_VAR: { label: 'Own', type: 'text', description: 'Declared by the component' },
    ACCS_WEBSITE_CODE: { label: 'Website', type: 'text' },
};

function componentFor(required: string[]): TransformedComponentDefinition {
    return {
        id: 'test-component',
        name: 'Test Component',
        type: 'frontend',
        configuration: { requiredEnvVars: required, optionalEnvVars: [] },
    } as TransformedComponentDefinition;
}

/** The keys the generated .env assigns, in the order they were written. */
function writtenKeys(): string[] {
    const body = (fsPromises.writeFile as jest.Mock).mock.calls[0][1] as string;
    return body
        .split('\n')
        .filter((line) => /^[A-Z0-9_]+=/.test(line))
        .map((line) => line.split('=')[0]);
}

/** The written file, split into lines with the volatile timestamp line removed. */
function writtenLines(): string[] {
    const body = (fsPromises.writeFile as jest.Mock).mock.calls[0][1] as string;
    return body.split('\n').filter((line) => !line.startsWith('# Generated: '));
}

/** Every registry category is searched; the saved backend and instances are read. */
describe('registry lookup and saved-state reads', () => {
    beforeEach(() => {
        jest.clearAllMocks();
    });

    function registryWith(
        category: 'frontends' | 'backends' | 'dependencies' | 'mesh' | 'integrations',
        required: string[] = ['OWN_VAR']
    ): ComponentRegistry {
        return {
            envVars: MOVED_ENV_VARS,
            components: { [category]: [componentFor(required)] },
            services: {},
        } as unknown as ComponentRegistry;
    }

    it.each(['frontends', 'backends', 'dependencies', 'mesh', 'integrations'] as const)(
        'finds a component filed under %s',
        async (category) => {
            await regenerateComponentEnvFile(
                createMockProject({ path: '/p' }),
                registryWith(category),
                createMockLogger(),
                'test-component',
                '/p/component',
                secretsFake
            );

            expect(writtenKeys()).toEqual(['OWN_VAR']);
        }
    );

    it('throws, naming the component, when no category holds the id', async () => {
        await expect(
            regenerateComponentEnvFile(
                createMockProject({ path: '/p' }),
                registryWith('frontends'),
                createMockLogger(),
                'not-in-registry',
                '/p/component',
                secretsFake
            )
        ).rejects.toThrow(
            'No registry definition for component "not-in-registry" — cannot generate its .env.'
        );
        expect(fsPromises.writeFile).not.toHaveBeenCalled();
    });

    it('regenerates for a project that never recorded a backend selection', async () => {
        await regenerateProjectEnvFiles(
            createMockProject({
                path: '/p',
                componentSelections: undefined,
                componentInstances: {
                    'test-component': {
                        id: 'test-component',
                        name: 'test-component',
                        status: 'ready',
                        path: '/p/component',
                    },
                },
            }),
            registryWith('frontends'),
            createMockLogger(),
            secretsFake
        );

        expect(writtenKeys()).toEqual(['OWN_VAR']);
    });

    // Not a duplicate of 'skips installed components that have no path' above: that
    // test's ghost has no registry definition, so it is skipped further down either
    // way. Here the component IS registered, so only the path check stops the write.
    it('skips an instance recorded with no install path', async () => {
        await regenerateProjectEnvFiles(
            createMockProject({
                path: '/p',
                componentInstances: {
                    'test-component': {
                        id: 'test-component',
                        name: 'test-component',
                        status: 'ready',
                    },
                },
            }),
            registryWith('frontends'),
            createMockLogger(),
            secretsFake
        );

        expect(fsPromises.writeFile).not.toHaveBeenCalled();
    });

    it('prefers the backend copy of a scope key over a stale duplicate listed first', async () => {
        await regenerateProjectEnvFiles(
            createMockProject({
                path: '/p',
                componentSelections: { backend: 'adobe-commerce-accs' },
                componentInstances: {
                    'test-component': {
                        id: 'test-component',
                        name: 'test-component',
                        status: 'ready',
                        path: '/p/component',
                    },
                },
                componentConfigs: {
                    'eds-accs-mesh': { ACCS_WEBSITE_CODE: 'stale-base' },
                    'adobe-commerce-accs': { ACCS_WEBSITE_CODE: 'citisignal' },
                },
            }),
            registryWith('frontends', ['ACCS_WEBSITE_CODE']),
            createMockLogger(),
            secretsFake
        );

        expect(writtenLines()).toContain('ACCS_WEBSITE_CODE=citisignal');
    });

    it('skips a componentInstances entry with no instance recorded against it', async () => {
        await regenerateProjectEnvFiles(
            createMockProject({
                path: '/p',
                componentInstances: {
                    ghost: undefined,
                } as unknown as NonNullable<
                    ReturnType<typeof createMockProject>['componentInstances']
                >,
            }),
            registryWith('frontends', ['ACCS_WEBSITE_CODE']),
            createMockLogger(),
            secretsFake
        );

        expect(fsPromises.writeFile).not.toHaveBeenCalled();
    });
});
