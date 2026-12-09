/**
 * An uninstall's Review Records (walk F151, owner yes 2026-11-16): what it would take and what it
 * would keep, by data type and by name, read before anything is deleted. The names are the install
 * record's; which stay is the uninstall's own read-only decision (`decideRemovals`), asserted here
 * by the objects it is handed.
 */

import { readRemovalRecords } from '@/features/data-installer/handlers/removalRecords';
import { openProjectStore } from '@/features/data-installer/handlers/storeChangesHandlers';
import { type CreatedObject, type InstallRecord, readInstallRecord } from '@/features/data-installer/services/demoBuilderEngine/installRecord';
import { planDetach } from '@/features/data-installer/services/demoBuilderEngine/catalogDetach';
import { decideRemovals } from '@/features/data-installer/services/demoBuilderEngine/removers';
import { createMockHandlerContext } from '../../../helpers/handlerContextTestHelpers';
import { createMockProject } from '../../../helpers/projectFake';

jest.mock('@/features/data-installer/services/demoBuilderEngine/installRecord', () => ({
    ...jest.requireActual('@/features/data-installer/services/demoBuilderEngine/installRecord'),
    readInstallRecord: jest.fn(),
}));
jest.mock('@/features/data-installer/services/demoBuilderEngine/removers', () => ({
    ...jest.requireActual('@/features/data-installer/services/demoBuilderEngine/removers'),
    decideRemovals: jest.fn(),
}));
jest.mock('@/features/data-installer/services/demoBuilderEngine/catalogDetach', () => ({
    ...jest.requireActual('@/features/data-installer/services/demoBuilderEngine/catalogDetach'),
    planDetach: jest.fn(),
}));
jest.mock('@/features/data-installer/handlers/storeChangesHandlers', () => ({
    ...jest.requireActual('@/features/data-installer/handlers/storeChangesHandlers'),
    openProjectStore: jest.fn(),
}));

const PACK = { name: 'frescopa', version: 'main' };
const ROOT: CreatedObject = { kind: 'categories', id: '1506', key: '(root)' };
const COFFEE: CreatedObject = { kind: 'categories', id: '1507', key: 'Coffee' };
const POD: CreatedObject = { kind: 'products', id: 'csm5122', key: 'csm5122' };
const SETTING: CreatedObject = { kind: 'store_config', id: 'general/locale/code', key: 'general/locale/code' };
const RECORD: InstallRecord = {
    format: 1,
    pack: PACK,
    engine: 'demo-builder',
    startedAt: '2026-11-16T08:48:18.000Z',
    created: [ROOT, COFFEE, POD, SETTING],
};

function context() {
    const ctx = createMockHandlerContext();
    jest.mocked(ctx.stateManager.getCurrentProject).mockResolvedValue(createMockProject({ path: '/projects/scratch' }));
    return ctx;
}

beforeEach(() => {
    jest.clearAllMocks();
    jest.mocked(planDetach).mockResolvedValue([]);
    jest.mocked(readInstallRecord).mockResolvedValue(RECORD);
    const get = jest.fn();
    jest.mocked(openProjectStore).mockResolvedValue({
        project: createMockProject(),
        deps: { commerce: async () => ({ get, send: jest.fn() }) },
    } as unknown as Awaited<ReturnType<typeof openProjectStore>>);
    jest.mocked(decideRemovals).mockResolvedValue({
        take: [POD, COFFEE],
        kept: [{ object: ROOT, kind: 'category', name: 'Frescopa', count: 0, holds: 'category', rootOfStore: 'Tailspin Test Store' }],
    });
});

// DI-25 review F3: a shared catalog the uninstall empties first and then deletes is shown going,
// as the uninstall decides it, and the preview writes nothing.
describe('readRemovalRecords, with a shared catalog the uninstall would empty first', () => {
    const CATALOG: CreatedObject = { kind: 'b2b_shared_catalogs', id: '41', key: 'Gold' };

    it('decides with what the uninstall would take out of the catalog counted as gone, sending nothing', async () => {
        jest.mocked(readInstallRecord).mockResolvedValue({ ...RECORD, created: [CATALOG] });
        jest.mocked(planDetach).mockResolvedValue([{ catalog: CATALOG, products: ['old-sku'], categories: [], staying: () => true }]);
        jest.mocked(decideRemovals).mockResolvedValue({ take: [CATALOG], kept: [] });

        const answer = await readRemovalRecords(context(), PACK);

        const options = jest.mocked(decideRemovals).mock.calls[0]?.[2];
        expect(options?.detaching?.('41', 'products', 'old-sku')).toBe(true);
        expect(options?.detaching?.('41', 'products', 'another')).toBe(false);
        expect(answer).toMatchObject({ success: true, data: { records: { b2b_shared_catalogs: ['Gold'] }, kept: {} } });
    });

    it('CONTROL: with nothing to take out, decides as before', async () => {
        jest.mocked(planDetach).mockResolvedValue([]);

        await readRemovalRecords(context(), PACK);

        expect(jest.mocked(decideRemovals).mock.calls[0]).toHaveLength(2);
    });
});

describe('readRemovalRecords', () => {
    it('lists what would go and what would stay, by type, a kept root by its name in the store', async () => {
        const answer = await readRemovalRecords(context(), PACK);

        expect(answer).toStrictEqual({
            success: true,
            data: {
                records: { store_config: ['general/locale/code'], products: ['csm5122'], categories: ['Coffee'] },
                kept: { categories: ['Frescopa'] },
                // No pack read handed in: no names.
                productNames: {},
                trees: { categories: [{ name: 'Coffee', id: 'Coffee' }] },
            },
        });
    });

    // Owner, 2026-11-16: the categories as the tree Install, Switch and Save draw, under the pack's
    // root by its name, never a list of paths and never the record key "(root)".
    it('draws the categories it would take as a tree under the root, named from the datapack', async () => {
        const bagged: CreatedObject = { kind: 'categories', id: '1508', key: 'Coffee/Bagged Coffee' };
        jest.mocked(decideRemovals).mockResolvedValue({ take: [bagged, COFFEE, ROOT], kept: [] });

        const answer = await readRemovalRecords(context(), PACK, async () => ({
            categories: { root_category: { name: 'Frescopa' }, categories: [] },
        }));

        expect(answer).toMatchObject({
            data: {
                records: { categories: ['Coffee/Bagged Coffee', 'Coffee', 'Frescopa'] },
                trees: {
                    categories: [
                        {
                            name: 'Frescopa',
                            id: '(root)',
                            children: [{ name: 'Coffee', id: 'Coffee', children: [{ name: 'Bagged Coffee', id: 'Coffee/Bagged Coffee' }] }],
                        },
                    ],
                },
            },
        });
    });

    it('decides what stays the way the uninstall does: every recorded object but the settings, which are put back', async () => {
        await readRemovalRecords(context(), PACK);

        const handed = jest.mocked(decideRemovals).mock.calls[0][1].map((o) => o.kind);
        expect(handed).not.toContain('store_config');
        expect(handed).toEqual(expect.arrayContaining(['categories', 'products']));
    });

    // Walk F187 (owner, 2026-11-16): what the store had before the datapack stays, so it is not the
    // uninstall's to list as going.
    it('hands the decision nothing the store had before', async () => {
        const CABLES: CreatedObject = { kind: 'categories', id: '42', key: 'Cables', adopted: true };
        jest.mocked(readInstallRecord).mockResolvedValue({ ...RECORD, created: [ROOT, COFFEE, CABLES, POD] });

        await readRemovalRecords(context(), PACK);

        const handed = jest.mocked(decideRemovals).mock.calls[0][1].map((o) => o.id);
        expect(handed).not.toContain('42');
        expect(handed).toEqual(expect.arrayContaining(['1506', '1507', 'csm5122']));
    });

    // Walk F147: the products' names, from the datapack's own rows, for the Name column.
    it("names the products from the datapack's rows", async () => {
        const answer = await readRemovalRecords(context(), PACK, async () => ({
            products: [{ product: { sku: 'csm5122', name: 'Morning Muse Light Roast Pod' } }],
        }));

        expect(answer).toMatchObject({ data: { productNames: { csm5122: 'Morning Muse Light Roast Pod' } } });
    });

    it('lists nothing when Demo Builder holds no record of installing it', async () => {
        jest.mocked(readInstallRecord).mockResolvedValue(undefined);

        expect(await readRemovalRecords(context(), PACK)).toStrictEqual({ success: true, data: { records: {}, kept: {} } });
        expect(decideRemovals).not.toHaveBeenCalled();
    });
});
