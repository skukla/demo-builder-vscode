/**
 * A headless reset's Uninstall Datapack (step-05 S6, owner 2026-11-13, P5-Q3: "Uninstall it"). The
 * batch offers the box for any project with a datapack and a Commerce backend; ticked, the reset
 * removes the pack's data as a storefront reset does: the changes settled with the batch's answer
 * (`{ given }`), then the removal, before the components are rebuilt. A removal that stops is said
 * on the row and the reset still runs.
 *
 * The removal is mocked at its module, so what it is HANDED is asserted: the same project object
 * the reset saves (R1 clears its datapack on that object), and the batch's answer as given.
 */

jest.mock('@/features/eds/services/reset/edsResetDatapack', () => ({
    ...jest.requireActual('@/features/eds/services/reset/edsResetDatapack'),
    removeProjectSampleDataOutcome: jest.fn(),
}));

import { plain } from '@/core/utils/plainText';
import {
    mockGetDependencies,
    mockGetFrontends,
    mockGetStackById,
    authManager,
    commandManager,
    createResetHandlerContext,
    createResetProject,
    installResetDefaults,
    mockCloneAllComponents,
    progressReport,
    runProjectResetAnswered,
} from './projectResetService-answered.testUtils';
import { removeProjectSampleDataOutcome } from '@/features/eds/services/reset/edsResetDatapack';
import { FailedAfterDatapack } from '@/features/eds/services/reset/resetDatapackStep';
import { LEFT_LINE, REMOVAL_LEFT_IN_STORE, REMOVAL_NO_TARGET } from '../../../helpers/datapackRemovalFixtures';
import type { Project } from '@/types/base';

const mockedRemove = removeProjectSampleDataOutcome as jest.MockedFunction<typeof removeProjectSampleDataOutcome>;

/** A headless project whose datapack sits in its Commerce backend. */
const withPack = (overrides: Partial<Project> = {}): Project =>
    createResetProject({
        datapack: { name: 'bodea', version: 'main', store: 'library' },
        componentSelections: { backend: 'adobe-commerce-paas', dependencies: [] },
        ...overrides,
    });

function run(project: Project, answered?: Parameters<typeof runProjectResetAnswered>[2]) {
    const context = createResetHandlerContext();
    const outcome = runProjectResetAnswered(
        { project, context, commandManager, authManager },
        progressReport,
        answered
    );
    return { context, outcome };
}

beforeEach(() => {
    installResetDefaults();
    mockedRemove.mockResolvedValue({});
});

describe('a headless reset with Uninstall Datapack ticked', () => {
    it("hands the removal this project, the batch's report and the save question's answer as given", async () => {
        const project = withPack();
        const { context, outcome } = run(project, {
            removeDatapack: true,
            changes: { saveAs: 'My Bodea' },
        });

        await expect(outcome).resolves.toEqual({ success: true });

        expect(mockedRemove).toHaveBeenCalledTimes(1);
        const [handed, handedContext, handedReport, answering] = mockedRemove.mock.calls[0];
        expect(handed).toBe(project);
        expect(handedContext).toBe(context);
        expect(handedReport).toBe(progressReport);
        expect(answering).toStrictEqual({ given: { saveAs: 'My Bodea' } });
    });

    it('gives no answer when the pack had no changes to answer for, so nothing is dropped unasked', async () => {
        const project = withPack();

        await run(project, { removeDatapack: true }).outcome;

        expect(mockedRemove.mock.calls[0][3]).toStrictEqual({ given: undefined });
    });

    it('removes the data before the components are downloaded again', async () => {
        const order: string[] = [];
        mockedRemove.mockImplementation(async () => {
            order.push('remove');
            return {};
        });
        mockCloneAllComponents.mockImplementation(async () => {
            order.push('clone');
        });

        await run(withPack(), { removeDatapack: true, changes: 'drop' }).outcome;

        expect(order).toStrictEqual(['remove', 'clone']);
    });

    it('says on the row why the datapack stayed, and the reset still runs', async () => {
        mockedRemove.mockResolvedValue({ kept: plain('Its changes could not be saved.') });

        const { outcome } = run(withPack(), {
            removeDatapack: true,
            changes: { saveAs: 'My Bodea' },
        });

        await expect(outcome).resolves.toEqual({
            success: true,
            warnings: ['Its datapack was not uninstalled: Its changes could not be saved.'],
        });
        expect(mockCloneAllComponents).toHaveBeenCalledTimes(1);
    });
});

// Owner 2026-11-14 (item 5): a save into the SC's own pack first is said on the row.
describe("a headless reset whose changes went into the SC's own pack", () => {
    it('says where they went on the row', async () => {
        mockedRemove.mockResolvedValue({ savedInto: plain('My Luma') });

        const { outcome } = run(withPack(), { removeDatapack: true });

        await expect(outcome).resolves.toEqual({ success: true, note: 'Saved to My Luma.' });
    });

    // DI-25 final review F1: what a clean removal took out of a shared catalog is a note on a green
    // row, never a warning: nothing went wrong.
    it('says what the uninstall took out of a shared catalog as the note, with no warning', async () => {
        mockedRemove.mockResolvedValue({ savedInto: plain('My Luma'), detached: plain('Took 1 product out of the shared catalog Gold; it stays in the store.') });

        const { outcome } = run(withPack(), { removeDatapack: true });

        await expect(outcome).resolves.toEqual({ success: true, note: 'Saved to My Luma. Took 1 product out of the shared catalog Gold; it stays in the store.' });
    });
});

// Review 2026-11-14 (item 7): a removal that left part in Commerce says so on the row, with the note.
describe('a headless reset whose removal left part in Commerce', () => {
    it("says what was left on the row, in the engine's note", async () => {
        mockedRemove.mockResolvedValue(REMOVAL_LEFT_IN_STORE);

        const { outcome } = run(withPack(), { removeDatapack: true, changes: 'drop' });

        await expect(outcome).resolves.toEqual({ success: true, warnings: [`Part of its datapack was left in Commerce: ${LEFT_LINE}`] });
    });
});

// DI-40: their Cancel on "Remove Everything?" is of the whole reset, which has touched nothing yet.
describe('a headless reset whose question about what keeps the datapack was canceled', () => {
    it('resets nothing, and the row says so once', async () => {
        mockedRemove.mockResolvedValue({ kept: plain('You canceled the uninstall.'), canceled: true });

        const { outcome } = run(withPack(), { removeDatapack: true, changes: 'drop', added: 'ask' });

        await expect(outcome).resolves.toEqual({ success: false, error: 'You canceled the uninstall. Nothing was reset.' });
        expect(mockCloneAllComponents).not.toHaveBeenCalled();
    });
});

// step-07 (owner, 2026-11-14): no install target was ever recorded, so nothing can have been installed.
describe('a headless reset of a project with no install target recorded', () => {
    it('carries on with no line on the row', async () => {
        mockedRemove.mockResolvedValue(REMOVAL_NO_TARGET);

        const { outcome } = run(withPack(), { removeDatapack: true, changes: 'drop' });

        await expect(outcome).resolves.toEqual({ success: true });
        expect(mockCloneAllComponents).toHaveBeenCalledTimes(1);
    });
});

describe('a headless reset that removes nothing', () => {
    it('leaves the data when the box was not ticked', async () => {
        await run(withPack(), { removeDatapack: false, changes: 'drop' }).outcome;

        expect(mockedRemove).not.toHaveBeenCalled();
    });

    it('leaves the data when no answer came with the run', async () => {
        await run(withPack()).outcome;

        expect(mockedRemove).not.toHaveBeenCalled();
    });

    it('removes nothing from a project with no Commerce backend, whatever the answer', async () => {
        await run(withPack({ componentSelections: { dependencies: [] } }), { removeDatapack: true })
            .outcome;

        expect(mockedRemove).not.toHaveBeenCalled();
    });

    it('removes nothing from a project with no datapack', async () => {
        await run(withPack({ datapack: undefined }), { removeDatapack: true }).outcome;

        expect(mockedRemove).not.toHaveBeenCalled();
    });
});

// Review, 2026-11-13: the removal ran before the components were read, so a project whose stack had
// gone emptied Commerce and then failed. The definitions are read first; the store is touched only
// once the reset can go on.
describe('a headless reset that cannot read what to rebuild', () => {
    it('removes nothing when its stack is no longer known, and the reset says why', async () => {
        mockGetStackById.mockReturnValue(undefined);

        await expect(run(withPack(), { removeDatapack: true, changes: 'drop' }).outcome).rejects.toThrow(/not found in stacks\.json/u);

        expect(mockedRemove).not.toHaveBeenCalled();
    });

    it('removes nothing when no component resolves, and the reset says why', async () => {
        mockGetFrontends.mockResolvedValue([]);
        mockGetDependencies.mockResolvedValue([]);

        await expect(run(withPack(), { removeDatapack: true, changes: 'drop' }).outcome).resolves.toEqual({
            success: false,
            error: 'No components found for this project stack',
        });
        expect(mockedRemove).not.toHaveBeenCalled();
    });
});

// A reset that fails after the store was touched still says what happened to the store.
describe('a headless reset that fails after the datapack step', () => {
    it('throws the same failure carrying that the datapack was uninstalled', async () => {
        mockCloneAllComponents.mockRejectedValue(new Error('git clone failed'));

        const thrown = await run(withPack(), { removeDatapack: true, changes: 'drop' }).outcome.catch((e: unknown) => e);

        expect(thrown).toBeInstanceOf(FailedAfterDatapack);
        expect(thrown).toMatchObject({ message: 'git clone failed', removal: {} });
    });

    it('carries that only part of it came out when the removal stopped partway', async () => {
        mockCloneAllComponents.mockRejectedValue(new Error('git clone failed'));
        mockedRemove.mockResolvedValue({ kept: plain('Categories could not be removed.'), partly: true });

        const thrown = await run(withPack(), { removeDatapack: true }).outcome.catch((e: unknown) => e);

        expect(thrown).toMatchObject({ message: 'git clone failed', removal: { kept: 'Categories could not be removed.', partly: true } });
    });

    it('CONTROL: with no datapack step, a failure mid-rebuild reaches the batch as it always did', async () => {
        mockCloneAllComponents.mockRejectedValue(new Error('git clone failed'));

        await expect(run(withPack(), { removeDatapack: false }).outcome).rejects.toThrow('git clone failed');
    });
});

// R1: a removal that took everything clears the project's datapack on the object it was handed; the
// reset's later saves write that same object, so the clear is what lands on disk.
describe("R1's clear through the reset's saves", () => {
    it('saves the project with no datapack after a removal that took everything', async () => {
        mockedRemove.mockImplementation(async (handed) => {
            handed.datapack = undefined;
            return {};
        });
        const { context, outcome } = run(withPack(), { removeDatapack: true, changes: 'drop' });

        await outcome;

        const saves = (context.stateManager.saveProject as jest.Mock).mock.calls;
        expect(saves.length).toBeGreaterThan(0);
        expect((saves.at(-1)?.[0] as Project).datapack).toBeUndefined();
    });
});
