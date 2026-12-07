/**
 * configure_project — the wide tool that fills in what create_project leaves empty.
 *
 * These tests are mostly about the three guards that buy back what five narrow
 * tools would have got from their schemas: unknown keys rejected, store scope
 * moved as a triple, and secrets refused rather than stored.
 *
 * Fixture shapes come from the Project interface (`base.ts`) and the real
 * env-var registry: ADOBE_COMMERCE_ADMIN_PASSWORD and ADOBE_COMMERCE_ADMIN_PASSWORD
 * are the two keys `components.json` marks `type: 'password'`.
 */

// The testUtils first: it registers the fakes the tool's module binds (see there).
import {
    getCurrentProject,
    mockRegenerateProjectEnvFiles,
    registerConfigureProjectTool,
    saveProject,
    serve,
    toolContext,
} from './configureProjectTool.testUtils';
import type { Project } from '@/types/base';
import { createMockProject } from '../../../helpers/projectFake';
import { DATAPACK_INSTALL_FAILURE, FAILED_PACK } from '../../../helpers/datapackInstallFailureFixtures';


/**
 * What the tool DECLARES at registration: its guard flags and its schema.
 *
 * The schema is a strict `z.object`, not a raw shape — see the tool's comment.
 * That is why fields are reached through `.shape`.
 */
interface ToolDefinition {
    needsAuth: boolean;
    annotations: { readOnlyHint: boolean; destructiveHint: boolean };
    inputSchema: {
        shape: Record<string, { parse: (v: unknown) => unknown }>;
        safeParse: (v: unknown) => { success: boolean; error?: { message: string } };
    };
}

function definition(): ToolDefinition {
    let def: ToolDefinition | undefined;
    registerConfigureProjectTool(
        { registerTool: (_n: string, d: never) => { def = d; } },
        toolContext,
    );
    return def!;
}

function schema() {
    return definition().inputSchema;
}

/**
 * A freshly created project: structurally complete, entirely unconfigured.
 *
 * `componentInstances` is a RECORD keyed by component id, and the mesh is a
 * `dependency`-typed instance found by subType — copied from a real
 * `.demo-builder.json`, not invented.
 */
function freshProject(): Project {
    return createMockProject({
        name: 'demo',
        path: '/p/demo',
        componentSelections: { frontend: 'eds-storefront', backend: 'adobe-commerce-accs' },
        componentInstances: {
            'eds-accs-mesh': {
                name: 'eds-accs-mesh',
                id: 'eds-accs-mesh',
                type: 'dependency',
                subType: 'mesh',
                status: 'deployed',
            },
        },
        componentConfigs: {},
        selectedAddons: [],
        selectedBlockLibraries: [],
        meshStatusSummary: 'deployed',
    });
}

beforeEach(() => {
    jest.clearAllMocks();
    getCurrentProject.mockResolvedValue(freshProject());
    mockRegenerateProjectEnvFiles.mockResolvedValue(undefined);
});

describe('configure_project — guards', () => {
    // A configuration write that silently drops a field leaves the agent
    // believing something is set that is not.
    it('REJECTS unknown fields rather than ignoring them', async () => {
        const out = await serve()({ datapack: { name: 'd', version: '1' }, stroeScope: {} });

        expect(out.error).toMatch(/Unknown field\(s\): stroeScope/);
        expect(saveProject).not.toHaveBeenCalled();
    });

    it('refuses an empty call rather than reporting a no-op success', async () => {
        expect((await serve()({})).error).toMatch(/Nothing to apply/);
        expect(saveProject).not.toHaveBeenCalled();
    });

    it('says so plainly when there is no current project', async () => {
        getCurrentProject.mockResolvedValue(null);
        expect((await serve()({ addons: ['x'] })).error).toMatch(/No current project/);
    });

    // A credential in a tool argument lands in the transcript and in the agent's
    // logs. The registry says which keys those are; this does not guess.
    it('refuses a secret with a handoff, and applies NOTHING else', async () => {
        const out = await serve()({
            addons: ['adobe-commerce-aco'],
            env: { 'adobe-commerce-accs': { ADOBE_COMMERCE_ADMIN_PASSWORD: 'fake-test-pw-not-a-secret' } },
        });

        expect(out.needsUser).toMatchObject({ reason: 'secret-entry' });
        expect(out.needsUser.tellUser).toMatch(/nothing else in this call was applied/i);
        // Half-applying a payload that contains a secret is the trap.
        expect(saveProject).not.toHaveBeenCalled();
    });

    it('never echoes the secret value back', async () => {
        const out = await serve()({
            env: { 'adobe-commerce-accs': { ADOBE_COMMERCE_ADMIN_PASSWORD: 'fake-test-pw-not-a-secret' } },
        });
        expect(JSON.stringify(out)).not.toContain('fake-test-pw-not-a-secret');
    });

    it('allows non-secret env vars through', async () => {
        const out = await serve()({
            env: { 'adobe-commerce-accs': { ACCS_GRAPHQL_ENDPOINT: 'https://x.test/graphql' } },
        });
        expect(out.applied.env).toEqual({ 'adobe-commerce-accs': ['ACCS_GRAPHQL_ENDPOINT'] });
    });

    // Values are not echoed — a config payload would otherwise appear twice.
    it('reports env KEYS, not values', async () => {
        const out = await serve()({
            env: { 'adobe-commerce-accs': { ACCS_GRAPHQL_ENDPOINT: 'https://secret-host.test/graphql' } },
        });
        expect(JSON.stringify(out)).not.toContain('secret-host');
    });
});

describe('configure_project — store scope moves as a triple', () => {
    it('writes all three codes to the backend component', async () => {
        const out = await serve()({
            storeScope: { website: 'base', store: 'main', storeView: 'default' },
        });

        const saved = saveProject.mock.calls[0][0] as Project;
        expect(saved.componentConfigs?.['adobe-commerce-accs']).toMatchObject({
            ACCS_WEBSITE_CODE: 'base',
            ACCS_STORE_CODE: 'main',
            ACCS_STORE_VIEW_CODE: 'default',
        });
        expect(out.applied.storeScope).toEqual({ website: 'base', store: 'main', storeView: 'default' });
    });

    // The SCHEMA is what enforces this, not the handler — so assert the schema.
    // The fake server above bypasses zod, which is exactly why a handler-side
    // assertion here would prove nothing about what a real caller can send.
    it('the schema REQUIRES all three codes together', () => {
        const scope = schema().shape.storeScope;

        expect(() => scope.parse({ website: 'base', store: 'main', storeView: 'default' })).not.toThrow();
        expect(() => scope.parse({ website: 'base' })).toThrow();
        expect(() => scope.parse({ website: 'base', store: 'main' })).toThrow();
    });

    // The rejection in the handler can only fire if the schema does not strip
    // unknown keys first. A raw shape DOES strip them (zod's default), which
    // would silently discard a misspelled field while applying the rest —
    // exactly what the guard exists to prevent. Probed live: a typo came back as
    // "Nothing to apply" rather than naming the key.
    it('the schema is STRICT — unknown keys error, they are not stripped', () => {
        const result = schema().safeParse({ addons: ['a'], stroeScope: { website: 'b' } });

        expect(result.success).toBe(false);
        expect(result.error?.message).toMatch(/stroeScope/);
    });

    it('refuses when the project has no backend selected', async () => {
        getCurrentProject.mockResolvedValue(createMockProject({
            ...freshProject(),
            componentSelections: {},
        }));

        const out = await serve()({ storeScope: { website: 'b', store: 's', storeView: 'v' } });
        expect(out.error).toMatch(/no backend component selected/);
        expect(saveProject).not.toHaveBeenCalled();
    });

    it('merges into existing component config rather than replacing it', async () => {
        getCurrentProject.mockResolvedValue(createMockProject({
            ...freshProject(),
            componentConfigs: { 'adobe-commerce-accs': { ACCS_GRAPHQL_ENDPOINT: 'https://keep.test' } },
        }));

        await serve()({ storeScope: { website: 'b', store: 's', storeView: 'v' } });

        const saved = saveProject.mock.calls[0][0] as Project;
        expect(saved.componentConfigs?.['adobe-commerce-accs']?.ACCS_GRAPHQL_ENDPOINT).toBe(
            'https://keep.test',
        );
    });
});

describe('configure_project — the result', () => {
    it('returns the applied diff and what is still unset', async () => {
        const out = await serve()({ addons: ['adobe-commerce-aco'] });

        expect(out.applied).toEqual({ addons: ['adobe-commerce-aco'] });
        // Never a bare success — the agent's next question is what remains.
        expect(out.stillUnset).toEqual(expect.arrayContaining(['datapack', 'blockLibraries', 'storeScope']));
    });

    it('drops a field out of stillUnset once it is set', async () => {
        const out = await serve()({ datapack: { name: 'citisignal', version: '1.0' } });
        expect(out.stillUnset).not.toContain('datapack');
    });

    // Step-04 S7: recording another datapack leaves the old one's failed install behind.
    it('saves the project without a failed install of the pack it replaces', async () => {
        const project = { ...freshProject(), datapack: FAILED_PACK, datapackInstallFailure: DATAPACK_INSTALL_FAILURE };
        getCurrentProject.mockResolvedValue(project);

        await serve()({ datapack: { name: 'citisignal', version: '1.0' } });

        expect(saveProject).toHaveBeenCalledWith(expect.objectContaining({ datapack: { name: 'citisignal', version: '1.0' } }));
        expect(saveProject.mock.calls[0][0]).not.toHaveProperty('datapackInstallFailure', DATAPACK_INSTALL_FAILURE);
    });

});

// The mesh declares its own env dependencies (`eds-accs-mesh` → the GraphQL
// endpoint plus the three scope codes). Changing one of those without marking
// the mesh would leave get_project_status reporting a mesh that no longer
// matches its configuration.
describe('configure_project — mesh staleness', () => {
    it('marks the mesh stale when a var it depends on changes', async () => {
        const out = await serve()({
            storeScope: { website: 'base', store: 'main', storeView: 'default' },
        });

        expect(out.meshMarkedStale).toEqual(['ACCS_STORE_CODE', 'ACCS_STORE_VIEW_CODE', 'ACCS_WEBSITE_CODE']);
        expect((saveProject.mock.calls[0][0] as Project).meshStatusSummary).toBe('stale');
    });

    it('writes the SAME value the dashboard writes, so both surfaces agree', async () => {
        await serve()({ env: { 'adobe-commerce-accs': { ACCS_GRAPHQL_ENDPOINT: 'https://new.test' } } });
        // deriveMeshStatus maps 'stale' -> 'config-changed' for dashboard and tool alike.
        expect((saveProject.mock.calls[0][0] as Project).meshStatusSummary).toBe('stale');
    });

    // Rewriting a key with the value it already had is not a change.
    it('does NOT mark stale when the value is unchanged', async () => {
        getCurrentProject.mockResolvedValue(createMockProject({
            ...freshProject(),
            componentConfigs: { 'adobe-commerce-accs': { ACCS_GRAPHQL_ENDPOINT: 'https://same.test' } },
        }));

        const out = await serve()({
            env: { 'adobe-commerce-accs': { ACCS_GRAPHQL_ENDPOINT: 'https://same.test' } },
        });

        expect(out.meshMarkedStale).toBeUndefined();
        expect((saveProject.mock.calls[0][0] as Project).meshStatusSummary).toBe('deployed');
    });

    it('ignores env vars the mesh does not depend on', async () => {
        const out = await serve()({
            env: { 'eds-storefront': { AEM_ASSETS_ENABLED: 'true' } },
        });

        expect(out.meshMarkedStale).toBeUndefined();
        expect((saveProject.mock.calls[0][0] as Project).meshStatusSummary).toBe('deployed');
    });

    it('does nothing for a project with no mesh', async () => {
        getCurrentProject.mockResolvedValue(createMockProject({
            ...freshProject(),
            componentInstances: {},
        }));

        const out = await serve()({
            storeScope: { website: 'b', store: 's', storeView: 'v' },
        });
        expect(out.meshMarkedStale).toBeUndefined();
    });

    it('a non-connection change never touches the mesh', async () => {
        const out = await serve()({ datapack: { name: 'd', version: '1' } });
        expect(out.meshMarkedStale).toBeUndefined();
        expect(out.note).toBeUndefined();
    });
    it('persists exactly once per call', async () => {
        await serve()({ addons: ['a'], blockLibraries: ['demo-team-blocks'] });
        expect(saveProject).toHaveBeenCalledTimes(1);
    });
});

/**
 * A project with every field this tool can set already filled in — the state
 * `stillUnset` must report as empty.
 */
function configuredProject(): Project {
    return createMockProject({
        ...freshProject(),
        datapack: { name: 'citisignal', version: '1.0' },
        selectedBlockLibraries: ['commerce'],
        componentConfigs: {
            'adobe-commerce-accs': {
                ACCS_WEBSITE_CODE: 'base',
                ACCS_STORE_CODE: 'main',
                ACCS_STORE_VIEW_CODE: 'default',
            },
        },
    });
}

// What the tool declares at registration is part of its contract: the MCP client
// reads these before it ever calls the handler.
describe('configure_project — how it is declared', () => {
    it('is a write tool that needs no auth and destroys nothing', () => {
        const def = definition();

        expect(def.needsAuth).toBe(false);
        expect(def.annotations).toStrictEqual({ readOnlyHint: false, destructiveHint: false });
    });

    // A datapack is a name AND a version. Half of one identifies nothing.
    it('the datapack schema requires both name and version', () => {
        const datapack = schema().shape.datapack;

        expect(() => datapack.parse({ name: 'citisignal', version: '1.0' })).not.toThrow();
        expect(() => datapack.parse({ name: 'citisignal' })).toThrow();
        expect(() => datapack.parse({ version: '1.0' })).toThrow();
    });

    // The store travels with the pack, so creation and a copy install from the right one.
    it('the datapack schema takes the store that holds the pack, and only the two there are', () => {
        const datapack = schema().shape.datapack;

        expect(datapack.parse({ name: 'acme', version: '1', store: 'library' })).toEqual({ name: 'acme', version: '1', store: 'library' });
        expect(() => datapack.parse({ name: 'acme', version: '1', store: 'elsewhere' })).toThrow();
    });

    it('records the store with the pack', async () => {
        await serve()({ datapack: { name: 'acme', version: '1', store: 'library' } });

        expect(saveProject.mock.calls[0][0].datapack).toEqual({ name: 'acme', version: '1', store: 'library' });
    });

    // Env values arrive from JSON, where a flag is a boolean and a port is a
    // number — accepting only strings would force the agent to stringify them.
    it('env values accept a string, a boolean or a number, and nothing else', () => {
        const env = schema().shape.env;

        expect(() => env.parse({ 'eds-storefront': { A: 'x', B: true, C: 3 } })).not.toThrow();
        expect(() => env.parse({ 'eds-storefront': { A: { nested: 'no' } } })).toThrow();
    });
});

describe('configure_project — what is still unset', () => {
    it('reports NOTHING unset once every field is set', async () => {
        getCurrentProject.mockResolvedValue(configuredProject());

        const out = await serve()({ addons: ['adobe-commerce-aco'] });

        expect(out.stillUnset).toStrictEqual([]);
    });

    // Two of three codes is a broken scope, not a narrower one — so a partial
    // scope still counts as unset.
    it('still reports storeScope unset when only one of the three codes is set', async () => {
        getCurrentProject.mockResolvedValue(createMockProject({
            ...configuredProject(),
            componentConfigs: { 'adobe-commerce-accs': { ACCS_WEBSITE_CODE: 'base' } },
        }));

        const out = await serve()({ addons: ['adobe-commerce-aco'] });

        expect(out.stillUnset).toStrictEqual(['storeScope']);
    });

    it('reports blockLibraries unset when the project has no such field at all', async () => {
        getCurrentProject.mockResolvedValue(createMockProject({
            ...freshProject(),
            selectedBlockLibraries: undefined,
        }));

        const out = await serve()({ addons: ['adobe-commerce-aco'] });

        expect(out.stillUnset).toContain('blockLibraries');
    });

    it('survives a project with no componentSelections at all', async () => {
        getCurrentProject.mockResolvedValue(createMockProject({
            ...freshProject(),
            componentSelections: undefined,
        }));

        const out = await serve()({ addons: ['adobe-commerce-aco'] });

        expect(out.applied).toEqual({ addons: ['adobe-commerce-aco'] });
        expect(out.stillUnset).toContain('storeScope');
    });

    it('survives a project with no componentConfigs at all', async () => {
        getCurrentProject.mockResolvedValue(createMockProject({
            ...freshProject(),
            componentConfigs: undefined,
        }));

        const out = await serve()({ addons: ['adobe-commerce-aco'] });

        expect(out.stillUnset).toContain('storeScope');
    });
});

describe('configure_project — a partial payload touches only what it names', () => {
    it('leaves datapack, addons and block libraries alone when none are passed', async () => {
        getCurrentProject.mockResolvedValue(createMockProject({
            ...freshProject(),
            datapack: { name: 'citisignal', version: '1.0' },
            selectedAddons: ['adobe-commerce-aco'],
            selectedBlockLibraries: ['commerce'],
        }));

        await serve()({ env: { 'eds-storefront': { AEM_ASSETS_ENABLED: 'true' } } });

        const saved = saveProject.mock.calls[0][0] as Project;
        expect(saved.datapack).toEqual({ name: 'citisignal', version: '1.0' });
        expect(saved.selectedAddons).toEqual(['adobe-commerce-aco']);
        expect(saved.selectedBlockLibraries).toEqual(['commerce']);
    });

    it('applies block libraries and reports them back', async () => {
        const out = await serve()({ blockLibraries: ['demo-team-blocks'] });

        expect(out.applied.blockLibraries).toEqual(['demo-team-blocks']);
        expect((saveProject.mock.calls[0][0] as Project).selectedBlockLibraries).toEqual([
            'demo-team-blocks',
        ]);
    });

    // A library the storefront cannot take was recorded without a word, the install then skipped
    // it silently and apply_updates said "up to date" (EDS-116). Refused here, nothing saved.
    it('refuses a block library only another demo package can take, and saves nothing', async () => {
        getCurrentProject.mockResolvedValue(createMockProject({
            ...freshProject(),
            selectedStack: 'eds-accs',
            selectedPackage: 'starter',
        }));

        const out = await serve()({ blockLibraries: ['demo-team-blocks', 'isle5'] });

        expect(out.error).toContain('Isle5 Block Collection');
        expect(out.availableBlockLibraries).toEqual([
            { id: 'demo-team-blocks', name: 'Demo Team Block Collection' },
        ]);
        expect(saveProject).not.toHaveBeenCalled();
    });

    it('refuses a block library id the catalog does not have', async () => {
        const out = await serve()({ blockLibraries: ['no-such-library'] });

        expect(out.error).toContain('no-such-library');
        expect(saveProject).not.toHaveBeenCalled();
    });

    // A project may already record a library the picker would not offer now; sending the list
    // back unchanged must not be refused.
    it('keeps a library the project already records, offered now or not', async () => {
        getCurrentProject.mockResolvedValue(createMockProject({
            ...freshProject(),
            selectedStack: 'eds-accs',
            selectedPackage: 'starter',
            selectedBlockLibraries: ['isle5'],
        }));

        const out = await serve()({ blockLibraries: ['isle5', 'demo-team-blocks'] });

        expect(out.error).toBeUndefined();
        expect(out.applied.blockLibraries).toEqual(['isle5', 'demo-team-blocks']);
    });

    // Replacing the component's config instead of merging into it would wipe
    // every var the wizard wrote.
    it('merges env vars into the existing component config', async () => {
        getCurrentProject.mockResolvedValue(createMockProject({
            ...freshProject(),
            componentConfigs: { 'adobe-commerce-accs': { ACCS_WEBSITE_CODE: 'base' } },
        }));

        await serve()({
            env: { 'adobe-commerce-accs': { ACCS_STORE_CODE: 'main' } },
        });

        const saved = saveProject.mock.calls[0][0] as Project;
        expect(saved.componentConfigs?.['adobe-commerce-accs']).toStrictEqual({
            ACCS_WEBSITE_CODE: 'base',
            ACCS_STORE_CODE: 'main',
        });
    });
});

describe('configure_project — the secret handoff', () => {
    it('sends the user to the Configure Project command', async () => {
        const out = await serve()({
            env: { 'adobe-commerce-accs': { ADOBE_COMMERCE_ADMIN_PASSWORD: 'fake-test-pw-not-a-secret' } },
        });

        expect(out.needsUser.where).toStrictEqual({ command: 'demoBuilder.configureProject' });
        expect(out.needsUser.tellUser).toMatch(/^ADOBE_COMMERCE_ADMIN_PASSWORD is a secret and/);
    });

    it('says "are secrets" when more than one is offered', async () => {
        const out = await serve()({
            env: {
                'adobe-commerce-accs': { ADOBE_COMMERCE_ADMIN_PASSWORD: 'fake-test-pw-not-a-secret' },
                'adobe-commerce': { ADOBE_COMMERCE_ADMIN_PASSWORD: 'fake-test-pw-not-a-secret' },
            },
        });

        expect(out.needsUser.tellUser).toMatch(
            /^ADOBE_COMMERCE_ADMIN_PASSWORD, ADOBE_COMMERCE_ADMIN_PASSWORD are secrets and/,
        );
    });
});

// The mesh id on the project is looked up in the component registry. A project
// carrying a mesh the registry does not know must not blow up the whole call.
describe('configure_project — a mesh the registry does not know', () => {
    it('applies the change and marks nothing stale', async () => {
        getCurrentProject.mockResolvedValue(createMockProject({
            ...freshProject(),
            componentInstances: {
                'unknown-mesh': {
                    name: 'unknown-mesh',
                    id: 'unknown-mesh',
                    type: 'dependency',
                    subType: 'mesh',
                    status: 'deployed',
                },
            },
        }));

        const out = await serve()({
            storeScope: { website: 'base', store: 'main', storeView: 'default' },
        });

        expect(out.meshMarkedStale).toBeUndefined();
        expect((saveProject.mock.calls[0][0] as Project).meshStatusSummary).toBe('deployed');
    });
});
