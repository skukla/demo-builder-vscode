/**
 * What an uninstall does about the SC's things that keep part of the datapack in the store (DI-40): who is
 * shown what, and that nothing is agreed to without a list. The finding itself is the engine's
 * (`engine-removeEverything.test.ts`); here it is the seam, so these assert what it is handed.
 */

import { createMockHandlerContext } from '../../../helpers/handlerContextTestHelpers';
import { createMockProject } from '../../../helpers/projectFake';
import { runWithCallTag } from '@/core/logging/callTagContext';
import { loadOtherProjects } from '@/core/state/otherProjects';
import { askDuringOperation, questionHasWindow } from '@/core/vscode/operationPrompt';
import {
    askAboutAdded,
    settleAdded,
    showAdded,
} from '@/features/data-installer/handlers/removalAdded';
import { openProjectStore } from '@/features/data-installer/handlers/storeChangesHandlers';
import {
    type InstallRecord,
    readProjectRecords,
} from '@/features/data-installer/services/demoBuilderEngine/installRecord';
import {
    leftoverRecords,
    readRemovalRecord,
} from '@/features/data-installer/services/demoBuilderEngine/installRecordUpdate';
import { findHolders } from '@/features/data-installer/services/demoDataWipe/removalHolders';
import { resolveWipeScope } from '@/features/data-installer/services/demoDataWipe/wipeScope';
import { forgetShownHolders } from '@/features/data-installer/services/shownHolders';
import { ErrorCode } from '@/types/errorCodes';

jest.mock('@/core/state/otherProjects');
jest.mock('@/core/vscode/operationPrompt');
jest.mock('@/features/data-installer/handlers/libraryWriter', () => ({
    heldDisplayName: async () => 'Bodea',
}));
jest.mock('@/features/data-installer/handlers/storeChangesHandlers');
jest.mock('@/features/data-installer/services/demoBuilderEngine/installRecord', () => ({
    ...jest.requireActual('@/features/data-installer/services/demoBuilderEngine/installRecord'),
    readProjectRecords: jest.fn(),
}));
jest.mock('@/features/data-installer/services/demoBuilderEngine/installRecordUpdate', () => ({
    ...jest.requireActual(
        '@/features/data-installer/services/demoBuilderEngine/installRecordUpdate'
    ),
    leftoverRecords: jest.fn(),
    readRemovalRecord: jest.fn(),
}));
jest.mock('@/features/data-installer/services/demoDataWipe/removalHolders', () => ({
    ...jest.requireActual('@/features/data-installer/services/demoDataWipe/removalHolders'),
    findHolders: jest.fn(),
}));

const PACK = { name: 'bodea', version: 'main' };
const TENANT = 'https://na1-sandbox.api.commerce.adobe.com/TenantOne/graphql';
const PROJECT = createMockProject({
    path: '/nonexistent/projects/acme',
    datapack: PACK,
    componentSelections: { backend: 'adobe-commerce-accs' },
    componentConfigs: {
        'adobe-commerce-accs': {
            ACCS_GRAPHQL_ENDPOINT: TENANT,
            ACCS_WEBSITE_CODE: 'acme',
            ACCS_STORE_VIEW_CODE: 'acme_en',
        },
    },
});
const RECORD: InstallRecord = {
    format: 1,
    pack: PACK,
    engine: 'demo-builder',
    startedAt: '2026-12-01T00:00:00.000Z',
    target: { websiteCode: 'acme', storeCode: 'acme_en' },
    created: [],
};
const SCOPE = resolveWipeScope(
    { websites: [{ id: 1, code: 'acme', name: 'Acme' }], storeGroups: [], storeViews: [] },
    ['acme']
);
const get = jest.fn();

const mockedFind = jest.mocked(findHolders);
const mockedAsk = jest.mocked(askDuringOperation);

const company = (id: string, name: string) => ({
    kind: 'b2b_companies',
    id,
    name,
    others: 1,
    members: [
        { kind: 'b2b_companies', id },
        { kind: 'customers', id: `9${id}` },
    ],
});
/** The store holds these companies in the datapack's catalog. */
function holding(...names: string[]): void {
    const families = names.map((name, i) => company(String(i + 1), name));
    mockedFind.mockResolvedValue({
        scope: SCOPE,
        families,
        shown: families.map(({ kind, name, others }) => ({ kind, name, others })),
    });
}
const AGREED = [
    { kind: 'b2b_companies', id: '1' },
    { kind: 'customers', id: '91' },
];

const context = createMockHandlerContext();
const asAgent = <T>(work: () => Promise<T>): Promise<T> => runWithCallTag(7, work);

beforeEach(() => {
    jest.clearAllMocks();
    forgetShownHolders();
    jest.mocked(loadOtherProjects).mockResolvedValue([]);
    jest.mocked(readProjectRecords).mockResolvedValue([]);
    jest.mocked(leftoverRecords).mockResolvedValue([]);
    jest.mocked(readRemovalRecord).mockResolvedValue(RECORD);
    jest.mocked(openProjectStore).mockResolvedValue({
        project: PROJECT,
        deps: { commerce: async () => ({ get, send: jest.fn() }) },
    } as unknown as Awaited<ReturnType<typeof openProjectStore>>);
    jest.mocked(questionHasWindow).mockReturnValue(true);
    holding('Acme Industrial');
});

describe('an agent', () => {
    // Its consent dialog names the list handed out last, so that is the only one an answer can agree to.
    it('handed another project\'s list since is handed this one\'s again', async () => {
        const other = { ...PROJECT, path: '/nonexistent/projects/other' };
        await asAgent(() => settleAdded(context, PROJECT, { pack: PACK }));
        await asAgent(() => settleAdded(context, other, { pack: PACK }));

        const answer = await asAgent(() => settleAdded(context, PROJECT, { pack: PACK, answer: 'remove' }));

        expect(answer).toMatchObject({ response: { code: ErrorCode.ADDED_NEED_ANSWER } });
        // Handed again, so the next answer is about it.
        await expect(asAgent(() => settleAdded(context, PROJECT, { pack: PACK, answer: 'remove' }))).resolves.toEqual({ agreed: AGREED });
    });

    it('is handed the list, by name and whole, and nothing is agreed to', async () => {
        const answer = await asAgent(() => settleAdded(context, PROJECT, { pack: PACK }));

        expect(answer).toMatchObject({
            response: {
                success: false,
                code: ErrorCode.ADDED_NEED_ANSWER,
                data: { added: ['Company: Acme Industrial (1 customer)'] },
            },
        });
        expect((answer as { response: { error: string } }).response.error).toBe(
            'This keeps part of Bodea in Commerce. Remove Everything deletes it too, for good. Company: Acme Industrial (1 customer). Nothing was uninstalled.'
        );
    });

    it('that answers remove with no list handed to it is handed the list, even when a window was shown one', async () => {
        await showAdded(context, PROJECT, PACK);

        const answer = await asAgent(() =>
            settleAdded(context, PROJECT, { pack: PACK, answer: 'remove' })
        );

        expect(answer).toMatchObject({ response: { code: ErrorCode.ADDED_NEED_ANSWER } });
    });

    it('agrees to exactly the list it was handed, reading nothing more here', async () => {
        await asAgent(() => settleAdded(context, PROJECT, { pack: PACK }));
        holding('Acme Industrial', 'Late Ltd');
        mockedFind.mockClear();

        await expect(
            asAgent(() => settleAdded(context, PROJECT, { pack: PACK, answer: 'remove' }))
        ).resolves.toEqual({ agreed: AGREED });
        expect(mockedFind).not.toHaveBeenCalled();
        // Another datapack's list is not this one's.
        await expect(
            asAgent(() =>
                settleAdded(context, PROJECT, {
                    pack: { name: 'other', version: '1' },
                    answer: 'remove',
                })
            )
        ).resolves.toHaveProperty('response');
    });

    it('answers keep: nothing is read, and nothing agreed to', async () => {
        await expect(
            asAgent(() => settleAdded(context, PROJECT, { pack: PACK, answer: 'keep' }))
        ).resolves.toStrictEqual({});
        expect(mockedFind).not.toHaveBeenCalled();
    });

    it('is asked nothing when nothing keeps it', async () => {
        holding();
        await expect(
            asAgent(() => settleAdded(context, PROJECT, { pack: PACK }))
        ).resolves.toStrictEqual({});
    });
});

describe('the Datapacks window', () => {
    it('agrees to the list its check showed, whatever was added since', async () => {
        await showAdded(context, PROJECT, PACK);
        holding('Acme Industrial', 'Late Ltd');
        await expect(
            settleAdded(context, PROJECT, { pack: PACK, answer: 'remove' })
        ).resolves.toEqual({ agreed: AGREED });
    });

    // Its list ran out: the reply is a failure on screen, and Retry sends the same answer again.
    it('never agrees to a list it was only answered with', async () => {
        for (let press = 0; press < 2; press++)
            await expect(
                settleAdded(context, PROJECT, { pack: PACK, answer: 'remove' })
            ).resolves.toMatchObject({ response: { code: ErrorCode.ADDED_NEED_ANSWER } });
    });
});

describe('what the finding is handed', () => {
    it("the record's websites and its leftovers', and other projects' records in this Commerce instance", async () => {
        const elsewhere = { ...RECORD, instance: 'TenantTwo' };
        const theirs = { ...RECORD, pack: { name: 'theirs', version: '1' } };
        jest.mocked(leftoverRecords).mockResolvedValue([
            { ...RECORD, target: { websiteCode: 'older', storeCode: 'x' } },
        ]);
        jest.mocked(loadOtherProjects).mockResolvedValue([
            createMockProject({ path: '/nonexistent/projects/other' }),
        ]);
        jest.mocked(readProjectRecords).mockResolvedValue([theirs, elsewhere]);

        await showAdded(context, PROJECT, PACK, { name: 'next', version: '2' });

        expect(mockedFind).toHaveBeenCalledWith(
            get,
            expect.objectContaining({
                record: RECORD,
                websites: ['acme', 'older'],
                others: [theirs],
            })
        );
        expect(mockedFind.mock.calls[0][1]).not.toHaveProperty('agreed');
        expect(readRemovalRecord).toHaveBeenCalledWith(expect.anything(), PROJECT.path, PACK, {
            instance: 'TenantOne',
            current: PACK,
            next: { name: 'next', version: '2' },
        });
        // From the changes check's reads, keeping none of its own: the uninstall after it reads those again.
        expect(openProjectStore).toHaveBeenCalledWith(context, 'reuse');
    });

    it("offers nothing when another project's record cannot be read, or Commerce does not answer: the uninstall keeps what it must", async () => {
        jest.mocked(loadOtherProjects).mockResolvedValue([
            createMockProject({ path: '/nonexistent/projects/other' }),
        ]);
        jest.mocked(readProjectRecords).mockRejectedValueOnce(new Error('unreadable'));
        await expect(showAdded(context, PROJECT, PACK)).resolves.toStrictEqual([]);

        mockedFind.mockRejectedValueOnce(new Error('Commerce answered 500'));
        await expect(
            asAgent(() => settleAdded(context, PROJECT, { pack: PACK }))
        ).resolves.toStrictEqual({});
        expect(context.logger.warn).toHaveBeenCalledTimes(2);
    });
});

describe('a person, asked where the work is', () => {
    it.each<[string | undefined, object]>([
        ['Remove Everything', { agreed: AGREED }],
        ['Keep These', {}],
        ['Cancel', { canceled: 'You canceled the uninstall.' }],
        [undefined, { canceled: 'You canceled the uninstall.' }],
    ])('answers %s', async (chosen, outcome) => {
        mockedAsk.mockResolvedValue(chosen);

        await expect(askAboutAdded(context, PROJECT, { pack: PACK })).resolves.toStrictEqual(
            outcome
        );

        expect(mockedAsk).toHaveBeenCalledWith(
            {
                title: 'Remove Everything?',
                message:
                    'This keeps part of Bodea in Commerce. Remove Everything deletes it too, for good.',
                items: ['Company: Acme Industrial (1 customer)'],
                destructive: true,
            },
            'Remove Everything',
            'Keep These',
            'Cancel'
        );
    });

    it('is not asked when nothing keeps it', async () => {
        holding();
        await expect(askAboutAdded(context, PROJECT, { pack: PACK })).resolves.toStrictEqual({});
        expect(mockedAsk).not.toHaveBeenCalled();
    });

    // VS Code's dialog cannot scroll, and nothing is deleted that was not named.
    it('cannot delete from a dialog what is too long to list there; a window lists it all', async () => {
        const names = Array.from({ length: 16 }, (_, i) => `Company ${i}`);
        holding(...names);
        jest.mocked(questionHasWindow).mockReturnValue(false);
        mockedAsk.mockResolvedValue('Keep These');

        await expect(askAboutAdded(context, PROJECT, { pack: PACK })).resolves.toStrictEqual({});
        expect(mockedAsk).toHaveBeenCalledWith(
            expect.objectContaining({ title: 'Part of Bodea Will Stay', items: [] }),
            'Keep These',
            'Cancel'
        );

        jest.mocked(questionHasWindow).mockReturnValue(true);
        await askAboutAdded(context, PROJECT, { pack: PACK });
        expect(mockedAsk.mock.calls[1][0].items).toHaveLength(16);
    });
});
