/**
 * The other doors to a pack's removal: a project reset and an Edit that drops the pack, which both
 * come through `removeProjectSampleDataOutcome` with their own question already asked (datapack-engine
 * step 05). They go through the one path, and a save that fails removes nothing and fails nothing.
 */

jest.mock('@/features/data-installer/handlers/removalChanges', () => ({
    contextForProject: jest.fn((context: unknown) => context),
    settleChangesBeforeRemoval: jest.fn(),
}));
jest.mock('@/features/data-installer/services/projectDatapackInstall', () => ({
    removeSampleData: jest.fn(),
}));
jest.mock('@/features/data-installer/services/projectDatapackInstallDeps', () => ({
    buildSampleDataDeps: jest.fn(() => ({})),
}));

import { plain, plainLine, plainName } from '@/core/utils/plainText';
import { REMOVAL_LEFT_IN_STORE, REMOVAL_NO_TARGET, RESULT_LEFT_IN_STORE, RESULT_NO_TARGET } from '../../../../helpers/datapackRemovalFixtures';
import { createMockHandlerContext } from '../../../../helpers/handlerContextTestHelpers';
import { createMockLogger } from '../../../../helpers/loggerFake';
import { createMockProject } from '../../../../helpers/projectFake';
import { createMockStateManager } from '../../../../helpers/stateManagerFake';
import { contextForProject, settleChangesBeforeRemoval } from '@/features/data-installer/handlers/removalChanges';
import type { AlsoLeaving } from '@/features/data-installer/services/importRequest';
import { removeSampleData } from '@/features/data-installer/services/projectDatapackInstall';
import { removeProjectSampleDataOutcome } from '@/features/eds/services/reset/edsResetDatapack';
import { datapackLeftSomething, datapackNote, datapackStepLine } from '@/features/eds/services/reset/resetDatapackStep';
import { removalSaid } from '@/features/data-installer/handlers/demoDataClear';
import { uninstalledFirst } from '@/features/data-installer/ui/clearDemoDataWords';
import { removeDataBeforeDelete } from '@/features/projects-dashboard/services/datapackDataRemoval';
import type { Project } from '@/types/base';
import { ErrorCode } from '@/types/errorCodes';

const mockedSettle = settleChangesBeforeRemoval as jest.MockedFunction<typeof settleChangesBeforeRemoval>;
const mockedRemove = removeSampleData as jest.MockedFunction<typeof removeSampleData>;

/** Why the data was not all removed (the outcome's `kept`), or undefined when it was: what these cases read. */
const keptReason = async (...args: Parameters<typeof removeProjectSampleDataOutcome>): Promise<string | undefined> =>
    (await removeProjectSampleDataOutcome(...args)).kept;

const project = (): Project =>
    createMockProject({ name: 'acme', path: '/nonexistent/acme', datapack: { name: 'bodea', version: 'main', store: 'library' } });

beforeEach(() => {
    jest.clearAllMocks();
    mockedSettle.mockResolvedValue({});
    mockedRemove.mockResolvedValue({ ran: true, outcome: 'success' });
});

describe("removeProjectSampleDataOutcome, when the demo's pack is not the SC's (Save As, 2026-11-03)", () => {
    const sentence = 'You changed 2 things since it was installed.';
    const needsName = { response: { success: false, error: plain('Name it.'), code: ErrorCode.CHANGES_NEED_ANSWER, data: { sentence } } };

    it('asks for a name, with what changed, then saves under it and removes', async () => {
        mockedSettle.mockResolvedValueOnce(needsName).mockResolvedValueOnce({});
        const askName = jest.fn().mockResolvedValue({ saveAs: 'My Bodea' });

        await keptReason(project(), createMockHandlerContext({ logger: createMockLogger() }), jest.fn(), askName);

        expect(askName).toHaveBeenCalledWith({ sentence });
        expect(mockedSettle.mock.calls[1][1]).toMatchObject({ answer: 'keep', saveAs: { displayName: 'My Bodea' } });
        expect(mockedRemove).toHaveBeenCalledTimes(1);
    });

    it('loses the changes only when Uninstall Without Saving is the answer, and still removes', async () => {
        mockedSettle.mockResolvedValueOnce(needsName).mockResolvedValueOnce({});

        await keptReason(project(), createMockHandlerContext({ logger: createMockLogger() }), jest.fn(), jest.fn().mockResolvedValue('drop'));

        expect(mockedSettle.mock.calls[1][1]).toMatchObject({ answer: 'drop' });
        expect(mockedRemove).toHaveBeenCalledTimes(1);
    });

    it('keeps the data, removing nothing, when the question is closed unanswered, and says why', async () => {
        mockedSettle.mockResolvedValueOnce(needsName);

        const why = await keptReason(project(), createMockHandlerContext({ logger: createMockLogger() }), jest.fn(), jest.fn().mockResolvedValue(undefined));

        // A project delete stops on this (walk F96), so it names what was not answered.
        expect(why).toBe(`${sentence} They were not answered.`);

        expect(mockedSettle).toHaveBeenCalledTimes(1);
        expect(mockedRemove).not.toHaveBeenCalled();
    });

    it('removes nothing with no way to ask, and says so', async () => {
        mockedSettle.mockResolvedValueOnce(needsName);
        const logger = createMockLogger();

        await keptReason(project(), createMockHandlerContext({ logger }), jest.fn());

        expect(mockedRemove).not.toHaveBeenCalled();
        expect(logger.error).toHaveBeenCalledTimes(1);
    });
});

/**
 * A batch's answer is given before anything runs (step-05 S1, J7-2). It goes with the FIRST read:
 * asked only when a name is needed, a "drop" or a new name for the SC's own pack would never be
 * asked for, and the run would save into their pack whatever they pressed.
 */
describe('removeProjectSampleDataOutcome, answered up front by a batch', () => {
    const base = { pack: { name: 'bodea', version: 'main' }, source: 'library', unanswered: 'keep' };
    const context = () => createMockHandlerContext({ logger: createMockLogger() });

    it("sends 'drop' with the first read, then removes", async () => {
        await expect(keptReason(project(), context(), jest.fn(), { given: 'drop' })).resolves.toBeUndefined();

        expect(mockedSettle).toHaveBeenCalledTimes(1);
        expect(mockedSettle.mock.calls[0][1]).toStrictEqual({ ...base, answer: 'drop' });
        expect(mockedRemove).toHaveBeenCalledTimes(1);
    });

    it('sends a new name with the first read, as a save into a new datapack', async () => {
        await keptReason(project(), context(), jest.fn(), { given: { saveAs: 'My Copy' } });

        expect(mockedSettle).toHaveBeenCalledTimes(1);
        expect(mockedSettle.mock.calls[0][1]).toStrictEqual({ ...base, answer: 'keep', saveAs: { displayName: 'My Copy' } });
    });

    it('removes nothing when that name is refused, and says why, asking nothing again', async () => {
        mockedSettle.mockResolvedValueOnce({ response: { success: false, error: plain('You already have a datapack named My Copy.'), code: ErrorCode.CHANGES_NEED_ANSWER } });

        const why = await keptReason(project(), context(), jest.fn(), { given: { saveAs: 'My Copy' } });

        expect(why).toBe('You already have a datapack named My Copy.');
        expect(mockedSettle).toHaveBeenCalledTimes(1);
        expect(mockedRemove).not.toHaveBeenCalled();
    });

    it("with no answer given, reads as today: the SC's own pack is saved into, another keeps its data", async () => {
        const sentence = 'You changed 2 things since it was installed.';
        mockedSettle.mockResolvedValueOnce({ response: { success: false, error: plain('Name it.'), code: ErrorCode.CHANGES_NEED_ANSWER, data: { sentence } } });

        const why = await keptReason(project(), context(), jest.fn(), { given: undefined });

        expect(mockedSettle.mock.calls[0][1]).toStrictEqual(base);
        expect(why).toBe(`${sentence} They were not answered.`);
        expect(mockedRemove).not.toHaveBeenCalled();
    });

    // step-05 S7: the agent's reset stops on this, so the outcome says it was the missing answer.
    it('marks the data kept for want of an answer, so a caller can refuse rather than go on', async () => {
        const sentence = 'You changed 2 things since it was installed.';
        mockedSettle.mockResolvedValueOnce({ response: { success: false, error: plain('Name it.'), code: ErrorCode.CHANGES_NEED_ANSWER, data: { sentence } } });

        await expect(removeProjectSampleDataOutcome(project(), context(), jest.fn(), { given: undefined })).resolves.toStrictEqual({
            kept: `${sentence} They were not answered.`,
            unanswered: true,
        });
    });

    // step-06 C3: Clear's result says the removal left part in the store on purpose.
    it('marks a removal that ran but left part in the store on purpose, keeping nothing back', async () => {
        mockedRemove.mockResolvedValueOnce({ ran: true, outcome: 'success', leftInStore: true });

        await expect(removeProjectSampleDataOutcome(project(), context(), jest.fn(), { given: undefined })).resolves.toStrictEqual({ leftInStore: true });
    });

    // step-07 (owner, 2026-11-14): no website and store view was ever recorded, so nothing can have
    // been installed: nothing to remove, kept back by nothing, for every door alike.
    it('marks a removal skipped for want of an install target as nothing to remove, keeping nothing back', async () => {
        mockedRemove.mockResolvedValueOnce(RESULT_NO_TARGET);

        await expect(removeProjectSampleDataOutcome(project(), context(), jest.fn(), { given: undefined })).resolves.toStrictEqual(REMOVAL_NO_TARGET);
    });

    // Owner 2026-11-14 (item 5): a save into the SC's own pack is named, so the run's row can say it.
    it("names the SC's own pack the changes were saved into first, and nothing for a new one", async () => {
        const into = (name: string, displayName: string) => ({ saved: { id: { name, version: 'v2' }, dataTypes: ['products'], note: plainLine`Saved to ${plainName(displayName)}.`, displayName } });
        mockedSettle.mockResolvedValueOnce(into('bodea', 'My Bodea'));
        await expect(removeProjectSampleDataOutcome(project(), context(), jest.fn(), { given: undefined })).resolves.toStrictEqual({ savedInto: 'My Bodea' });

        mockedSettle.mockResolvedValueOnce(into('my-copy', 'My Copy'));
        await expect(removeProjectSampleDataOutcome(project(), context(), jest.fn(), { given: { saveAs: 'My Copy' } })).resolves.toStrictEqual({});
    });

    // step-07 D1: a delete stops on it and names what was left.
    it("carries the engine's note on what the removal left in the store", async () => {
        mockedRemove.mockResolvedValueOnce(RESULT_LEFT_IN_STORE);

        await expect(removeProjectSampleDataOutcome(project(), context(), jest.fn(), { given: undefined })).resolves.toStrictEqual(REMOVAL_LEFT_IN_STORE);
    });

    // DI-25 review F2: a removal that took everything out may still say what it took out of the pack's
    // shared catalog, which stays in the store. Reset, Delete and Clear show it.
    it('carries what a clean removal says, and the reset row says it after "uninstalled"', async () => {
        const said = plain('Took 1 product out of the shared catalog Gold; it stays in the store.');
        // The engine carries the catalog line in `scLines` and apart, as `detached`; a put-back line only in `scLines`.
        const putBack = plain('Put back general/locale/code: fr_FR → en_US.');
        mockedRemove.mockResolvedValueOnce({ ran: true, outcome: 'success', scLines: [said, putBack], detached: said });

        const removal = await removeProjectSampleDataOutcome(project(), context(), jest.fn(), { given: undefined });

        expect(removal).toStrictEqual({ detached: said });
        // A note on a green row, never a warning (final review F1): the row is not amber.
        expect(datapackLeftSomething(removal)).toBe(false);
        expect(datapackNote(removal)).toBe('Took 1 product out of the shared catalog Gold; it stays in the store.');
        expect(datapackStepLine(removal)).toBe('Its datapack was uninstalled. Took 1 product out of the shared catalog Gold; it stays in the store.');
        // Clear's result says it too, in the words a clearing's removal hands over.
        const inClear = { detached: plain('Took 1 product out of the shared catalog Gold.') };
        expect(uninstalledFirst('Bodea', false, removalSaid(inClear).said)).toBe(
            'Uninstalled the datapack Bodea first. Took 1 product out of the shared catalog Gold.',
        );
    });

    // A removal that kept part says it all in its own line: the row's note does not say it again.
    it('says it once when the removal kept part too', async () => {
        const said = plain('Took 1 product out of the shared catalog Gold; it stays in the store.');
        const kept = plain('Kept the category Racks: it holds 1 product you added.');
        mockedRemove.mockResolvedValueOnce({ ran: true, outcome: 'success', leftInStore: true, scLines: [said, kept], detached: said });

        const removal = await removeProjectSampleDataOutcome(project(), context(), jest.fn(), { given: undefined });

        expect(removal).toStrictEqual({ leftInStore: true, scLines: [said, kept], detached: said });
        expect(datapackNote(removal)).toBeUndefined();
        expect(datapackStepLine(removal)).toBe(`Part of its datapack was left in Commerce: ${said} ${kept}`);
    });

    // Last review F1: a clean removal's other lines (settings put back, what the store had first) are the
    // Uninstall screen's, never Reset's, Delete's or Clear's.
    it('carries no put-back line from a clean removal to Reset, Delete or Clear', async () => {
        const putBack = plain('Put back general/locale/code: fr_FR → en_US.');
        mockedRemove.mockResolvedValue({ ran: true, outcome: 'success', scLines: [putBack] });

        const removal = await removeProjectSampleDataOutcome(project(), context(), jest.fn(), { given: undefined });
        const deleted = await removeDataBeforeDelete(context(), project(), jest.fn());

        expect(removal).toStrictEqual({});
        expect(datapackNote(removal)).toBeUndefined();
        expect(datapackStepLine(removal)).toBe('Its datapack was uninstalled.');
        expect(removalSaid(removal)).toStrictEqual({});
        expect(deleted).toStrictEqual({});
    });

    it('CONTROL: a clean removal with nothing to say leaves the reset row silent', async () => {
        const removal = await removeProjectSampleDataOutcome(project(), context(), jest.fn(), { given: undefined });

        expect(removal).toStrictEqual({});
        expect(datapackLeftSomething(removal)).toBe(false);
    });

    // Step-06 C3 re-review, DI-24: Clear's uninstall names what its wipe deletes next.
    it("passes what Clear's wipe deletes next to the removal, and nothing of the kind for a reset", async () => {
        const leaving: AlsoLeaving = { skus: ['SC-OWN-1'], customers: ['77'], companies: ['30'] };
        await removeProjectSampleDataOutcome(project(), context(), jest.fn(), { given: undefined }, { alsoLeaving: leaving });
        await removeProjectSampleDataOutcome(project(), context(), jest.fn(), { given: undefined });

        expect(mockedRemove.mock.calls[0][2]).toEqual({ alsoLeaving: leaving });
        expect(mockedRemove.mock.calls[1][2]).toStrictEqual({});
    });

    it('CONTROL: a refused answer keeps the data without that mark: it was answered', async () => {
        mockedSettle.mockResolvedValueOnce({ response: { success: false, error: plain('You already have a datapack named My Copy.'), code: ErrorCode.CHANGES_NEED_ANSWER } });

        await expect(removeProjectSampleDataOutcome(project(), context(), jest.fn(), { given: { saveAs: 'My Copy' } })).resolves.toStrictEqual({
            kept: 'You already have a datapack named My Copy.',
        });
    });
});

describe('removeProjectSampleDataOutcome: what stays and what goes', () => {
    it('settles the changes first, with no answer needed, then removes', async () => {
        const order: string[] = [];
        mockedSettle.mockImplementation(async () => (order.push('settle'), {}));
        mockedRemove.mockImplementation(async () => (order.push('remove'), { ran: true, outcome: 'success' }));
        const context = createMockHandlerContext({ logger: createMockLogger() });
        const held = project();

        await keptReason(held, context, jest.fn());

        expect(contextForProject).toHaveBeenCalledWith(context, held);
        expect(mockedSettle).toHaveBeenCalledWith(context, { pack: { name: 'bodea', version: 'main' }, source: 'library', unanswered: 'keep' }, expect.any(Function));
        expect(order).toEqual(['settle', 'remove']);
    });

    it('removes nothing when the changes could not be saved, says why, and does not throw', async () => {
        mockedSettle.mockResolvedValue({ response: { success: false, error: plain('The library is not answering.'), code: ErrorCode.CHANGES_NOT_SAVED } });
        const logger = createMockLogger();

        await expect(keptReason(project(), createMockHandlerContext({ logger }), jest.fn())).resolves.toBe('The library is not answering.');

        expect(mockedRemove).not.toHaveBeenCalled();
        expect(logger.error).toHaveBeenCalledTimes(1);
    });

    // What a project delete reads to decide whether the files may go (walk F96).
    it('answers nothing when the data all came out, and why when it did not', async () => {
        const context = createMockHandlerContext({ logger: createMockLogger() });

        await expect(keptReason(project(), context, jest.fn())).resolves.toBeUndefined();

        mockedRemove.mockResolvedValueOnce({ ran: true, outcome: 'failed', reason: 'Commerce refused 2 products.', said: plain('Commerce refused 2 products.') });
        await expect(keptReason(project(), context, jest.fn())).resolves.toBe('Commerce refused 2 products.');

        mockedRemove.mockResolvedValueOnce({ ran: false });
        await expect(keptReason(project(), context, jest.fn())).resolves.toBe('The datapack was not uninstalled.');

        // A library's own words are translated (DI-24 follow-up, owner 2026-11-30); the raw text is logged.
        mockedRemove.mockRejectedValueOnce(new Error('socket hang up'));
        await expect(keptReason(project(), context, jest.fn())).resolves.toBe('No answer came in time.');
    });

    it('passes the save\'s stages on', async () => {
        mockedSettle.mockImplementation(async (_context, _request, report) => (report('Saving to the library'), {}));
        const report = jest.fn();

        await keptReason(project(), createMockHandlerContext({ logger: createMockLogger() }), report);

        expect(report).toHaveBeenCalledWith('Saving to the library');
    });
});

/**
 * Reset, a batch reset, a delete that stops later and an Edit all remove through here, and the
 * project must stop naming a pack Commerce no longer holds (step-05 R1, the S7 b defect). The rule
 * is the Datapacks screen's Uninstall's (`importJobWatch`): only a removal that finished with
 * nothing left in the store clears it.
 */
describe('the project record after the removal', () => {
    const failedBefore = { name: 'bodea', version: 'main', reason: 'Products refused.', at: '2026-11-01T00:00:00.000Z', retries: 0 };
    const held = (): Project =>
        createMockProject({
            name: 'acme',
            path: '/nonexistent/acme',
            datapack: { name: 'bodea', version: 'main', store: 'library' },
            datapackInstallFailure: failedBefore,
        });

    it('clears the pack and its failed install on the project it was handed, and saves that project', async () => {
        const context = createMockHandlerContext({ logger: createMockLogger() });
        const project = held();

        await expect(keptReason(project, context, jest.fn())).resolves.toBeUndefined();

        expect(project.datapack).toBeUndefined();
        expect(project.datapackInstallFailure).toBeUndefined();
        // Not the open project: written to disk without making it the open one (a batch's rows).
        expect(context.stateManager.saveProjectConfigOnly).toHaveBeenCalledWith(project);
        expect(context.stateManager.saveProject).not.toHaveBeenCalled();
    });

    it('saves the open project the ordinary way, so its screens see the change', async () => {
        const project = held();
        const stateManager = createMockStateManager({ getCurrentProject: jest.fn().mockResolvedValue(project) });
        const context = createMockHandlerContext({ logger: createMockLogger(), stateManager });

        await keptReason(project, context, jest.fn());

        expect(stateManager.saveProject).toHaveBeenCalledWith(project);
        expect(stateManager.saveProject.mock.calls[0]?.[0]?.datapack).toBeUndefined();
        expect(stateManager.saveProjectConfigOnly).not.toHaveBeenCalled();
    });

    it.each<[string, () => void]>([
        ['finished but left part of the pack in the store', () => mockedRemove.mockResolvedValueOnce({ ran: true, outcome: 'success', leftInStore: true })],
        ['ran and did not succeed', () => mockedRemove.mockResolvedValueOnce({ ran: true, outcome: 'failed', reason: 'Commerce refused 2 products.' })],
        ['was skipped', () => mockedRemove.mockResolvedValueOnce({ ran: false, skipped: true, reason: 'The service holds no data for this datapack.' })],
        ['threw', () => mockedRemove.mockRejectedValueOnce(new Error('socket hang up'))],
        ['never started: the changes could not be saved', () => mockedSettle.mockResolvedValueOnce({ response: { success: false, error: plain('The library is not answering.'), code: ErrorCode.CHANGES_NOT_SAVED } })],
    ])('keeps the pack named when the removal %s', async (_case, arrange) => {
        arrange();
        const context = createMockHandlerContext({ logger: createMockLogger() });
        const project = held();

        await keptReason(project, context, jest.fn());

        expect(project.datapack).toStrictEqual({ name: 'bodea', version: 'main', store: 'library' });
        expect(project.datapackInstallFailure).toStrictEqual(failedBefore);
        expect(context.stateManager.saveProject).not.toHaveBeenCalled();
        expect(context.stateManager.saveProjectConfigOnly).not.toHaveBeenCalled();
    });

    it('still answers that the data came out when the record could not be saved', async () => {
        const logger = createMockLogger();
        const stateManager = createMockStateManager({ saveProjectConfigOnly: jest.fn().mockRejectedValue(new Error('disk full')) });
        const context = createMockHandlerContext({ logger, stateManager });

        // A delete reads the answer to decide whether the files may go: the data is out of Commerce.
        await expect(keptReason(held(), context, jest.fn())).resolves.toBeUndefined();

        expect(logger.warn).toHaveBeenCalledTimes(1);
    });
});

/**
 * DI-24 follow-up (owner, 2026-11-30): why a removal stopped (`kept`) reaches Reset's row and Delete's
 * stop in plain words, never Commerce's own; the raw reason goes to the Debug Logs.
 */
describe("why a removal stopped, on Reset's row and Delete's stop", () => {
    const RAW_503 = 'Commerce answered 503 for products/ZZ-1: {"message":"Service Unavailable"}';
    const logged = (logger: ReturnType<typeof createMockLogger>): string[] =>
        [...logger.error.mock.calls, ...logger.warn.mock.calls].map(([line]) => String(line));

    it("Reset's row says Commerce ran into a problem, and the raw reason is logged", async () => {
        mockedRemove.mockResolvedValueOnce({ ran: true, outcome: 'partial', perType: { categories: 'success' }, reason: RAW_503 });
        const logger = createMockLogger();

        const removal = await removeProjectSampleDataOutcome(project(), createMockHandlerContext({ logger }), jest.fn());

        expect(datapackStepLine(removal)).toBe('Part of its datapack was uninstalled: Commerce ran into a problem.');
        expect(logged(logger).some((line) => line.includes(RAW_503))).toBe(true);
    });

    it("Delete's stop says the same when the removal throws, and the raw reason is logged", async () => {
        mockedRemove.mockRejectedValueOnce(new Error(RAW_503));
        const logger = createMockLogger();

        const said = await removeDataBeforeDelete(createMockHandlerContext({ logger }), project(), jest.fn());

        expect(said).toStrictEqual({ stopped: 'Its datapack was not uninstalled, so the project was kept: Commerce ran into a problem.' });
        expect(logged(logger).some((line) => line.includes(RAW_503))).toBe(true);
    });

    // DI-25 review F2: Delete's row says what a clean removal took out of the shared catalog.
    it("Delete's row says what the uninstall took out of a shared catalog, and goes on", async () => {
        const line = plain('Took 2 products out of the shared catalog Gold; they stay in the store.');
        mockedRemove.mockResolvedValueOnce({ ran: true, outcome: 'success', scLines: [line], detached: line });

        const said = await removeDataBeforeDelete(createMockHandlerContext({ logger: createMockLogger() }), project(), jest.fn());

        expect(said).toStrictEqual({ note: 'Took 2 products out of the shared catalog Gold; they stay in the store.' });
    });

    it('CONTROL: a sentence Demo Builder wrote itself is kept as it is', async () => {
        const own = plain('This project names no Commerce instance to act on.');
        mockedRemove.mockResolvedValueOnce({ ran: false, reason: own, said: own });

        await expect(keptReason(project(), createMockHandlerContext({ logger: createMockLogger() }), jest.fn())).resolves.toBe(
            'This project names no Commerce instance to act on.'
        );
    });
});
