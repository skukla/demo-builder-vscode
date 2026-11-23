/**
 * Datapack files through the handlers: save from a store, open, load into a store.
 *
 * The access guard and the store are the boundaries. The access guard is mocked to
 * hand back a fake catalog client, and the store's HTTP is a fetch fake that
 * records what was sent. Files are real, written into a temp project.
 */

import { toText } from '../../../helpers/toText';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import * as vscode from 'vscode';
import {
    contextFor,
    datapackZipHandlers,
    INSTALLER_UPDATE_REFUSED,
    installerEchoRefusal,
    mockAccess,
    storeFetch,
    tempProject,
    zipFile,
} from './datapackZipHandlers.testUtils';
import { importHandlers } from '@/features/data-installer/handlers/importHandlers';
import { buildDatapackZip, readDatapackZip } from '@/features/data-installer/services/datapackZip';
import type { DatapackDetail } from '@/features/data-installer/types';
import { createMockProject } from '../../../helpers/projectFake';

const mockSave = vscode.window.showSaveDialog as jest.Mock;
const mockOpen = vscode.window.showOpenDialog as jest.Mock;

const ID = { name: 'tailspin', version: 'v1' };
const DETAIL: DatapackDetail = {
    id: ID,
    displayName: 'Tailspin B2B',
    shared: true,
    dataTypes: ['categories'],
    art: {},
};
const ROWS = [{ category: { name: 'Signs' } }];
const STORE = 'https://store.example.test/api/v1/web/datapack-store';

const catalog = {
    getDatapackDetail: jest.fn(),
    getDataItem: jest.fn(),
    batchGetDataItems: jest.fn(),
};

let dir: string;
let fetchMock: jest.Mock;

function packFile(name = 'pack.datapack.zip'): string {
    return zipFile(dir, { id: ID, displayName: 'Tailspin B2B', items: [{ dataType: 'categories', records: ROWS }] }, name);
}

beforeEach(() => {
    jest.clearAllMocks();
    dir = tempProject('datapack-zip-');
    catalog.getDatapackDetail.mockResolvedValue(DETAIL);
    catalog.getDataItem.mockResolvedValue({ dataType: 'categories', records: ROWS });
    mockAccess.mockResolvedValue({
        ok: true,
        client: catalog,
        baseUrl: STORE,
        getToken: async () => 'tok',
    });
    fetchMock = storeFetch();
});

it("is reachable through the panel's one handler map", () => {
    for (const type of ['save-datapack-zip', 'open-datapack-zip', 'load-datapack-zip']) {
        expect(importHandlers).toHaveProperty([type]);
    }
});

describe('save-datapack-zip', () => {
    const save = datapackZipHandlers['save-datapack-zip'];

    it('reads the pack from the named store and writes the file an agent named, inside the project', async () => {
        const result = await save(contextFor(createMockProject({ path: dir }), false), {
            source: 'library',
            datapackName: 'tailspin',
            version: 'v1',
            path: 'out.zip',
        });

        expect(mockAccess).toHaveBeenCalledWith(expect.anything(), 'library');
        const written = path.join(dir, 'out.zip');
        expect(result).toMatchObject({
            success: true,
            data: { path: written, dataTypes: ['categories'] },
        });
        const pack = readDatapackZip(fs.readFileSync(written));
        expect(pack).toMatchObject({
            id: ID,
            source: 'library',
            items: [{ dataType: 'categories', records: ROWS }],
        });
    });

    // DI-8, 2026-11-05: the Data Installer answers 400 for Luma's product_export, too large to send,
    // so the rest of that pack could only be saved by leaving it out.
    it('saves only the data types named, and refuses one the pack does not hold', async () => {
        catalog.getDatapackDetail.mockResolvedValue({ ...DETAIL, dataTypes: ['categories', 'product_export'] });
        const context = contextFor(createMockProject({ path: dir }), false);

        const saved = await save(context, {
            datapackName: 'tailspin',
            version: 'v1',
            path: 'out.zip',
            dataTypes: ['categories'],
        });
        const refused = await save(context, {
            datapackName: 'tailspin',
            version: 'v1',
            path: 'other.zip',
            dataTypes: ['customers'],
        });

        expect(saved).toMatchObject({ success: true, data: { dataTypes: ['categories'] } });
        expect(catalog.getDataItem.mock.calls).toEqual([[ID, 'categories']]);
        expect(refused).toMatchObject({ success: false, error: expect.stringContaining('holds no customers') });
        expect(fs.existsSync(path.join(dir, 'other.zip'))).toBe(false);
    });

    it('names the file after the pack when an agent gives a folder', async () => {
        await save(contextFor(createMockProject({ path: dir }), false), {
            datapackName: 'tailspin',
            version: 'v1',
            path: '.',
        });

        expect(fs.existsSync(path.join(dir, 'tailspin-v1.datapack.zip'))).toBe(true);
    });

    // Found on the first live run, 2026-10-29: `datapacks`, meant as a folder, became a file
    // named `datapacks`, which the screen's Open dialog (zip files only) cannot show.
    it('makes a folder that does not exist yet when the path does not end in .zip', async () => {
        const result = await save(contextFor(createMockProject({ path: dir }), false), {
            datapackName: 'tailspin',
            version: 'v1',
            path: 'datapacks',
        });

        const written = path.join(dir, 'datapacks', 'tailspin-v1.datapack.zip');
        expect(result).toMatchObject({ success: true, data: { path: written } });
        expect(fs.existsSync(written)).toBe(true);
    });

    it('refuses an agent path outside the project, and writes nothing', async () => {
        const result = await save(contextFor(createMockProject({ path: dir }), false), {
            datapackName: 'tailspin',
            version: 'v1',
            path: path.join(os.tmpdir(), 'elsewhere.zip'),
        });

        expect(result.success).toBe(false);
        expect(result.error).toMatch(/must be inside the project/);
        expect(fs.existsSync(path.join(os.tmpdir(), 'elsewhere.zip'))).toBe(false);
    });

    // Found on the live step 05 test, 2026-10-29: `exports/new.zip` failed with "[UNKNOWN]"
    // because its folder did not exist; a folder path was already made when missing.
    it('makes the folders a .zip path names when they do not exist yet', async () => {
        const result = await save(contextFor(createMockProject({ path: dir }), false), {
            datapackName: 'tailspin',
            version: 'v1',
            path: 'exports/2026/out.zip',
        });

        const written = path.join(dir, 'exports', '2026', 'out.zip');
        expect(result).toMatchObject({ success: true, data: { path: written } });
        expect(readDatapackZip(fs.readFileSync(written)).id).toEqual(ID);
    });

    it('refuses a .zip path whose missing folders lead out of the project, making none of them', async () => {
        const outside = path.join(path.dirname(dir), `${path.basename(dir)}-outside`);

        const result = await save(contextFor(createMockProject({ path: dir }), false), {
            datapackName: 'tailspin',
            version: 'v1',
            path: path.join('..', path.basename(outside), 'new', 'out.zip'),
        });

        expect(result).toMatchObject({ success: false, error: expect.stringMatching(/must be inside the project/) });
        expect(fs.existsSync(outside)).toBe(false);
    });

    it('refuses a .zip path through a link inside the project that points out of it', async () => {
        const outside = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'datapack-linked-')));
        fs.symlinkSync(outside, path.join(dir, 'link'));

        const result = await save(contextFor(createMockProject({ path: dir }), false), {
            datapackName: 'tailspin',
            version: 'v1',
            path: 'link/new/out.zip',
        });

        expect(result).toMatchObject({ success: false, error: expect.stringMatching(/must be inside the project/) });
        expect(fs.existsSync(path.join(outside, 'new'))).toBe(false);
    });

    it('says why a save failed when the disk refused it, not the generic line', async () => {
        fs.writeFileSync(path.join(dir, 'blocker'), 'a file, not a folder');

        const result = await save(contextFor(createMockProject({ path: dir }), false), {
            datapackName: 'tailspin',
            version: 'v1',
            path: 'blocker/out.zip',
        });

        expect(result).toMatchObject({
            success: false,
            error: expect.stringMatching(/blocker is a file, not a folder/),
        });
    });

    it('asks with the save dialog from the panel, offering the pack name; cancelled when dismissed', async () => {
        mockSave.mockResolvedValue(undefined);

        const result = await save(contextFor(null, true), {
            datapackName: 'tailspin',
            version: 'v1',
        });

        expect(mockSave).toHaveBeenCalledWith(
            expect.objectContaining({ filters: { 'Datapack file': ['zip'] } })
        );
        expect(
            (mockSave.mock.calls[0][0] as { defaultUri: { fsPath: string } }).defaultUri.fsPath
        ).toContain('tailspin-v1.datapack.zip');
        expect(result).toEqual({ success: true, data: { cancelled: true } });
    });

    it('defaults the source to the Data Installer, and passes the guard refusal through untouched', async () => {
        const refusal = { success: false, error: 'Adobe sign-in is required.' };
        mockAccess.mockResolvedValue({ ok: false, response: refusal });

        const result = await save(contextFor(null, true), {
            datapackName: 'tailspin',
            version: 'v1',
        });

        expect(mockAccess).toHaveBeenCalledWith(expect.anything(), 'installer');
        expect(result).toBe(refusal);
    });

    it('refuses without a name and version, before asking anything', async () => {
        expect(await save(contextFor(null, true), { datapackName: 'tailspin' })).toMatchObject({
            success: false,
        });
        expect(mockAccess).not.toHaveBeenCalled();
    });
});

describe('open-datapack-zip', () => {
    const open = datapackZipHandlers['open-datapack-zip'];

    it('says what is in the file the panel picked, writing nothing', async () => {
        const file = packFile();
        mockOpen.mockResolvedValue([{ fsPath: file }]);

        const result = await open(contextFor(null, true), {});

        expect(result).toEqual({
            success: true,
            data: {
                path: file,
                datapackName: 'tailspin',
                version: 'v1',
                displayName: 'Tailspin B2B',
                dataTypes: ['categories'],
            },
        });
        expect(fetchMock).not.toHaveBeenCalled();
    });

    it('explains a file that is not a datapack file', async () => {
        const file = path.join(dir, 'notes.zip');
        fs.writeFileSync(file, 'not a zip');

        const result = await open(contextFor(createMockProject({ path: dir }), false), {
            path: file,
        });

        expect(result).toMatchObject({ success: false, error: 'This file is not a zip archive.' });
    });

    // Live, 2026-10-30: an agent's relative path was looked for in another project's folder, and
    // the answer did not say which project, so it read like a missing file rather than a wrong project.
    it('names the project it looked in when a relative path leads nowhere', async () => {
        const result = await open(contextFor(createMockProject({ name: 'tailspin', path: dir }), false), {
            path: 'live-test/zz-pack.datapack.zip',
        });

        expect(result).toMatchObject({ success: false, error: 'The project tailspin has no datapack file at live-test/zz-pack.datapack.zip.' });
    });

    it('names the project too when the folder is there and the file is not', async () => {
        fs.mkdirSync(path.join(dir, 'live-test'));

        const result = await open(contextFor(createMockProject({ name: 'tailspin', path: dir }), false), {
            path: 'live-test/zz-pack.datapack.zip',
        });

        expect(result).toMatchObject({ success: false, error: `The project tailspin has no datapack file at ${path.join(dir, 'live-test', 'zz-pack.datapack.zip')}.` });
    });

    it('needs a path from an agent', async () => {
        expect(await open(contextFor(createMockProject({ path: dir }), false), {})).toMatchObject({
            success: false,
        });
        expect(mockOpen).not.toHaveBeenCalled();
    });
});

describe('load-datapack-zip', () => {
    const load = datapackZipHandlers['load-datapack-zip'];

    function sentRoutes(): string[] {
        return fetchMock.mock.calls.map(([url]) => String(url).replace(`${STORE}/`, ''));
    }

    it("writes the file's pack into the library by default: create, then each type", async () => {
        const result = await load(contextFor(createMockProject({ path: dir }), false), {
            path: packFile(),
        });

        expect(mockAccess).toHaveBeenCalledWith(expect.anything(), 'library');
        expect(sentRoutes()).toEqual(['create-datapack', 'add-data-item']);
        const body = JSON.parse(toText((fetchMock.mock.calls[1] as [string, RequestInit])[1].body));
        expect(body).toEqual({
            datapack_name: 'tailspin',
            version: 'v1',
            data_type: 'categories',
            data: JSON.stringify(ROWS),
        });
        expect(result).toEqual({
            success: true,
            data: {
                datapackName: 'tailspin',
                version: 'v1',
                target: 'library',
                pack: 'created',
                stored: ['categories'],
                failed: [],
            },
        });
    });

    it('loads a file the panel opened through its dialog, wherever it lives', async () => {
        const outside = fs.mkdtempSync(path.join(os.tmpdir(), 'datapack-outside-'));
        const file = path.join(outside, 'pack.zip');
        fs.copyFileSync(packFile(), file);
        mockOpen.mockResolvedValue([{ fsPath: file }]);
        const context = contextFor(null, true);
        await datapackZipHandlers['open-datapack-zip'](context, {});

        expect(await load(context, { path: file })).toMatchObject({ success: true });
    });

    it('refuses a path the panel did not open and that is outside the project', async () => {
        const result = await load(contextFor(createMockProject({ path: dir }), true), {
            path: '/etc/hosts',
        });

        expect(result.success).toBe(false);
        expect(fetchMock).not.toHaveBeenCalled();
    });

    it('refuses an update into the Data Installer, before reading the file or calling anything', async () => {
        const result = await load(contextFor(createMockProject({ path: dir }), false), {
            path: packFile(),
            target: 'installer',
            update: true,
        });

        expect(result).toMatchObject({ success: false, error: INSTALLER_UPDATE_REFUSED });
        expect(mockAccess).not.toHaveBeenCalled();
        expect(fetchMock).not.toHaveBeenCalled();
    });

    it('refuses an existing pack without update, in words that say what to do', async () => {
        fetchMock.mockResolvedValueOnce({
            ok: false,
            status: 409,
            text: async () => '{"success":false}',
        });

        const result = await load(contextFor(createMockProject({ path: dir }), false), {
            path: packFile(),
        });

        expect(result).toMatchObject({
            success: false,
            error: expect.stringContaining('already in My Datapacks'),
        });
        expect(sentRoutes()).toEqual(['create-datapack']);
    });

    it('is a failure when no type could be stored, carrying which and why', async () => {
        fetchMock
            .mockResolvedValueOnce({ ok: true, status: 201, text: async () => '{}' })
            .mockResolvedValueOnce({ ok: false, status: 413, text: async () => '' });

        const result = await load(contextFor(createMockProject({ path: dir }), false), {
            path: packFile(),
        });

        expect(result).toMatchObject({
            success: false,
            error: 'No data type could be stored.',
            data: {
                failed: [
                    {
                        dataType: 'categories',
                        reason: 'categories: too large to send in one request',
                    },
                ],
            },
        });
    });

    // Review of F1/F2: a load that stored nothing left an empty datapack behind with no Delete
    // offered, and kept the name Keep Both had taken. What it created goes before it answers.
    it('deletes the datapack it created when no type could be stored, and says so', async () => {
        fetchMock
            .mockResolvedValueOnce({ ok: true, status: 201, text: async () => '{}' })
            .mockResolvedValueOnce({ ok: false, status: 413, text: async () => '' });

        const result = await load(contextFor(createMockProject({ path: dir }), false), { path: packFile() });

        expect(sentRoutes()).toEqual(['create-datapack', 'add-data-item', 'delete-datapack?datapack_name=tailspin&version=v1']);
        expect(result).toMatchObject({ success: false, error: 'No data type could be stored.', data: { pack: 'created', removed: true } });
    });

    it('CONTROL: leaves a datapack it only updated, when no type could be stored', async () => {
        fetchMock
            .mockResolvedValueOnce({ ok: false, status: 409, text: async () => '{}' })
            .mockResolvedValueOnce({ ok: false, status: 413, text: async () => '' });

        await load(contextFor(createMockProject({ path: dir }), false), { path: packFile(), update: true });

        expect(sentRoutes()).toEqual(['create-datapack', 'add-data-item']);
    });

    it('into the Data Installer, refuses until the pack name is sent back, then writes it', async () => {
        const context = contextFor(createMockProject({ path: dir }), false);
        const file = packFile();

        const refused = await load(context, {
            path: file,
            target: 'installer',
            confirmName: 'wrong',
        });
        expect(refused).toMatchObject({
            success: false,
            ...installerEchoRefusal('tailspin'),
            data: { sharedCatalog: true },
        });
        expect(fetchMock).not.toHaveBeenCalled();

        const loaded = await load(context, {
            path: file,
            target: 'installer',
            confirmName: 'tailspin',
        });
        expect(mockAccess).toHaveBeenCalledWith(expect.anything(), 'installer');
        expect(loaded).toMatchObject({
            success: true,
            data: { target: 'installer', pack: 'created' },
        });
    });

    describe('into the Data Installer, when nothing landed (DI-31; owner, 2026-12-03: yes, the rules of the copy)', () => {
        const LEFT =
            'No data type could be stored. The datapack may still be in the Data Installer, and then loading the file again is refused.';
        const loadIt = () =>
            load(contextFor(createMockProject({ path: dir }), false), { path: packFile(), target: 'installer', confirmName: 'tailspin' });
        const answersTypeWith = (status: number) =>
            fetchMock
                .mockResolvedValueOnce({ ok: true, status: 201, text: async () => '{}' })
                .mockResolvedValueOnce({ ok: false, status, text: async () => '{"error":"refused"}' });

        beforeEach(() => {
            catalog.getDatapackDetail.mockResolvedValue({ ...DETAIL, dataTypes: [] });
            catalog.batchGetDataItems.mockResolvedValue({
                present: [], missing: ['categories'], presentCount: 0, missingCount: 1, requestedCount: 1,
            });
        });

        it('deletes the empty datapack this load created, so the file can be loaded again', async () => {
            answersTypeWith(400);

            const result = await loadIt();

            expect(catalog.batchGetDataItems).toHaveBeenCalledWith(ID, ['categories']);
            expect(sentRoutes()).toEqual(['create-datapack', 'add-data-item', 'delete-datapack?datapack_name=tailspin&version=v1']);
            expect(result).toMatchObject({ success: false, error: 'No data type could be stored.', data: { removed: true } });
        });

        it.each<[string, number, () => void]>([
            ['a gateway gave up waiting', 504, () => {}],
            ['the Data Installer says it holds data', 400, () => catalog.getDatapackDetail.mockResolvedValue(DETAIL)],
            ['the Data Installer cannot be asked', 400, () => catalog.getDatapackDetail.mockRejectedValue(new Error('down'))],
        ])('deletes nothing when %s, and says the datapack may be left', async (_why, status, arrange) => {
            answersTypeWith(status);
            arrange();

            const result = await loadIt();

            expect(sentRoutes()).toEqual(['create-datapack', 'add-data-item']);
            expect(result).toMatchObject({ success: false, error: LEFT });
            expect(result.data).not.toHaveProperty('removed');
        });

        it('never deletes, or asks about, a datapack that was there before', async () => {
            fetchMock.mockResolvedValueOnce({ ok: false, status: 409, text: async () => '{}' });

            await loadIt();

            expect(sentRoutes()).toEqual(['create-datapack']);
            expect(catalog.getDatapackDetail).not.toHaveBeenCalled();
        });

        const CUT_OFF = {
            success: false,
            error: 'The file did not finish loading. The datapack may be in the Data Installer, and then loading the file again is refused.',
        };

        it('a load cut off by a dropped connection deletes nothing, and says the datapack may be left', async () => {
            fetchMock
                .mockResolvedValueOnce({ ok: true, status: 201, text: async () => '{}' })
                .mockRejectedValueOnce(new TypeError('network down'));

            expect(await loadIt()).toMatchObject(CUT_OFF);
            expect(sentRoutes()).toEqual(['create-datapack', 'add-data-item']);
        });

        it('says the same when a gateway gave up waiting for the create', async () => {
            fetchMock.mockResolvedValueOnce({ ok: false, status: 504, text: async () => '' });

            expect(await loadIt()).toMatchObject(CUT_OFF);
        });

        const NOT_LOADED = { success: false, error: 'The datapack file could not be loaded.' };

        it('says only that it failed when the Data Installer refuses to create it', async () => {
            fetchMock.mockResolvedValueOnce({ ok: false, status: 400, text: async () => '{"error":"bad name"}' });

            expect(await loadIt()).toMatchObject(NOT_LOADED);
        });

        it('says only that it failed when it failed before anything was sent', async () => {
            mockAccess.mockRejectedValueOnce(new TypeError('network down'));

            expect(await loadIt()).toMatchObject(NOT_LOADED);
            expect(fetchMock).not.toHaveBeenCalled();
        });

        it('CONTROL: a load into My Datapacks that was cut off says nothing of the Data Installer', async () => {
            fetchMock.mockRejectedValueOnce(new TypeError('network down'));

            expect(await load(contextFor(createMockProject({ path: dir }), false), { path: packFile() })).toMatchObject(NOT_LOADED);
        });
    });

    // Into the Data Installer a file goes in its form, or not at all (`installerForm.ts`, 2026-11-06).
    it('into the Data Installer, refuses a data type it cannot take before anything is written', async () => {
        const context = contextFor(createMockProject({ path: dir }), false);
        const file = path.join(dir, 'settings.datapack.zip');
        fs.writeFileSync(file, buildDatapackZip({ id: ID, displayName: 'Tailspin B2B', items: [{ dataType: 'categories', records: ROWS }, { dataType: 'store_config', records: [] }] }));

        const result = await load(context, { path: file, target: 'installer', confirmName: 'tailspin' });

        expect(result).toMatchObject({ success: false, error: expect.stringContaining('takes no settings data, so nothing was sent') });
        expect(fetchMock).not.toHaveBeenCalled();
    });
});
