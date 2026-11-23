/**
 * Library pack actions through the handlers: remove your own, copy one into the
 * Data Installer. The access guard and the stores' HTTP are the boundaries; the
 * guard hands back per-store fakes so a test can see WHICH store each call reached.
 */

// The shared wall first: it owns the access-guard mock and the subject's import.
import { STORE, datapackLibraryHandlers, mockAccess } from './datapackLibraryHandlers.testUtils';
import { toText } from '../../../helpers/toText';
import { INSTALLER_WRITE_REFUSED, installerEchoRefusal } from '@/features/data-installer/handlers/datapackZipHandlers';
import { importHandlers } from '@/features/data-installer/handlers/importHandlers';
import { SHARED_IN_FILES_KEY } from '@/features/data-installer/services/sharedInFiles';
import type { DatapackDetail } from '@/features/data-installer/types';
import type { Project } from '@/types/base';
import { createMockHandlerContext } from '../../../helpers/handlerContextTestHelpers';
import { createMockWebviewPanel } from '../../../helpers/webviewPanelFake';

const INSTALLER = 'https://installer.example.test/api/v1/web/data-installer-api';
const ID = { name: 'tailspin', version: 'v1' };
const DETAIL: DatapackDetail = {
    id: ID,
    displayName: 'Tailspin B2B',
    shared: false,
    dataTypes: ['categories', 'customer_groups'],
    art: {},
    store: 'library',
    mine: true,
};
const ROWS: Record<string, unknown> = {
    categories: [{ category: { name: 'Signs' } }],
    customer_groups: [{ customer_group: { code: 'Northgate' } }],
};

const library = {
    getDatapackDetail: jest.fn(),
    getDataItem: jest.fn(),
    findDatapacks: jest.fn(),
};
/** The Data Installer's reads: only a copy where nothing landed makes any. */
const installer = { getDatapackDetail: jest.fn(), batchGetDataItems: jest.fn() };
let fetchMock: jest.Mock;

function contextFor(project: Project | null, withPanel: boolean) {
    const context = createMockHandlerContext(withPanel ? { panel: createMockWebviewPanel() } : {});
    (context.stateManager.getCurrentProject as jest.Mock).mockResolvedValue(project);
    return context;
}

function sentRoutes(): string[] {
    return fetchMock.mock.calls.map(([url]) => String(url));
}

beforeEach(() => {
    jest.clearAllMocks();
    library.getDatapackDetail.mockResolvedValue(DETAIL);
    library.getDataItem.mockImplementation(async (_id: unknown, dataType: string) => ({
        dataType,
        records: ROWS[dataType],
    }));
    library.findDatapacks.mockResolvedValue({ items: [], count: 0 });
    mockAccess.mockImplementation(async (_context: unknown, store: string) =>
        store === 'library'
            ? { ok: true, client: library, baseUrl: STORE, getToken: async () => 'tok' }
            : { ok: true, client: installer, baseUrl: INSTALLER, getToken: async () => 'tok' }
    );
    fetchMock = jest.fn(async () => ({
        ok: true,
        status: 201,
        text: async () => '{"success":true}',
    }));
    global.fetch = fetchMock as unknown as typeof fetch;
});

it("is reachable through the panel's one handler map", () => {
    for (const type of ['delete-library-datapack', 'copy-library-datapack-to-installer']) {
        expect(importHandlers).toHaveProperty([type]);
    }
});

describe('delete-library-datapack', () => {
    const remove = datapackLibraryHandlers['delete-library-datapack'];

    it('deletes the caller pack from the LIBRARY, never asking for any other store', async () => {
        fetchMock.mockResolvedValue({
            ok: true,
            status: 200,
            text: async () => '{"success":true}',
        });

        const result = await remove(contextFor(null, false), {
            datapackName: 'tailspin',
            version: 'v1',
            confirm: true,
        });

        expect(mockAccess).toHaveBeenCalledWith(expect.anything(), 'library');
        const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
        expect(url).toBe(`${STORE}/delete-datapack?datapack_name=tailspin&version=v1`);
        expect(init.method).toBe('DELETE');
        expect(result).toEqual({
            success: true,
            data: { datapackName: 'tailspin', version: 'v1', deleted: true },
        });
    });

    it('refuses without confirm:true, before calling anything', async () => {
        const result = await remove(contextFor(null, false), {
            datapackName: 'tailspin',
            version: 'v1',
        });

        // The SC reads that it was not confirmed; the field to send is the agent's (PL-124 slice 5).
        expect(result).toMatchObject({
            success: false,
            error: 'Deleting a library datapack cannot be undone, and it was not confirmed.',
            agentDetail: expect.stringContaining('confirm:true'),
        });
        expect(mockAccess).not.toHaveBeenCalled();
        expect(fetchMock).not.toHaveBeenCalled();
    });

    it('says plainly when the library holds no pack of the caller by that name', async () => {
        fetchMock.mockResolvedValue({
            ok: false,
            status: 404,
            text: async () => '{"success":false}',
        });

        const result = await remove(contextFor(null, false), {
            datapackName: 'theirs',
            version: 'v1',
            confirm: true,
        });

        expect(result).toMatchObject({
            success: false,
            error: 'My Datapacks has no datapack named theirs@v1.',
        });
    });

    it('refuses without a name and version', async () => {
        expect(await remove(contextFor(null, false), { confirm: true })).toMatchObject({
            success: false,
        });
        expect(fetchMock).not.toHaveBeenCalled();
    });

    // Step 07: a pack shared in a project file is read by reference, so deleting it leaves
    // anyone who has not yet created that project with the datapack it was made from.
    describe('a pack shared in a project file', () => {
        const WARNING =
            "You shared this datapack in a project file on 27 October. Anyone who hasn't created that project yet will get Bodea instead.";

        beforeEach(() => {
            // The datapack it was made from, as the library lists it: named as the SC sees it, never by id.
            library.findDatapacks.mockResolvedValue({
                items: [{ id: { name: 'bodea', version: 'main' }, displayName: 'Bodea', shared: true }],
                count: 1,
            });
        });

        function sharedContext() {
            const context = contextFor(null, false);
            (context.context.globalState.get as jest.Mock).mockImplementation((key: string) =>
                key === SHARED_IN_FILES_KEY ? { 'tailspin@v1': { at: '2026-10-27T15:00:00.000Z', originName: 'bodea' } } : undefined,
            );
            return context;
        }

        it('says so in the refusal without confirm, so the confirmation can show it', async () => {
            const result = await remove(sharedContext(), { datapackName: 'tailspin', version: 'v1' });

            expect(result).toMatchObject({ success: false, data: { sharedInFile: WARNING } });
            expect(library.findDatapacks).toHaveBeenCalledWith({ datapackName: 'bodea' });
            expect(fetchMock).not.toHaveBeenCalled();
        });

        it('deletes as before with confirm, and the answer carries the warning', async () => {
            fetchMock.mockResolvedValue({ ok: true, status: 200, text: async () => '{"success":true}' });

            const result = await remove(sharedContext(), { datapackName: 'tailspin', version: 'v1', confirm: true });

            expect(result).toEqual({
                success: true,
                data: { datapackName: 'tailspin', version: 'v1', deleted: true, warning: WARNING },
            });
        });
    });
});

describe('copy-library-datapack-to-installer', () => {
    const copy = datapackLibraryHandlers['copy-library-datapack-to-installer'];

    it('reads the whole pack from the library and writes it into the Data Installer', async () => {
        const result = await copy(contextFor(null, false), {
            datapackName: 'tailspin',
            version: 'v1',
            confirmName: 'tailspin',
        });

        expect(library.getDataItem.mock.calls.map((c) => c[1])).toEqual([
            'categories',
            'customer_groups',
        ]);
        expect(sentRoutes()).toEqual([
            `${INSTALLER}/create-datapack`,
            `${INSTALLER}/add-data-item`,
            `${INSTALLER}/add-data-item`,
        ]);
        const body = JSON.parse(toText((fetchMock.mock.calls[1] as [string, RequestInit])[1].body));
        expect(body).toEqual({
            datapack_name: 'tailspin',
            version: 'v1',
            data_type: 'categories',
            data: JSON.stringify(ROWS.categories),
        });
        expect(result).toEqual({
            success: true,
            data: {
                datapackName: 'tailspin',
                version: 'v1',
                target: 'installer',
                pack: 'created',
                stored: ['categories', 'customer_groups'],
                failed: [],
            },
        });
    });

    it('refuses until the pack name is sent back, before calling either store', async () => {
        const result = await copy(contextFor(null, false), {
            datapackName: 'tailspin',
            version: 'v1',
        });

        expect(result).toMatchObject({
            success: false,
            ...installerEchoRefusal('tailspin'),
            data: { sharedCatalog: true },
        });
        expect(mockAccess).not.toHaveBeenCalled();
        expect(fetchMock).not.toHaveBeenCalled();
    });

    it('never overwrites a pack already in the Data Installer', async () => {
        fetchMock.mockResolvedValueOnce({
            ok: false,
            status: 409,
            text: async () => '{"success":false}',
        });

        const result = await copy(contextFor(null, false), {
            datapackName: 'tailspin',
            version: 'v1',
            confirmName: 'tailspin',
        });

        expect(result).toMatchObject({
            success: false,
            error: expect.stringContaining('already exists'),
        });
        expect(sentRoutes()).toEqual([`${INSTALLER}/create-datapack`]);
    });

    /** Each route's answer by status; anything not named is a 201. */
    const answering = (statuses: Record<string, number>) =>
        fetchMock.mockImplementation(async (url: unknown) => {
            const status = Object.entries(statuses).find(([route]) => String(url).includes(route))?.[1] ?? 201;
            return { ok: status < 400, status, text: async () => '{"error":"refused"}' };
        });
    const copyTailspin = () => copy(contextFor(null, false), { datapackName: 'tailspin', version: 'v1', confirmName: 'tailspin' });
    const deletes = () =>
        (fetchMock.mock.calls as Array<[string, RequestInit]>).filter(([, init]) => init.method === 'DELETE').map(([url]) => url);
    const holdsNothing = () => {
        installer.getDatapackDetail.mockResolvedValue({ ...DETAIL, dataTypes: [] });
        installer.batchGetDataItems.mockResolvedValue({
            present: [],
            missing: ['categories', 'customer_groups'],
            presentCount: 0,
            missingCount: 2,
            requestedCount: 2,
        });
    };

    // DI-30 (owner, 2026-12-03: yes, in that case only). The rules are `emptyInstallerCopy.test.ts`.
    it('a copy where nothing landed deletes the empty datapack it created, so it can be copied again', async () => {
        answering({ 'add-data-item': 400 });
        holdsNothing();

        const result = await copyTailspin();

        expect(deletes()).toEqual([`${INSTALLER}/delete-datapack?datapack_name=tailspin&version=v1`]);
        expect(result).toMatchObject({
            success: false,
            error: 'No data type could be copied.',
            data: { stored: [], failed: [{ dataType: 'categories' }, { dataType: 'customer_groups' }] },
        });
    });

    it.each<[string, Record<string, number>, () => void]>([
        ['a gateway gave up waiting', { 'add-data-item': 504 }, holdsNothing],
        ['the store says it holds data', { 'add-data-item': 400 }, () => {
            holdsNothing();
            installer.getDatapackDetail.mockResolvedValue(DETAIL);
        }],
        ['the store cannot be asked', { 'add-data-item': 400 }, () => installer.getDatapackDetail.mockRejectedValue(new Error('down'))],
    ])('deletes nothing when %s, and says the datapack may be left', async (_why, statuses, arrange) => {
        answering(statuses);
        arrange();

        const result = await copyTailspin();

        expect(deletes()).toStrictEqual([]);
        expect(result).toMatchObject({
            success: false,
            error: 'No data type could be copied. The datapack may still be in the Data Installer, and then copying it again is refused.',
        });
    });

    it.each<[string, () => void]>([
        ['was there before', () => answering({ 'create-datapack': 409 })],
        ['took one data type', () => fetchMock
            .mockResolvedValueOnce({ ok: true, status: 201, text: async () => '{}' })
            .mockResolvedValueOnce({ ok: true, status: 201, text: async () => '{}' })
            .mockResolvedValueOnce({ ok: false, status: 400, text: async () => '{}' })],
        ['was being written when the connection dropped', () => fetchMock
            .mockResolvedValueOnce({ ok: true, status: 201, text: async () => '{}' })
            .mockRejectedValueOnce(new TypeError('network down'))],
    ])('never deletes, or asks about, a datapack that %s', async (_which, arrange) => {
        arrange();
        holdsNothing();

        await copyTailspin();

        expect(deletes()).toStrictEqual([]);
        expect(installer.getDatapackDetail).not.toHaveBeenCalled();
    });

    it('a copy cut off by a dropped connection says the datapack may be left', async () => {
        fetchMock
            .mockResolvedValueOnce({ ok: true, status: 201, text: async () => '{}' })
            .mockRejectedValueOnce(new TypeError('network down'));

        expect(await copyTailspin()).toMatchObject({
            success: false,
            error: 'The copy did not finish. The datapack may be in the Data Installer, and then copying it again is refused.',
        });
    });

    it('says the same when a gateway gave up waiting for the create', async () => {
        answering({ 'create-datapack': 504 });

        expect(await copyTailspin()).toMatchObject({
            error: 'The copy did not finish. The datapack may be in the Data Installer, and then copying it again is refused.',
        });
    });

    it('a copy the Data Installer refuses to create says only that', async () => {
        answering({ 'create-datapack': 400 });

        expect(await copyTailspin()).toMatchObject({ success: false, error: 'The datapack could not be copied.' });
    });

    it('a copy that failed before anything was sent says only that', async () => {
        library.getDatapackDetail.mockRejectedValueOnce(new TypeError('network down'));

        expect(await copyTailspin()).toMatchObject({ success: false, error: 'The datapack could not be copied.' });
        expect(fetchMock).not.toHaveBeenCalled();
    });

    it("passes either store's refusal through untouched", async () => {
        const refusal = { success: false, error: 'Adobe sign-in is required.' };
        mockAccess.mockImplementation(async (_c: unknown, store: string) =>
            store === 'installer'
                ? { ok: false, response: refusal }
                : { ok: true, client: library, baseUrl: STORE, getToken: async () => 'tok' }
        );

        const result = await copy(contextFor(null, false), {
            datapackName: 'tailspin',
            version: 'v1',
            confirmName: 'tailspin',
        });

        expect(result).toBe(refusal);
        expect(fetchMock).not.toHaveBeenCalled();
    });

    // 2026-11-06: Luma's gift cards name their set "Gift Card", which the Data Installer's schema refuses.
    it('sends a gift card in the Default set, by its number, and says so', async () => {
        const card = { product: { sku: '243-mb04', name: 'Gift Card', type_id: 'giftcard', attribute_set_id: 'Gift Card' } };
        library.getDatapackDetail.mockResolvedValue({ ...DETAIL, dataTypes: ['giftcards'] });
        library.getDataItem.mockResolvedValue({ dataType: 'giftcards', records: [card] });

        const result = await copy(contextFor(null, false), { datapackName: 'tailspin', version: 'v1', confirmName: 'tailspin' });

        const sent = JSON.parse(toText((fetchMock.mock.calls[1] as [string, RequestInit])[1].body)) as { data: string };
        expect(JSON.parse(sent.data)).toEqual([{ product: { ...card.product, attribute_set_id: 4 } }]);
        expect(result).toMatchObject({ success: true, data: { changed: [expect.stringContaining('1 gift card goes in the Default attribute set')] } });
    });

    it('refuses a data type the Data Installer cannot take, before anything is written, saying why', async () => {
        library.getDatapackDetail.mockResolvedValue({ ...DETAIL, dataTypes: ['categories', 'store_config'] });
        library.getDataItem.mockImplementation(async (_id: unknown, dataType: string) => ({ dataType, records: dataType === 'store_config' ? [] : ROWS.categories }));

        const result = await copy(contextFor(null, false), { datapackName: 'tailspin', version: 'v1', confirmName: 'tailspin' });

        expect(result).toMatchObject({ success: false, error: expect.stringContaining('takes no settings data, so nothing was sent') });
        expect(fetchMock).not.toHaveBeenCalled();
    });

    // Owner, 2026-11-06: our accounts cannot write to the Data Installer yet; say so in plain words.
    it.each([401, 403])('says plainly that the account cannot write to the Data Installer when it answers %i', async (status) => {
        fetchMock.mockResolvedValueOnce({ ok: false, status, text: async () => '{"success":false,"error":"ERR1201"}' });

        const result = await copy(contextFor(null, false), { datapackName: 'tailspin', version: 'v1', confirmName: 'tailspin' });

        expect(result).toMatchObject({ success: false, error: INSTALLER_WRITE_REFUSED });
        expect(sentRoutes()).toEqual([`${INSTALLER}/create-datapack`]);
    });

    it('refuses without a name and version', async () => {
        expect(await copy(contextFor(null, false), { confirmName: 'x' })).toMatchObject({
            success: false,
        });
        expect(mockAccess).not.toHaveBeenCalled();
    });
});
