/**
 * Renaming a library pack (datapack-engine step 07): every version of the SC's own pack takes
 * the new display name, through the library's `update-datapack-metadata`. The project is never
 * written: no pack follows a project's name any more (owner 2026-11-03).
 */

// The shared wall first: it owns the access-guard mock and the subject's import.
import { STORE, datapackLibraryHandlers, mockAccess } from './datapackLibraryHandlers.testUtils';
import { toText } from '../../../helpers/toText';
import { importHandlers } from '@/features/data-installer/handlers/importHandlers';
import type { DatapackSummary } from '@/features/data-installer/types';
import type { Project } from '@/types/base';
import { ErrorCode } from '@/types/errorCodes';
import { createMockHandlerContext } from '../../../helpers/handlerContextTestHelpers';
import { PACK_NAMES_KEY } from '@/features/data-installer/services/packNames';
import { createMockProject } from '../../../helpers/projectFake';

const rename = datapackLibraryHandlers['rename-library-datapack'];

const row = (name: string, version: string, mine: boolean): DatapackSummary => ({
    id: { name, version },
    displayName: 'Acme Demo',
    shared: false,
    dataTypes: ['products'],
    art: {},
    store: 'library',
    ...(mine ? { mine } : {}),
});

const library = { findDatapacks: jest.fn() };
let fetchMock: jest.Mock;

function contextFor(project: Project | null) {
    const context = createMockHandlerContext();
    (context.stateManager.getCurrentProject as jest.Mock).mockResolvedValue(project);
    return context;
}

/** Each PUT the writer sent, as the body it carried. */
function puts(): unknown[] {
    return fetchMock.mock.calls
        .filter(([url, init]) => String(url) === `${STORE}/update-datapack-metadata` && (init as RequestInit).method === 'PUT')
        .map(([, init]) => JSON.parse(toText((init as RequestInit).body)));
}

beforeEach(() => {
    jest.clearAllMocks();
    library.findDatapacks.mockResolvedValue({
        items: [row('acme-1a2b3c', '20261028-090000', true), row('acme-1a2b3c', '20261029-183005', true), row('acme-1a2b3c', 'theirs', false)],
        count: 3,
    });
    mockAccess.mockResolvedValue({ ok: true, client: library, baseUrl: STORE, getToken: async () => 'tok' });
    fetchMock = jest.fn(async () => ({ ok: true, status: 200, text: async () => '{"success":true}' }));
    global.fetch = fetchMock as unknown as typeof fetch;
});

it("is reachable through the panel's one handler map", () => {
    expect(importHandlers).toHaveProperty(['rename-library-datapack']);
});

it("renames every version of the SC's own pack, asked of the library by name", async () => {
    const result = await rename(contextFor(null), { datapackName: 'acme-1a2b3c', displayName: '  Acme Q4 ', confirm: true });

    expect(mockAccess).toHaveBeenCalledWith(expect.anything(), 'library');
    expect(library.findDatapacks).toHaveBeenCalledWith({ datapackName: 'acme-1a2b3c' });
    expect(puts()).toEqual([
        { datapack_name: 'acme-1a2b3c', version: '20261028-090000', display_name: 'Acme Q4' },
        { datapack_name: 'acme-1a2b3c', version: '20261029-183005', display_name: 'Acme Q4' },
    ]);
    expect(result).toEqual({ success: true, data: { datapackName: 'acme-1a2b3c', displayName: 'Acme Q4', versions: 2 } });
});

it('remembers the new name, so the dashboard card shows it at once (F69)', async () => {
    const context = contextFor(null);

    await rename(context, { datapackName: 'acme-1a2b3c', displayName: 'Acme Q4', confirm: true });

    expect(context.context.globalState.update).toHaveBeenCalledWith(PACK_NAMES_KEY, { 'acme-1a2b3c': 'Acme Q4' });
});

it('never writes to the project: no pack follows a project any more', async () => {
    const context = contextFor(createMockProject({ name: 'acme', datapack: { name: 'acme-1a2b3c', version: '1', store: 'library' } }));

    await rename(context, { datapackName: 'acme-1a2b3c', displayName: 'Acme Q4', confirm: true });

    expect(context.stateManager.saveProject).not.toHaveBeenCalled();
});

it('refuses without confirm:true, before calling anything', async () => {
    const result = await rename(contextFor(null), { datapackName: 'acme-1a2b3c', displayName: 'Acme Q4' });

    // The SC reads that it was not confirmed; the field to send is the agent's (PL-124 slice 5).
    expect(result).toMatchObject({
        success: false,
        error: 'Renaming changes the name everyone sees for this datapack, and it was not confirmed.',
        agentDetail: expect.stringContaining('confirm:true'),
        code: ErrorCode.INVALID_OPERATION,
    });
    expect(mockAccess).not.toHaveBeenCalled();
});

it('refuses a blank name, or no pack named', async () => {
    expect(await rename(contextFor(null), { datapackName: 'acme-1a2b3c', displayName: '   ', confirm: true })).toMatchObject({ success: false });
    expect(await rename(contextFor(null), { displayName: 'Acme Q4', confirm: true })).toMatchObject({ success: false });
    expect(fetchMock).not.toHaveBeenCalled();
});

it('refuses a pack the SC owns no version of, writing nothing', async () => {
    library.findDatapacks.mockResolvedValue({ items: [row('acme-1a2b3c', 'theirs', false)], count: 1 });

    const result = await rename(contextFor(null), { datapackName: 'acme-1a2b3c', displayName: 'Acme Q4', confirm: true });

    expect(result).toMatchObject({ success: false, error: 'My Datapacks has no datapack named acme-1a2b3c.' });
    expect(puts()).toStrictEqual([]);
});
