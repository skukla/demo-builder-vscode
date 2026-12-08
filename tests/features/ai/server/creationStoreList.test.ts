/**
 * The store list an agent's Edge Delivery creation records (EDS-123).
 *
 * An agent's plain create_project saved no store list, so config.json's analytics kept the
 * template's "Main Website" under a Bodea storefront. The read itself is pinned in
 * storeStructureReader.test.ts; here, when it is made and what a failure does.
 */

const mockRead = jest.fn();
jest.mock('@/features/eds/services/storeStructureReader', () => ({
    readAccsStoreList: (...args: unknown[]) => mockRead(...args),
}));

import { storeListForCreation } from '@/features/ai/server/creationStoreList';
import type { CommerceStoreStructure } from '@/types/commerceStore';
import type { HandlerContext } from '@/types/handlers';
import { createMockHandlerContext } from '../../../helpers/handlerContextTestHelpers';

const ENDPOINT = 'https://accs.example.test/graphql';

const LIST: CommerceStoreStructure = {
    websites: [{ id: 3, code: 'bodea', name: 'Bodea Website' }],
    storeGroups: [
        { id: 3, code: 'bodea_store', name: 'Bodea Store', website_id: 3, root_category_id: 2 },
    ],
    storeViews: [
        {
            id: 4,
            code: 'bodea_en',
            name: 'Bodea Store View',
            store_group_id: 3,
            website_id: 3,
            is_active: 1,
        },
    ],
};

/** A context whose signed-in token is `token`. */
function signedIn(token: string | undefined): HandlerContext {
    const inspectToken = jest
        .fn()
        .mockResolvedValue({ valid: Boolean(token), expiresIn: 60, token });
    return createMockHandlerContext({
        authManager: {
            getTokenManager: () => ({ inspectToken }),
        } as unknown as HandlerContext['authManager'],
    });
}

describe('storeListForCreation', () => {
    beforeEach(() => {
        mockRead.mockReset();
        mockRead.mockResolvedValue({ success: true, data: LIST });
    });

    it('reads an ACCS backend with the endpoint, organization and held token', async () => {
        const list = await storeListForCreation(signedIn('tok'), {
            stackId: 'eds-accs',
            accsEndpoint: ENDPOINT,
            orgId: 'org-1',
        });

        expect(list).toBe(LIST);
        expect(mockRead).toHaveBeenCalledWith(ENDPOINT, 'org-1', 'tok');
    });

    it("keeps a project file's list and reads nothing", async () => {
        const seeded = { ...LIST, websites: [] };

        const list = await storeListForCreation(signedIn('tok'), {
            stackId: 'eds-accs',
            accsEndpoint: ENDPOINT,
            seeded,
        });

        expect(list).toBe(seeded);
        expect(mockRead).not.toHaveBeenCalled();
    });

    it('reads nothing for a PaaS backend, which needs credentials creation does not hold', async () => {
        expect(
            await storeListForCreation(signedIn('tok'), {
                stackId: 'eds-paas',
                accsEndpoint: ENDPOINT,
            })
        ).toBeUndefined();
        expect(mockRead).not.toHaveBeenCalled();
    });

    it('reads nothing without an endpoint', async () => {
        expect(
            await storeListForCreation(signedIn('tok'), { stackId: 'eds-accs' })
        ).toBeUndefined();
        expect(mockRead).not.toHaveBeenCalled();
    });

    it('goes on without a list when the read fails', async () => {
        mockRead.mockResolvedValue({ success: false, error: 'Connection timed out.' });

        expect(
            await storeListForCreation(signedIn('tok'), { stackId: 'eds-accs', accsEndpoint: ENDPOINT })
        ).toBeUndefined();
    });

    it('goes on without a list when the read throws', async () => {
        mockRead.mockRejectedValue(new Error('socket hang up'));

        await expect(
            storeListForCreation(signedIn('tok'), { stackId: 'eds-accs', accsEndpoint: ENDPOINT })
        ).resolves.toBeUndefined();
    });
});
