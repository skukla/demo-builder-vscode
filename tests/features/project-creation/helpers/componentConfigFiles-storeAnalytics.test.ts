/**
 * generateComponentConfigFiles — config.json's analytics names the project's store (EDS-123).
 *
 * A Bodea storefront's headers named Bodea while its analytics section still named the
 * template's store ("Main Website", ids 1). Creation writes config.json through this route, so
 * the store list the project saved has to reach the generator here. The generator is the real
 * one: what is pinned is the file creation writes.
 */

import { promises as fsPromises } from 'fs';
import { generateComponentConfigFiles } from '@/features/project-creation/helpers/componentConfigFiles';
import type { TransformedComponentDefinition } from '@/types/components';
import { createMockSetupContext, sharedEnvVars } from './envFileGenerator.testUtils';
import { createMockProject } from '../../../helpers/projectFake';

jest.mock('fs', () => ({
    promises: {
        writeFile: jest.fn(),
    },
}));

const edsComponent = {
    id: 'eds-storefront',
    name: 'EDS Storefront',
    type: 'frontend',
    configuration: {
        requiredEnvVars: [],
        optionalEnvVars: [],
        configFiles: { 'config.json': { format: 'json', generator: 'eds-config' } },
    },
} as TransformedComponentDefinition;

/** A Bodea project on ACCS whose store codes the saved store list holds. */
function bodeaContext() {
    const project = createMockProject({
        selectedStack: 'eds-accs',
        componentInstances: {
            'eds-storefront': {
                id: 'eds-storefront',
                name: 'eds-storefront',
                status: 'ready',
                path: '/p/eds',
                metadata: { githubRepo: 'o/site', daLiveOrg: 'o', daLiveSite: 'site' },
            },
        },
        commerceStoreStructure: {
            websites: [{ id: 3, code: 'bodea', name: 'Bodea Website' }],
            storeGroups: [
                {
                    id: 3,
                    code: 'bodea_store',
                    name: 'Bodea Store',
                    website_id: 3,
                    root_category_id: 9,
                },
            ],
            storeViews: [
                {
                    id: 3,
                    code: 'bodea_us',
                    name: 'Bodea US',
                    store_group_id: 3,
                    website_id: 3,
                    is_active: 1,
                },
            ],
        },
    });
    return createMockSetupContext({
        registry: { envVars: sharedEnvVars },
        config: {
            projectName: 'test-project',
            selectedPackage: 'bodea',
            components: { backend: 'adobe-commerce-accs' },
            componentConfigs: {
                'adobe-commerce-accs': {
                    ACCS_GRAPHQL_ENDPOINT: 'https://commerce.test/tenant/graphql',
                    ACCS_WEBSITE_CODE: 'bodea',
                    ACCS_STORE_CODE: 'bodea_store',
                    ACCS_STORE_VIEW_CODE: 'bodea_us',
                },
            },
        },
        project,
    });
}

describe('generateComponentConfigFiles — the analytics store (EDS-123)', () => {
    beforeEach(() => {
        jest.clearAllMocks();
    });

    it('names the project store in analytics, from the store list the project saved', async () => {
        await generateComponentConfigFiles(
            '/p/eds',
            'eds-storefront',
            edsComponent,
            bodeaContext()
        );

        const written = (fsPromises.writeFile as jest.Mock).mock.calls[0][1] as string;
        expect(JSON.parse(written).public.default.analytics).toMatchObject({
            'website-id': 3,
            'website-name': 'Bodea Website',
            'store-id': 3,
            'store-name': 'Bodea Store',
            'store-view-id': 3,
            'store-view-name': 'Bodea US',
        });
    });
});
