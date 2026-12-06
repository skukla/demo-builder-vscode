/**
 * What every Data Installer tool row lets a caller send, and how the call reaches its handler.
 *
 * What is pinned, and why:
 *
 * - **Every row's input, key by key: which keys exist and which may be left out.** The MCP layer
 *   validates a call against these before any handler runs, so a key that disappears, or a required
 *   key that turns optional, changes what an agent can do with no error anywhere.
 * - **Every closed list and every bound.** `source`, `changes`, `to`, the 45-second wait, the
 *   skipped-row offset, the per-project answers of `clear_commerce_instance`: each decides whether a
 *   call is refused before dispatch.
 * - **Two calls driven through the real registrar, asserting the ARGUMENT the handler receives**:
 *   `add_datapack_from_file` forces `target: 'library'` over whatever the caller sends (D7), and
 *   `clear_commerce_instance` reaches `clear-commerce-instance` with the answers read per project.
 *   A mocked handler answers the same whatever it is handed, so the payload itself is asserted.
 */

import { z } from 'zod';
import { DATA_INSTALLER_DESCRIPTORS } from '@/features/ai/server/dataInstallerDescriptors';
import { registerDescriptorTools } from '@/features/ai/server/toolDescriptors';
import { importHandlers } from '@/features/data-installer/handlers/importHandlers';
import type { HandlerContext, HandlerResponse } from '@/types/handlers';
import { createMockHandlerContext } from '../../../helpers/handlerContextTestHelpers';
import { fakeServer } from './toolDescriptors.testUtils';

const row = (tool: string) => {
    const found = DATA_INSTALLER_DESCRIPTORS.find((d) => d.tool === tool);
    if (!found) throw new Error(`no row ${tool}`);
    return found;
};
const schemaOf = (tool: string): Record<string, z.ZodTypeAny> => row(tool).inputSchema ?? {};
const accepts = (field: z.ZodTypeAny, value: unknown) => field.safeParse(value).success;

const ID = { datapackName: 'bodea', version: 'main' };
const TARGET = { commerceInstance: 'inst-1', dataTypes: ['products'] };
const SCOPE = { websiteCode: 'base', storeCode: 'default', source: 'library' };

/**
 * A call that sends every key each row takes, valid, and the keys it may not leave out. The rows
 * whose input is shared (the import trio) are listed whole, so a key lost from the shared part
 * fails here for every row that carries it.
 */
const CALLS: Record<string, { call: Record<string, unknown>; required: string[] }> = {
    get_datapack_import_status: { call: { waitSeconds: 10, skippedFrom: 50 }, required: [] },
    list_datapack_export_items: {
        call: { ...ID, source: 'installer', dataType: 'products', limit: 5 },
        required: ['dataType'],
    },
    validate_datapack_import: {
        call: { ...ID, ...TARGET, ...SCOPE },
        required: ['commerceInstance', 'dataTypes', 'datapackName', 'version'],
    },
    preview_datapack_changes: {
        call: { ...ID, source: 'library', dataTypes: ['products'], added: true },
        required: ['datapackName', 'version'],
    },
    verify_datapack_install: { call: { ...ID, source: 'installer' }, required: ['datapackName', 'version'] },
    save_store_changes_to_pack: {
        call: {
            ...ID,
            source: 'library',
            selections: { products: { sku: ['VR-Rack'] } },
            wholeKinds: ['customers'],
            saveAs: { displayName: 'My Bodea' },
        },
        required: [],
    },
    check_demo_data: { call: { websites: ['bodea'] }, required: [] },
    clear_demo_data: {
        call: { token: 't-1', changes: 'keep', saveAs: { displayName: 'My Bodea' } },
        required: ['token'],
    },
    clear_commerce_instance: {
        call: { token: 'instance-1', understood: true, changes: { '/p/a': 'keep' }, saveAs: { '/p/a': 'Mine' } },
        required: ['token', 'understood'],
    },
    install_datapack: {
        call: { ...ID, ...TARGET, ...SCOPE, waitSeconds: 45, changes: 'drop', saveAs: { displayName: 'X' }, added: 'keep' },
        required: ['commerceInstance', 'dataTypes', 'datapackName', 'version'],
    },
    // No `alwaysSave`: nothing reads it any more (the window's box was removed, step 03, S6).
    uninstall_datapack: {
        call: { ...ID, ...TARGET, ...SCOPE, waitSeconds: 0, changes: 'keep', saveAs: { displayName: 'X' }, added: 'remove' },
        required: ['commerceInstance', 'datapackName', 'version'],
    },
    undo_last_save: { call: { datapackName: 'my-bodea', waitSeconds: 45 }, required: ['datapackName'] },
    // restore_datapack and update_datapack take no version and no target.
    restore_datapack: {
        call: { datapackName: 'my-bodea', to: 'original', changes: 'keep', waitSeconds: 45 },
        required: ['datapackName'],
    },
    update_datapack: {
        call: { datapackName: 'bodea', dataTypes: ['products'], waitSeconds: 45 },
        required: ['datapackName'],
    },
    create_datapack: {
        call: {
            ...ID,
            dataTypes: ['products'],
            selections: { products: { sku: [1] } },
            wholeKinds: ['products'],
            saveAs: { displayName: 'Mine' },
            aco: false,
            storeViews: ['default'],
            confirmName: 'bodea',
        },
        required: [],
    },
    save_datapack_zip: {
        call: { ...ID, source: 'library', path: 'packs/', dataTypes: ['products', 'categories'] },
        required: ['datapackName', 'path', 'version'],
    },
    build_datapack_from_export: {
        call: {
            exportPath: 'export.csv',
            path: 'packs/',
            datapackName: 'luma',
            version: 'main',
            displayName: 'Luma',
            description: 'One line',
            basePath: 'base.datapack.zip',
            importForm: true,
        },
        required: ['datapackName', 'displayName', 'exportPath', 'version'],
    },
    read_datapack_file: { call: { path: 'p.datapack.zip' }, required: ['path'] },
    add_datapack_from_file: {
        call: { path: 'p.datapack.zip', update: false, saveAs: 'My Luma 2' },
        required: ['path'],
    },
    delete_library_datapack: {
        call: { datapackName: 'mine', version: 'main', everyVersion: false, keepSettingsLayer: true },
        required: ['datapackName'],
    },
    rename_datapack: { call: { datapackName: 'mine', displayName: 'Mine' }, required: ['datapackName', 'displayName'] },
    share_datapack: { call: { datapackName: 'mine', shared: true }, required: ['datapackName', 'shared'] },
    mark_demo_builder_datapack: {
        call: { datapackName: 'mine', demoBuilder: true },
        required: ['datapackName', 'demoBuilder'],
    },
};

describe('what each row takes, and what it may leave out', () => {
    // The table is the list every check below walks: a row it misses would be checked by nothing.
    it('lists every row that takes input, and no row that does not exist', () => {
        const withInput = DATA_INSTALLER_DESCRIPTORS.filter((d) => d.inputSchema).map((d) => d.tool);

        expect(Object.keys(CALLS).sort()).toEqual(withInput.sort());
    });

    it.each(Object.entries(CALLS))('%s takes exactly these keys, all valid together', (tool, { call }) => {
        expect(Object.keys(schemaOf(tool)).sort()).toEqual(Object.keys(call).sort());
        expect(z.object(schemaOf(tool)).strict().safeParse(call).error).toBeUndefined();
    });

    it.each(Object.entries(CALLS))('%s refuses a call without a required key, and only those', (tool, { required }) => {
        const optional = Object.entries(schemaOf(tool))
            .filter(([, field]) => accepts(field, undefined))
            .map(([key]) => key);
        const missing = Object.keys(schemaOf(tool)).filter((key) => !optional.includes(key));

        expect(missing.sort()).toEqual([...required].sort());
    });
});

describe('the closed lists', () => {
    it.each([
        ['list_datapack_export_items'],
        ['preview_datapack_changes'],
        ['verify_datapack_install'],
        ['save_store_changes_to_pack'],
        ['validate_datapack_import'],
        ['install_datapack'],
        ['uninstall_datapack'],
        ['save_datapack_zip'],
    ])('%s reads a pack from the installer or the library, and nowhere else', (tool) => {
        const { source } = schemaOf(tool);

        expect(accepts(source, 'installer')).toBe(true);
        expect(accepts(source, 'library')).toBe(true);
        expect(accepts(source, 'catalog')).toBe(false);
    });

    it.each([['clear_demo_data'], ['install_datapack'], ['uninstall_datapack'], ['restore_datapack']])(
        '%s answers the user\'s changes with keep or drop',
        (tool) => {
            const { changes } = schemaOf(tool);

            expect(accepts(changes, 'keep')).toBe(true);
            expect(accepts(changes, 'drop')).toBe(true);
            expect(accepts(changes, 'maybe')).toBe(false);
        },
    );

    it('restore_datapack goes back to the last save or the original, nothing else', () => {
        const { to } = schemaOf('restore_datapack');

        expect(accepts(to, 'lastSaved')).toBe(true);
        expect(accepts(to, 'original')).toBe(true);
        expect(accepts(to, 'latest')).toBe(false);
    });
});

describe('the bounds', () => {
    it.each([['install_datapack'], ['uninstall_datapack'], ['undo_last_save'], ['restore_datapack'], ['update_datapack'], ['get_datapack_import_status']])(
        '%s waits from 0 up to 45 seconds',
        (tool) => {
            const { waitSeconds } = schemaOf(tool);

            expect(accepts(waitSeconds, 0)).toBe(true);
            expect(accepts(waitSeconds, 45)).toBe(true);
            expect(accepts(waitSeconds, -1)).toBe(false);
            expect(accepts(waitSeconds, 46)).toBe(false);
        },
    );

    it('pages the skipped rows from a whole, non-negative offset', () => {
        const { skippedFrom } = schemaOf('get_datapack_import_status');

        expect(accepts(skippedFrom, 0)).toBe(true);
        expect(accepts(skippedFrom, 50)).toBe(true);
        expect(accepts(skippedFrom, -1)).toBe(false);
        expect(accepts(skippedFrom, 1.5)).toBe(false);
    });

    it('takes website codes for the instance check, refusing an empty one', () => {
        const { websites } = schemaOf('check_demo_data');

        expect(accepts(websites, ['bodea', 'tailspin'])).toBe(true);
        expect(accepts(websites, [''])).toBe(false);
    });

    it('clear_commerce_instance answers by a non-empty project path, with a non-empty name', () => {
        const { changes, saveAs, understood } = schemaOf('clear_commerce_instance');

        expect(accepts(changes, { '/p/a': 'drop', '/p/b': 'keep' })).toBe(true);
        expect(accepts(changes, { '': 'drop' })).toBe(false);
        expect(accepts(changes, { '/p/a': 'maybe' })).toBe(false);
        expect(accepts(saveAs, { '/p/a': 'My Neighbour' })).toBe(true);
        expect(accepts(saveAs, { '/p/a': '' })).toBe(false);
        expect(accepts(understood, true)).toBe(true);
        expect(accepts(understood, false)).toBe(false);
    });

    it('save_datapack_zip saves one or more named data types, never an empty list', () => {
        const { dataTypes } = schemaOf('save_datapack_zip');

        expect(accepts(dataTypes, ['products', 'categories'])).toBe(true);
        expect(accepts(dataTypes, [])).toBe(false);
    });
});

describe('calls driven through the registrar', () => {
    const handlers = importHandlers as unknown as Record<
        string,
        (c: HandlerContext, p?: unknown) => Promise<HandlerResponse>
    >;

    function registered(tool: string) {
        const server = fakeServer();
        registerDescriptorTools(server, [row(tool)], () => createMockHandlerContext());
        const found = server.tools.get(tool);
        if (!found) throw new Error(`${tool} not registered`);
        return found;
    }

    afterEach(() => jest.restoreAllMocks());

    // D7 (owner, 2026-11-10): agents get no Data Installer destination, so the row forces the library
    // over whatever a session holding the old schema sends.
    it('add_datapack_from_file always loads into the library, whatever target the caller sends', async () => {
        const reached = jest.spyOn(handlers, 'load-datapack-zip').mockResolvedValue({ success: true });

        await registered('add_datapack_from_file').handler({ path: 'p.datapack.zip', confirm: true, target: 'installer' });

        expect(reached).toHaveBeenCalledTimes(1);
        expect(reached.mock.calls[0][1]).toStrictEqual({ path: 'p.datapack.zip', confirm: true, target: 'library' });
    });

    it('clear_commerce_instance reaches clear-commerce-instance with one answer per project', async () => {
        const reached = jest.spyOn(handlers, 'clear-commerce-instance').mockResolvedValue({ success: true });

        await registered('clear_commerce_instance').handler({
            token: 'instance-abc',
            confirm: true,
            understood: true,
            changes: { '/p/a': 'drop' },
        });

        expect(reached).toHaveBeenCalledTimes(1);
        expect(reached.mock.calls[0][1]).toStrictEqual({
            token: 'instance-abc',
            confirm: true,
            understood: true,
            changes: { '/p/a': 'drop' },
        });
    });
});
