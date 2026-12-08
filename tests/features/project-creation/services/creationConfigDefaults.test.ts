/**
 * fillCreationDefaults — the defaults a project is saved with, whichever door made it.
 *
 * Driven against the REAL catalog (components.json, demo-packages.json, stacks.json):
 * the bug this pins was a gap between two readers of that catalog, and a hand-built
 * registry would agree with whatever this module assumes.
 *
 * REGRESSION (Tailspin, 2026-10-06): an agent created the project through
 * create_project, which never mounts the wizard's settings screen — the only place
 * defaults were filled. "Product Images from AEM Assets" (default Enabled) was never
 * saved, the storefront published `commerce-assets-enabled: false`, and every
 * product image broke.
 */

import * as path from 'path';
import { ComponentRegistryManager } from '@/features/components/services/ComponentRegistryManager';
import { buildCommerceEndpoints } from '@/features/ai/server/commerceEndpointsTool';
import { generateConfigJson } from '@/features/eds/services/configGenerator';
import { parseStorefrontConfigJson } from '@/features/eds/services/storefront/servedStorefrontConfig';
import { configGeneratorParamsFrom } from '@/features/eds/services/storefrontConfigParams';
import { fillCreationDefaults } from '@/features/project-creation/services/creationConfigDefaults';
import type { ComponentRegistry } from '@/types/components';
import type { ComponentConfigs } from '@/types/webview';
import type { ProjectCreationConfig } from '@/types/webviewRequests';
import { createMockLogger } from '../../../helpers/loggerFake';
import { createMockProject } from '../../../helpers/projectFake';

const REPO_ROOT = path.resolve(__dirname, '../../../..');

let registry: ComponentRegistry;

beforeAll(async () => {
    registry = await new ComponentRegistryManager(REPO_ROOT).loadRegistry();
});

/** What creation receives for a stack + package, as buildProjectConfig shapes it. */
function creation(
    stackId: 'eds-accs' | 'eds-paas' | 'headless-paas',
    selectedPackage = 'citisignal',
): Pick<ProjectCreationConfig, 'components' | 'selectedPackage' | 'selectedStack' | 'demo'> {
    const [frontend, backend] = {
        'eds-accs': ['eds-storefront', 'adobe-commerce-accs'],
        'eds-paas': ['eds-storefront', 'adobe-commerce-paas'],
        'headless-paas': ['headless', 'adobe-commerce-paas'],
    }[stackId];
    return {
        components: { frontend, backend, dependencies: [], integrations: [], appBuilder: [] },
        selectedPackage,
        selectedStack: stackId,
    };
}

describe('fillCreationDefaults', () => {
    it('saves AEM Assets as enabled on an agent-made EDS project — the Tailspin case', () => {
        const filled = fillCreationDefaults(creation('eds-accs'), registry, {});

        expect(filled['eds-storefront']?.AEM_ASSETS_ENABLED).toBe('true');
    });

    it("saves the brand's store codes, on the backend only", () => {
        // The wizard fills these from the package; an agent that passed no
        // storeScope used to get none at all.
        const filled = fillCreationDefaults(creation('eds-accs', 'bodea'), registry, {});

        expect(filled['adobe-commerce-accs']).toMatchObject({
            ACCS_WEBSITE_CODE: 'bodea',
            ACCS_STORE_CODE: 'bodea_store',
            ACCS_STORE_VIEW_CODE: 'bodea_us',
        });
    });

    it('falls back to the catalog default where the package names none', () => {
        const filled = fillCreationDefaults(creation('eds-paas'), registry, {});

        expect(filled['adobe-commerce-paas']?.PAAS_CATALOG_SERVICE_ENDPOINT).toBe(
            'https://catalog-service-sandbox.adobe.io/graphql',
        );
    });

    it('never overrides a store scope the caller chose', () => {
        const stated: ComponentConfigs = {
            'adobe-commerce-accs': {
                ACCS_WEBSITE_CODE: 'tailspin',
                ACCS_STORE_CODE: 'tailspin_store',
                ACCS_STORE_VIEW_CODE: 'tailspin_us',
            },
        };

        const filled = fillCreationDefaults(creation('eds-accs', 'bodea'), registry, stated);

        expect(filled['adobe-commerce-accs']).toMatchObject(stated['adobe-commerce-accs']);
    });

    it('keeps a saved "false" and a value the user cleared', () => {
        const filled = fillCreationDefaults(creation('eds-accs'), registry, {
            'eds-storefront': { AEM_ASSETS_ENABLED: 'false' },
            'adobe-commerce-accs': { ACCS_STORE_CODE: '' },
        });

        expect(filled['eds-storefront']?.AEM_ASSETS_ENABLED).toBe('false');
        expect(filled['adobe-commerce-accs']?.ACCS_STORE_CODE).toBe('');
    });

    it('fills nothing for a component the stack does not have', () => {
        const filled = fillCreationDefaults(creation('headless-paas'), registry, {});

        expect(filled['eds-storefront']).toBeUndefined();
    });

    it('leaves a wizard creation exactly as it was — the screen already filled it', () => {
        const wizardFilled = fillCreationDefaults(creation('eds-accs'), registry, {});

        expect(fillCreationDefaults(creation('eds-accs'), registry, wizardFilled)).toBe(wizardFilled);
    });

    it('does not edit the object it was handed', () => {
        const input: ComponentConfigs = { 'eds-storefront': {} };

        fillCreationDefaults(creation('eds-accs'), registry, input);

        expect(input).toEqual({ 'eds-storefront': {} });
    });

    it('changes nothing with no stack selection', () => {
        const input: ComponentConfigs = {};

        expect(fillCreationDefaults({ selectedPackage: 'citisignal' }, registry, input)).toBe(input);
    });
});

// EDS-120 / EDS-114 (GitHub issue #4, parts 1 and 3): an agent's create_project with no
// storeScope sends only the GraphQL endpoint. The config.json rendered from the filled settings
// names the package's store, and that is the store the category pages are planned for.
describe("an agent's Bodea create: the store config.json names", () => {
    const ENDPOINT = 'https://accs.example.test/graphql';
    const agentRequest: ComponentConfigs = { 'adobe-commerce-accs': { ACCS_GRAPHQL_ENDPOINT: ENDPOINT } };

    function rendered(componentConfigs: ComponentConfigs) {
        const params = configGeneratorParamsFrom({
            metadata: { githubRepo: 'acme/bodea-demo' },
            componentConfigs,
            providedEndpoint: undefined,
            backendId: 'adobe-commerce-accs',
            selectedAddons: [],
            selectedPackage: 'bodea',
            storeStructure: undefined,
            demo: undefined,
        });
        const result = generateConfigJson(params, createMockLogger());
        return parseStorefrontConfigJson(JSON.parse(result.content ?? '{}'))?.scope;
    }

    it("is the package's, not the template's", () => {
        const filled = fillCreationDefaults(creation('eds-accs', 'bodea'), registry, agentRequest);

        expect(rendered(filled)).toEqual({ websiteCode: 'bodea', storeCode: 'bodea_store', storeViewCode: 'bodea_us' });
    });

    it('CONTROL: the raw request alone renders the template store beta.153 published', () => {
        expect(rendered(agentRequest)).toEqual({ websiteCode: 'base', storeCode: 'default', storeViewCode: 'default' });
    });

    it('is the store the category pages are planned for', () => {
        const filled = fillCreationDefaults(creation('eds-accs', 'bodea'), registry, agentRequest);
        const project = createMockProject({
            selectedPackage: 'bodea',
            selectedStack: 'eds-accs',
            componentSelections: { backend: 'adobe-commerce-accs' },
            componentConfigs: filled,
        });

        const plannedWith = buildCommerceEndpoints(project).headers.cs ?? {};

        expect(rendered(filled)).toEqual({
            websiteCode: plannedWith['Magento-Website-Code'],
            storeCode: plannedWith['Magento-Store-Code'],
            storeViewCode: plannedWith['Magento-Store-View-Code'],
        });
    });
});
