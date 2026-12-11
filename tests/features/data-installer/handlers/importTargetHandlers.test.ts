/**
 * `get-datapack-import-target` — what the import modal should prefill.
 *
 * The instance field started empty because a spike could not PROVE the target was
 * derivable: none of the 16 instances with Data Installer history matched a local
 * project, so there was nothing to check a derived value against, and prefilling a
 * guess into a write target with no undo was the wrong trade.
 *
 * Two things changed. `checkCredentials` now tests an instance read-only, so a
 * derived value can be verified before anything is written. And the derivation
 * turned out to already exist: `ACCS_ENDPOINT_PATTERN` has been pulling the tenant
 * id out of `ACCS_GRAPHQL_ENDPOINT` all along to build the admin URL, and its own
 * example tenant is a 22-character base62 nanoid — the exact shape the spike
 * measured for `commerce_instance`.
 *
 * **This handler answers, it does not decide.** It reports what the project implies
 * and where that came from; the modal shows the source and keeps the field
 * editable, because a derived write target still has to be checkable by a human.
 *
 * Deliberately merged into `importHandlers` rather than the read map: the read map
 * is mirrored by the MCP read descriptors, and this is the import modal's own
 * prefill rather than something an agent needs. Lives in `importTargetHandlers.ts`
 * since the 2026-10-08 split.
 *
 * Strict TDD: written BEFORE the handler exists.
 */

import { importTargetHandlers } from '@/features/data-installer/handlers/importTargetHandlers';
import type { Project } from '@/types/base';
import type { DatapackInstallFailed } from '@/types/datapack';
import { DATAPACK_INSTALL_FAILURE, FAILED_PACK } from '../../../helpers/datapackInstallFailureFixtures';
import { makeTargetHarness } from './importTargetHandlers.testUtils';

/** The 22-character base62 tenant id the endpoint carries. */
const TENANT = 'UoGYsHrcxMyeoVd2zUktZi';

// Typed as `Project` so tsc rejects an invented field — an earlier fixture used
// `stack: { backend }`, a shape persisted projects never have.
const ACCS_PROJECT: Partial<Project> = {
    name: 'demo-accs',
    componentSelections: { backend: 'adobe-commerce-accs' },
    componentConfigs: {
        'adobe-commerce-accs': {
            ACCS_GRAPHQL_ENDPOINT: `https://na1-sandbox.api.commerce.adobe.com/${TENANT}/graphql`,
        },
    },
};

const PAAS_PROJECT: Partial<Project> = {
    name: 'demo-paas',
    componentSelections: { backend: 'adobe-commerce-paas' },
    componentConfigs: {
        'adobe-commerce-paas': { ADOBE_COMMERCE_URL: 'https://demo-paas.adobedemo.com' },
    },
};

async function target(project: unknown) {
    const result = await importTargetHandlers['get-datapack-import-target'](makeTargetHarness(project));
    return result.data as {
        instance?: string;
        projectName?: string;
        datapack?: { name: string; version: string };
        scope?: { websiteCode: string; storeCode: string };
        installFailed?: DatapackInstallFailed;
    };
}

/**
 * The scope the project recorded, and why it belongs on THIS handler.
 *
 * The import modal seeds its website/store-view pickers from live discovery,
 * preferring a website literally named `base`. On a project configured for
 * `bodea` that is simply wrong — the project already holds the answer, in the
 * same `componentConfigs` pair the build path reads through
 * `resolveInstallTarget`. The modal was inventing a scope instead of asking.
 *
 * This handler is where the asking belongs: its whole job is "what should the
 * modal prefill", and it already answers that for the instance and the datapack.
 * Adding the scope here fixes the modal and `get_datapack_import_target` (the
 * MCP tool) from one source rather than teaching each caller separately.
 *
 * Store VIEW, not store group: the service's `store_code` is a store view code
 * (`import.md`), so `ACCS_STORE_VIEW_CODE` is the one that travels and
 * `ACCS_STORE_CODE` — the group — does not.
 */
const SCOPED_PROJECT: Partial<Project> = {
    name: 'bodea-template-test',
    componentSelections: { backend: 'adobe-commerce-accs' },
    componentConfigs: {
        'adobe-commerce-accs': {
            ACCS_GRAPHQL_ENDPOINT: `https://na1-sandbox.api.commerce.adobe.com/${TENANT}/graphql`,
            ACCS_WEBSITE_CODE: 'bodea',
            ACCS_STORE_CODE: 'bodea_store',
            ACCS_STORE_VIEW_CODE: 'bodea_us',
        },
    },
};

describe('the scope the project recorded', () => {
    beforeEach(() => jest.clearAllMocks());

    it('reports the website and store VIEW codes', async () => {
        expect((await target(SCOPED_PROJECT)).scope).toEqual({
            websiteCode: 'bodea',
            storeCode: 'bodea_us',
        });
    });

    it('never reports the store GROUP code', async () => {
        // `bodea_store` is a store group. The service's `store_code` is a store
        // view, so sending the group would target nothing.
        expect(JSON.stringify(await target(SCOPED_PROJECT))).not.toContain('bodea_store');
    });

    it('omits the scope when the project records none', async () => {
        // ACCS_PROJECT has an endpoint but no codes. Half a pair is worse than
        // none, so nothing is reported and the modal keeps its own default.
        expect((await target(ACCS_PROJECT)).scope).toBeUndefined();
    });

    it('omits the scope when only one code is recorded', async () => {
        const halfScoped = {
            ...ACCS_PROJECT,
            componentConfigs: {
                'adobe-commerce-accs': {
                    ...ACCS_PROJECT.componentConfigs!['adobe-commerce-accs'],
                    ACCS_WEBSITE_CODE: 'bodea',
                },
            },
        };

        expect((await target(halfScoped)).scope).toBeUndefined();
    });

    it('still reports the instance alongside the scope', async () => {
        // The scope is additive; it must not displace what this handler already
        // answered.
        expect(await target(SCOPED_PROJECT)).toMatchObject({
            instance: TENANT,
            projectName: 'bodea-template-test',
        });
    });
});

describe('get-datapack-import-target', () => {
    beforeEach(() => jest.clearAllMocks());

    describe('ACCS', () => {
        it('derives the instance from the project ACCS endpoint', async () => {
            expect(await target(ACCS_PROJECT)).toMatchObject({ instance: TENANT });
        });

        // The id is what the service takes — no scheme, no host, no /graphql. A
        // URL here would be sent as a write target and silently match nothing.
        it('returns the bare tenant id, never the endpoint URL', async () => {
            const { instance } = await target(ACCS_PROJECT);

            expect(instance).not.toMatch(/https?:|\/graphql|commerce\.adobe\.com/);
        });

        it('offers nothing when the endpoint is not an ACCS tenant URL', async () => {
            const odd = {
                ...ACCS_PROJECT,
                componentConfigs: {
                    'adobe-commerce-accs': {
                        ACCS_GRAPHQL_ENDPOINT: 'https://elsewhere.test/graphql',
                    },
                },
            };

            expect((await target(odd)).instance).toBeUndefined();
        });
    });

    describe('PaaS', () => {
        // The user's call, and better supported than it first looked. The service
        // derives the site type rather than being told it, and a URL-shaped instance
        // IS accepted — the `local` rows in the logs carry full URLs. A URL is
        // therefore the right shape for an instance the service cannot look up.
        //
        // Still a guess, though: across all 1063 log records the vocabulary is
        // accs / aco / local with no `paas` at all, so no PaaS project has ever run
        // through this service. Hence unverified, and check it with a dry run.
        it('offers the Commerce URL', async () => {
            expect(await target(PAAS_PROJECT)).toMatchObject({
                instance: 'https://demo-paas.adobedemo.com',
            });
        });
    });

    // The id is what the service needs and what a person cannot read. The project
    // name is the only human-recognisable handle on the same target, so it rides
    // along and the modal leads with it.
    describe('the human-readable handle', () => {
        it('reports the read as successful when it has an instance to offer', async () => {
        const result = await importTargetHandlers['get-datapack-import-target'](
            makeTargetHarness(ACCS_PROJECT)
        );

        expect(result.success).toBe(true);
    });

    it('returns the project name beside the instance', async () => {
            expect(await target(ACCS_PROJECT)).toMatchObject({
                instance: TENANT,
                projectName: 'demo-accs',
            });
        });

        it('returns it for a PaaS project too', async () => {
            expect((await target(PAAS_PROJECT)).projectName).toBe('demo-paas');
        });
    });

    describe('nothing to offer', () => {
        it('returns no instance when the project has no commerce config', async () => {
            const bare = { name: 'empty', stack: { backend: 'none' }, componentConfigs: {} };

            expect((await target(bare)).instance).toBeUndefined();
        });

        it('still reports the datapack and scope when the instance is not derivable', async () => {
            // The two halves are independent: an unrecognisable endpoint costs the
            // instance prefill, not the scope the project already recorded.
            const scoped = {
                name: 'demo-paas',
                componentSelections: { backend: 'adobe-commerce-paas' },
                datapack: { name: 'bodea', version: 'main' },
                componentConfigs: {
                    'adobe-commerce-paas': {
                        ADOBE_COMMERCE_WEBSITE_CODE: 'project_site',
                        ADOBE_COMMERCE_STORE_VIEW_CODE: 'project_view',
                    },
                },
            };

            const data = await target(scoped);

            expect(data.instance).toBeUndefined();
            expect(data.datapack).toEqual({ name: 'bodea', version: 'main' });
            expect(data.scope).toEqual({ websiteCode: 'project_site', storeCode: 'project_view' });
            // The project name exists to LEAD the modal beside an instance nobody
            // can read. With no instance there is nothing for it to caption.
            expect('projectName' in data).toBe(false);
        });

        it('succeeds with no instance when no project is open', async () => {
            const result = await importTargetHandlers['get-datapack-import-target'](
                makeTargetHarness(null)
            );

            // Not a failure: the catalog is browsable with no project, and the
            // modal simply asks the user to type the target.
            expect(result.success).toBe(true);
            expect((result.data as { instance?: string }).instance).toBeUndefined();
        });
    });
});

/**
 * The Stage 4 loop's other half.
 *
 * The wizard RECORDS which datapack a project should be seeded with; it never
 * imports, because an import needs a reachable instance and runs for minutes.
 * This handler is how the installer panel learns that choice, so the user does
 * not have to remember it and re-find it in a 25-name catalog.
 */
describe('the recorded sample-data choice', () => {
    it('reports the datapack the project was created with', async () => {
        const data = await target({
            name: 'demo',
            datapack: { name: 'bodea', version: 'main' },
        });

        expect(data.datapack).toEqual({ name: 'bodea', version: 'main' });
    });

    it('reports nothing when the project recorded no choice', async () => {
        const data = await target({ name: 'demo' });

        expect(data.datapack).toBeUndefined();
    });
});

/**
 * Step-04 S7, "one read": the failed creation install rides on the same answer, so the card, the
 * flyout and an agent learn it from the read they already make.
 */
describe('a failed install of the project\'s datapack', () => {
    // The fixture is a record from before `shown`, whose reason is no named sentence of ours: the
    // screen reads the fixed sentence and the raw reason goes to agents (PL-124 slice 5).
    // Words that say nothing a retry could get past: not retryable (PL-106).
    const OLD_RECORD_READ = { shown: "Demo Builder couldn't tell what went wrong.", agentDetail: DATAPACK_INSTALL_FAILURE.reason, retries: 0, retryable: false };

    it('reports its reason, for agents, and retries when the record names the project\'s datapack', async () => {
        const data = await target({ ...ACCS_PROJECT, datapack: FAILED_PACK, datapackInstallFailure: DATAPACK_INSTALL_FAILURE });

        expect(data.installFailed).toStrictEqual(OLD_RECORD_READ);
        expect(data.datapack).toStrictEqual(FAILED_PACK);
    });

    it('reports it when no instance is derivable too', async () => {
        const data = await target({ name: 'demo', datapack: FAILED_PACK, datapackInstallFailure: DATAPACK_INSTALL_FAILURE });

        expect(data.installFailed).toStrictEqual(OLD_RECORD_READ);
    });

    it('says nothing for a record about another datapack', async () => {
        const data = await target({ name: 'demo', datapack: { name: 'luma', version: '1.0.0' }, datapackInstallFailure: DATAPACK_INSTALL_FAILURE });

        expect(data).not.toHaveProperty('installFailed');
    });

    // Property 3: projects from before the field existed.
    it('says nothing for a project with no record', async () => {
        const data = await target({ name: 'demo', datapack: FAILED_PACK });

        expect(data).not.toHaveProperty('installFailed');
    });
});
