/**
 * apply_updates — the block library work Configure's Save does and Check for Updates does not.
 *
 * EDS-118: a library unticked through `configure_project` kept its blocks; only Configure's
 * Save took them out. apply_updates now reaches that same door, `runPendingBlockLibraryWork`,
 * held to the removals, BEFORE the updater runs. EDS-116: the updater's installs are handed
 * Configure's block list refresher.
 *
 * The door and the updater are mocked; the subject is what each is HANDED.
 */

jest.mock('@/features/updates/services/updateApplyService', () => ({
    applyUpdatesHeadless: jest.fn(),
}));
jest.mock('@/features/updates/services/updateSelections', () => ({
    computeProjectUpdateSelections: jest.fn(),
    countSelections: jest.fn(),
}));
jest.mock('@/core/vscode/agentConsentSetting', () => ({
    agentConsentRequired: jest.fn(() => true),
}));
jest.mock('@/features/dashboard/commands/configureBlockLibraryExecutor', () => ({
    runPendingBlockLibraryWork: jest.fn(),
    blockListRefresherFor: jest.fn(),
}));
jest.mock('@/features/dashboard/services/configureBlockLibraryWork', () => ({
    findPendingBlockLibraryWork: jest.fn(),
}));
jest.mock('@/features/ai/server/edsToolGuards', () => ({
    requireDaLive: jest.fn(),
}));

import { registerApplyUpdatesTool } from '@/features/ai/server/applyUpdatesTool';
import { requireDaLive } from '@/features/ai/server/edsToolGuards';
import { ServiceLocator } from '@/core/di/serviceLocator';
import { plain } from '@/core/utils/plainText';
import {
    blockListRefresherFor,
    runPendingBlockLibraryWork,
} from '@/features/dashboard/commands/configureBlockLibraryExecutor';
import { findPendingBlockLibraryWork } from '@/features/dashboard/services/configureBlockLibraryWork';
import { applyUpdatesHeadless } from '@/features/updates/services/updateApplyService';
import {
    computeProjectUpdateSelections,
    countSelections,
} from '@/features/updates/services/updateSelections';
import type { Project } from '@/types/base';
import type { InstalledBlockLibrary } from '@/types/blockLibraries';
import { createMockCommandExecutor } from '../../../helpers/commandExecutorFake';
import { createMockHandlerContext } from '../../../helpers/handlerContextTestHelpers';
import { createMockProject } from '../../../helpers/projectFake';
import { applyResult, EMPTY_SELECTIONS as EMPTY } from './applyUpdatesTool.testUtils';

const ISLE5: InstalledBlockLibrary = {
    name: 'Isle5 Block Collection',
    source: { owner: 'stephen-garner-adobe', repo: 'isle5', branch: 'main' },
    commitSha: 'abc',
    blockIds: ['hero-isle'],
    installedAt: '2026-12-01T00:00:00.000Z',
};

const project = createMockProject({ name: 'p', path: '/p', status: 'stopped' });
const getCurrentProject = jest.fn(async (): Promise<Project | undefined> => project);
const ctx = createMockHandlerContext();
ctx.stateManager.getCurrentProject = getCurrentProject;

async function call(args?: unknown): Promise<Record<string, unknown>> {
    let handler: ((a: unknown) => Promise<{ content: Array<{ text: string }> }>) | undefined;
    registerApplyUpdatesTool(
        {
            registerTool: (_n: string, _d: unknown, h: never) => {
                handler = h;
            },
        },
        () => ctx
    );
    return JSON.parse((await handler!(args)).content[0].text);
}

const pending = findPendingBlockLibraryWork as jest.Mock;
const removeMock = runPendingBlockLibraryWork as jest.Mock;
const applyMock = applyUpdatesHeadless as jest.Mock;
const daLiveMock = requireDaLive as jest.Mock;
const refresher = jest.fn();

beforeEach(() => {
    jest.clearAllMocks();
    ServiceLocator.setCommandExecutor(createMockCommandExecutor({ execute: jest.fn() }));
    (computeProjectUpdateSelections as jest.Mock).mockResolvedValue(EMPTY);
    (countSelections as jest.Mock).mockReturnValue(0);
    (blockListRefresherFor as jest.Mock).mockReturnValue(refresher);
    pending.mockReturnValue({ install: [], remove: [ISLE5] });
    removeMock.mockImplementation(async () => {
        // The door saves the project without the record; the next check finds nothing.
        pending.mockReturnValue({ install: [], remove: [] });
        return [{ level: 'info', text: plain('Removed 1 block of Isle5 Block Collection.') }];
    });
    applyMock.mockResolvedValue(applyResult());
    daLiveMock.mockResolvedValue(undefined);
});

describe('apply_updates — a library the project no longer selects (EDS-118)', () => {
    it('counts it as available and names it, without confirm', async () => {
        const out = await call();

        expect(out.available).toBe(1);
        expect(out.summary).toEqual(
            expect.objectContaining({ blockLibraryRemove: ['Isle5 Block Collection'] })
        );
        expect(removeMock).not.toHaveBeenCalled();
    });

    it("takes its blocks out through Configure's door, held to the removals, before the updater runs", async () => {
        const order: string[] = [];
        removeMock.mockImplementationOnce(async () => {
            order.push('remove');
            return [{ level: 'info', text: plain('Removed 1 block of Isle5 Block Collection.') }];
        });
        applyMock.mockImplementationOnce(async () => {
            order.push('apply');
            return applyResult();
        });

        const out = await call({ confirm: true });

        expect(removeMock).toHaveBeenCalledWith(
            project,
            ctx,
            expect.any(Function),
            { install: [], remove: [ISLE5] }
        );
        expect(order).toEqual(['remove', 'apply']);
        expect(out.blockLibraryRemove).toEqual(['Removed 1 block of Isle5 Block Collection.']);
        // A removal is something done: the window does not read the call as a failure.
        expect(out.success).toBeUndefined();
    });

    it('asks for the DA.live sign-in before anything changes', async () => {
        daLiveMock.mockResolvedValue({ needsAuth: 'dalive', message: 'DA.live sign-in required' });

        const out = await call({ confirm: true });

        expect(out).toEqual(expect.objectContaining({ success: false, needsAuth: 'dalive' }));
        expect(removeMock).not.toHaveBeenCalled();
        expect(applyMock).not.toHaveBeenCalled();
    });

    // EDS-124: the removal ran before the updater and outside its count, so this said 0.
    it('counts the removed library in applied', async () => {
        const out = await call({ confirm: true });

        expect(out.applied).toBe(1);
    });

    it('counts a library, not its lines: a block list left unrefreshed adds none', async () => {
        removeMock.mockResolvedValueOnce([
            { level: 'info', text: plain('Removed 1 block of Isle5 Block Collection.') },
            { level: 'warning', text: plain('The DA.live block list was not refreshed.') },
        ]);

        const out = await call({ confirm: true });

        expect(out.applied).toBe(1);
    });

    it('does not count a removal that failed', async () => {
        removeMock.mockResolvedValueOnce([
            { level: 'error', text: plain('Failed to remove Isle5 Block Collection.') },
        ]);

        const out = await call({ confirm: true });

        expect(out.applied).toBe(0);
        expect(out.failed).toBe(1);
    });

    it('drops an update of the library it just removed, which would put its blocks back', async () => {
        const update = { project, library: ISLE5, latestCommit: 'def' };
        (computeProjectUpdateSelections as jest.Mock).mockResolvedValue({
            ...EMPTY,
            blockLibrary: [update],
        });
        (countSelections as jest.Mock).mockReturnValue(1);

        await call({ confirm: true });

        expect(applyMock.mock.calls[0][0].blockLibrary).toStrictEqual([]);
    });

    it("reads as failed, with the removal's own words, when the removal failed and nothing else ran", async () => {
        removeMock.mockResolvedValueOnce([
            { level: 'error', text: plain('Failed to remove Isle5 Block Collection.') },
        ]);

        const out = await call({ confirm: true });

        expect(out.success).toBe(false);
        expect(out.blockLibraryRemove).toEqual(['Failed to remove Isle5 Block Collection.']);
    });

    it('asks no sign-in and runs no removal when nothing is unselected', async () => {
        pending.mockReturnValue({ install: [], remove: [] });
        (countSelections as jest.Mock).mockReturnValue(1);

        await call({ confirm: true });

        expect(daLiveMock).not.toHaveBeenCalled();
        expect(removeMock).not.toHaveBeenCalled();
    });
});

describe('apply_updates — the DA.live block list after an install (EDS-116)', () => {
    it("hands the updater Configure's refresher, built from this call's context", async () => {
        pending.mockReturnValue({ install: [], remove: [] });
        (countSelections as jest.Mock).mockReturnValue(1);

        await call({ confirm: true });

        expect(blockListRefresherFor).toHaveBeenCalledWith(ctx, expect.any(Function));
        expect(applyMock.mock.calls[0][1].refreshBlockList).toBe(refresher);
    });
});

// A project that recorded a library its package cannot take, before configure_project refused
// one: the installer skips it without a word, so "up to date" alone hid it (EDS-116).
describe('apply_updates — a recorded library the storefront can never take', () => {
    beforeEach(() => pending.mockReturnValue({ install: [], remove: [] }));

    it('names it beside "up to date", and says how to clear it', async () => {
        getCurrentProject.mockResolvedValueOnce({
            ...project,
            selectedPackage: 'starter',
            selectedBlockLibraries: ['demo-team-blocks', 'isle5'],
        });

        const out = await call();

        expect(out.upToDate).toBe(true);
        expect(out.blockLibrariesNotTaken).toEqual(['Isle5 Block Collection (isle5)']);
        expect(out.blockLibrariesNote).toContain('configure_project');
    });

    it('does not name a library native to the project\'s own package', async () => {
        getCurrentProject.mockResolvedValueOnce({
            ...project,
            selectedPackage: 'isle5',
            selectedBlockLibraries: ['isle5'],
        });

        const out = await call();

        expect(out.blockLibrariesNotTaken).toBeUndefined();
    });
});
