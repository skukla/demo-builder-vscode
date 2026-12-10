/**
 * create_project records the backend's store list on an agent's Edge Delivery project (EDS-123).
 *
 * config.json's analytics names the store from the saved store list. The wizard saves one; an
 * agent's plain create_project saved none, so a Bodea storefront's analytics said "Main Website"
 * while its headers said Bodea. When the list is read is pinned in creationStoreList.test.ts;
 * here, that what it returns reaches the creation config. Mocks are owned by
 * `createProjectTool.testUtils.ts`.
 */

const mockStoreList = jest.fn();
jest.mock('@/features/ai/server/creationStoreList', () => ({
    storeListForCreation: (...args: unknown[]) => mockStoreList(...args),
}));

import {
    EDS,
    capturedWizardState,
    defaultStorefrontSetup,
    getAdobeTarget,
    toolServer,
} from './createProjectTool.testUtils';
import type { CommerceStoreStructure } from '@/types/commerceStore';

const ACCS = { ...EDS, stack: 'eds-accs', accsEndpoint: 'https://accs.example/graphql' };

const LIST: CommerceStoreStructure = {
    websites: [{ id: 3, code: 'bodea', name: 'Bodea Website' }],
    storeGroups: [
        { id: 3, code: 'bodea_store', name: 'Bodea Store', website_id: 3, root_category_id: 2 },
    ],
    storeViews: [],
};

beforeEach(() => {
    jest.clearAllMocks();
    defaultStorefrontSetup();
    mockStoreList.mockResolvedValue(LIST);
});

describe('create_project — the store list config.json names its store from', () => {
    it('asks for the list with the endpoint and organization, and records it', async () => {
        const session = { orgId: 'org-session', orgName: 'Demo Org' };
        // Read twice: by the tool's check for missing inputs (AI-97), then by the creation.
        (getAdobeTarget as jest.Mock).mockReturnValueOnce(session).mockReturnValueOnce(session);

        await toolServer().call(ACCS);

        expect(mockStoreList).toHaveBeenCalledWith(
            expect.anything(),
            expect.objectContaining({
                stackId: 'eds-accs',
                accsEndpoint: ACCS.accsEndpoint,
                orgId: 'org-session',
            })
        );
        expect(capturedWizardState().storeDiscoveryData).toBe(LIST);
    });

    // A datapack makes a seed, which brings no store list of its own: the list read survives it.
    it('records the list on a create that also chooses a datapack', async () => {
        await toolServer().call({ ...ACCS, datapack: { name: 'citisignal', version: 'main' } });

        expect(capturedWizardState().storeDiscoveryData).toBe(LIST);
    });

    it('records no list when none could be had', async () => {
        mockStoreList.mockResolvedValue(undefined);

        await toolServer().call(EDS);

        expect(capturedWizardState().storeDiscoveryData).toBeUndefined();
    });
});
