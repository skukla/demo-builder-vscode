/**
 * What of the SC's keeps part of the datapack in the store (DI-40), at the doors that remove a project's
 * datapack through `removeProjectSampleDataOutcome`: Reset, Delete, the wizard's Edit, Configure and the
 * agent's two tools. It is settled before their changes are saved; a person is asked, an agent answers or is
 * handed the list, and nobody to ask keeps them.
 */

jest.mock('@/features/data-installer/handlers/removalChanges', () => ({
    contextForProject: jest.fn((context: unknown) => context),
    settleChangesBeforeRemoval: jest.fn(),
}));
jest.mock('@/features/data-installer/handlers/removalAdded');
jest.mock('@/features/data-installer/services/projectDatapackInstall', () => ({
    removeSampleData: jest.fn(),
}));
jest.mock('@/features/data-installer/services/projectDatapackInstallDeps', () => ({
    buildSampleDataDeps: jest.fn(() => ({})),
}));

import { createMockHandlerContext } from '../../../../helpers/handlerContextTestHelpers';
import { createMockProject } from '../../../../helpers/projectFake';
import { plain } from '@/core/utils/plainText';
import { askAboutAdded, settleAdded } from '@/features/data-installer/handlers/removalAdded';
import { settleChangesBeforeRemoval } from '@/features/data-installer/handlers/removalChanges';
import { removeSampleData } from '@/features/data-installer/services/projectDatapackInstall';
import { removeProjectSampleDataOutcome } from '@/features/eds/services/reset/edsResetDatapack';
import type { RemovalOptions } from '@/features/eds/services/reset/resetDatapackAdded';
import { ErrorCode } from '@/types/errorCodes';

const ask = jest.mocked(askAboutAdded);
const settle = jest.mocked(settleAdded);
const changes = jest.mocked(settleChangesBeforeRemoval);
const remove = jest.mocked(removeSampleData);

const PACK = { name: 'bodea', version: 'main' };
const AGREED = [{ kind: 'b2b_companies', id: '9' }];
const context = createMockHandlerContext();
const project = () =>
    createMockProject({
        name: 'acme',
        path: '/nonexistent/acme',
        datapack: { ...PACK, store: 'library' },
    });
const removing = (options?: RemovalOptions) =>
    removeProjectSampleDataOutcome(project(), context, jest.fn(), { given: undefined }, options);

beforeEach(() => {
    jest.clearAllMocks();
    changes.mockResolvedValue({});
    remove.mockResolvedValue({ ran: true, outcome: 'success' });
    ask.mockResolvedValue({ agreed: AGREED });
    settle.mockResolvedValue({ agreed: AGREED });
});

describe('a person is there', () => {
    it('is asked before their changes are saved, and the removal is handed what they agreed to', async () => {
        await expect(removing({ added: 'ask' })).resolves.toStrictEqual({});

        expect(ask).toHaveBeenCalledWith(
            context,
            expect.objectContaining({ path: '/nonexistent/acme' }),
            { pack: PACK }
        );
        expect(ask.mock.invocationCallOrder[0]).toBeLessThan(changes.mock.invocationCallOrder[0]);
        expect(remove.mock.calls[0][2]).toStrictEqual({ agreed: AGREED });
    });

    it('cancels: nothing is saved or removed, and the door says why', async () => {
        ask.mockResolvedValue({ canceled: plain('You canceled the uninstall.') });

        await expect(removing({ added: 'ask' })).resolves.toStrictEqual({
            kept: 'You canceled the uninstall.',
            canceled: true,
        });
        expect(changes).not.toHaveBeenCalled();
        expect(remove).not.toHaveBeenCalled();
    });

    it('is asked with the different datapack an Edit installs next, and not before another version of this one', async () => {
        const next = { pack: { name: 'luma', version: 'v1' } };
        await removing({ added: 'ask', next });
        expect(ask).toHaveBeenCalledWith(context, expect.anything(), {
            pack: PACK,
            next: next.pack,
        });
        expect(remove.mock.calls[0][2]).toStrictEqual({ next, agreed: AGREED });

        ask.mockClear();
        await removing({ added: 'ask', next: { pack: { name: 'bodea', version: 'newer' } } });
        expect(ask).not.toHaveBeenCalled();
    });
});

describe('an agent', () => {
    it('with no answer is handed the list, and nothing is saved or removed', async () => {
        const added = [plain('Company: Acme Industrial (3 customers)')];
        settle.mockResolvedValue({
            response: {
                success: false,
                error: plain('This keeps part of Bodea.'),
                code: ErrorCode.ADDED_NEED_ANSWER,
                data: { added },
            },
        });

        await expect(removing({ added: 'refuse' })).resolves.toStrictEqual({
            kept: 'This keeps part of Bodea.',
            unanswered: true,
            added,
        });
        expect(settle).toHaveBeenCalledWith(context, expect.anything(), {
            pack: PACK,
            answer: 'refuse',
        });
        expect(changes).not.toHaveBeenCalled();
        expect(remove).not.toHaveBeenCalled();
    });

    it('that answers remove agrees to the list it was handed', async () => {
        await removing({ added: 'remove' });
        expect(settle).toHaveBeenCalledWith(context, expect.anything(), {
            pack: PACK,
            answer: 'remove',
        });
        expect(remove.mock.calls[0][2]).toStrictEqual({ agreed: AGREED });
    });
});

it.each<[string, RemovalOptions | undefined]>([
    ['nobody can be asked', undefined],
    ['they are kept', { added: 'keep' }],
    ["a clearing's own window listed them", { alsoLeaving: {} }],
])('agrees to nothing and reads nothing more when %s', async (_why, options) => {
    await removing(options);
    expect(ask).not.toHaveBeenCalled();
    expect(settle).not.toHaveBeenCalled();
    expect(remove.mock.calls[0][2]).not.toHaveProperty('agreed');
});
