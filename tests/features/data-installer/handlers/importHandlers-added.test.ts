/**
 * The two starts that uninstall a datapack, and what of the SC's keeps part of it in the store (DI-40): it is
 * settled before anything is saved, its answer reaches the engine's request, and a refusal starts nothing.
 * `settleAdded` is tested in `removalAdded.test.ts`; here it is the seam.
 */

import {
    PAAS_PROJECT,
    PAYLOAD,
    happyEngine,
    importHandlers,
    makeImportHarness,
    mockedWatch,
    resetImportHandlerMocks,
} from './importHandlers.testUtils';
import { plain } from '@/core/utils/plainText';
import { settleAdded } from '@/features/data-installer/handlers/removalAdded';
import { settleChangesBeforeRemoval } from '@/features/data-installer/handlers/removalChanges';
import {
    type InstallRecord,
    readInstallRecord,
} from '@/features/data-installer/services/demoBuilderEngine/installRecord';
import { ErrorCode } from '@/types/errorCodes';

jest.mock('@/features/data-installer/services/demoBuilderEngine/installRecord', () => ({
    ...jest.requireActual('@/features/data-installer/services/demoBuilderEngine/installRecord'),
    readInstallRecord: jest.fn(),
}));
jest.mock('@/features/data-installer/handlers/removalChanges', () => ({
    ...jest.requireActual('@/features/data-installer/handlers/removalChanges'),
    settleChangesBeforeRemoval: jest.fn(),
}));
jest.mock('@/features/data-installer/handlers/removalAdded');

const HELD = { name: 'luma', version: 'v1' };
const RECORD: InstallRecord = {
    format: 1,
    pack: HELD,
    engine: 'demo-builder',
    startedAt: '2026-12-01T00:00:00.000Z',
    created: [],
};
const AGREED = [{ kind: 'b2b_companies', id: '9' }];
const REFUSED = {
    response: {
        success: false,
        error: plain('This keeps part of Luma in Commerce.'),
        code: ErrorCode.ADDED_NEED_ANSWER,
    },
};
const changes = jest.mocked(settleChangesBeforeRemoval);
const added = jest.mocked(settleAdded);
/** Fresh each time: an uninstall that took everything clears the project's datapack. */
const project = () => ({ ...PAAS_PROJECT, datapack: { ...HELD, store: 'library' as const } });

beforeEach(() => {
    resetImportHandlerMocks();
    jest.mocked(readInstallRecord).mockResolvedValue(RECORD);
    changes.mockReset().mockResolvedValue({});
    added.mockReset().mockResolvedValue({ agreed: AGREED });
});

describe('an uninstall', () => {
    const REQUEST = {
        datapackName: 'luma',
        version: 'v1',
        commerceInstance: 'inst',
        confirm: true,
    };

    it('hands the engine what was agreed to', async () => {
        const { startDelete } = happyEngine();
        const { context } = makeImportHarness(project());

        await importHandlers['reset-datapack'](context, { ...REQUEST, added: 'remove' });
        await mockedWatch.mock.results[0]?.value;

        expect(added).toHaveBeenCalledWith(
            context,
            expect.objectContaining({ datapack: project().datapack }),
            { pack: HELD, answer: 'remove' }
        );
        expect(startDelete.mock.calls[0][0]).toMatchObject({ id: HELD, agreed: AGREED });
    });

    it('saves and starts nothing while it waits on an answer', async () => {
        const { startDelete } = happyEngine();
        const { context } = makeImportHarness(project());
        added.mockResolvedValue(REFUSED);

        await expect(importHandlers['reset-datapack'](context, REQUEST)).resolves.toBe(
            REFUSED.response
        );

        expect(changes).not.toHaveBeenCalled();
        expect(startDelete).not.toHaveBeenCalled();
    });
});

describe('a switch', () => {
    it('hands the install what was agreed to, for the uninstall it does first', async () => {
        const { startImport } = happyEngine();
        const { context } = makeImportHarness(project());

        await importHandlers['start-datapack-import'](context, { ...PAYLOAD, added: 'remove' });

        const next = { name: PAYLOAD.datapackName, version: PAYLOAD.version };
        expect(added).toHaveBeenCalledWith(context, expect.anything(), {
            pack: HELD,
            answer: 'remove',
            next,
        });
        expect(startImport.mock.calls[0][0]).toMatchObject({
            id: next,
            replaces: HELD,
            agreed: AGREED,
        });
    });

    it('installs nothing while it waits on an answer, and says so', async () => {
        const { startImport } = happyEngine();
        const { context } = makeImportHarness(project());
        added.mockResolvedValue(REFUSED);

        const answer = await importHandlers['start-datapack-import'](context, PAYLOAD);

        expect(answer).toMatchObject({
            code: ErrorCode.ADDED_NEED_ANSWER,
            error: 'This keeps part of Luma in Commerce. Nothing was installed either.',
        });
        expect(changes).not.toHaveBeenCalled();
        expect(startImport).not.toHaveBeenCalled();
    });

    // Owner, 2026-12-04: a newer version of the same datapack leaves the catalog and their things in it alone.
    it('asks nothing before another version of the same datapack', async () => {
        happyEngine();
        const { context } = makeImportHarness({
            ...project(),
            datapack: { name: PAYLOAD.datapackName, version: 'older' },
        });

        await importHandlers['start-datapack-import'](context, PAYLOAD);

        expect(changes).toHaveBeenCalled();
        expect(added).not.toHaveBeenCalled();
    });
});
