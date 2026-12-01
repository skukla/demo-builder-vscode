/**
 * RENAMED from `edsResetUI-removalReporting.test.ts` on 2026-10-08 (EDS-8 split by job):
 * the sample-data step moved to `edsResetDatapack.ts`.
 * A suite is paired with the module it is named for. The removal is driven through the
 * reset a batch runs (`answered.removeDatapack`) (step-05 S5).
 *
 * How the datapack removal is narrated and reported.
 *
 * The sibling suite (`edsResetDatapack.test.ts`) pins WHEN the question is
 * asked and that a refusal cannot fail the reset. This one pins the rest, which
 * mutation testing (PL-22, batch MUT-07) found unconstrained:
 *
 * - the prompt's two buttons, and that Keep Data is the close affordance
 * - the progress line, before and during the removal, told to the caller's report
 * - the three-level report: a clean removal says nothing, a refusal is a
 *   warning, data removed-but-broken is an ERROR
 */

import {
    mockEnsureAdobeIOAuth,
    mockEnsureDaLiveAuth,
    mockEnsureProjectOrgContext,
    resetEdsProjectWithUI,
    vscode,
    fakeGitHubAppService,
} from './edsResetUI.testUtils';
import { resetCaveats } from '@/features/eds/services/reset/edsResetParams';
import { plain } from '@/core/utils/plainText';
import { LEFT_LINE, RESULT_LEFT_IN_STORE } from '../../../../helpers/datapackRemovalFixtures';
import type { SampleDataProgress } from '@/features/data-installer/services/projectDatapackInstallDeps';
import type { Project, ProjectStatus } from '@/types/base';
import type { HandlerContext } from '@/types/handlers';

jest.setTimeout(5000);

jest.mock('@/features/eds/services/reset/edsResetService', () => ({
    executeEdsReset: jest.fn().mockResolvedValue({ success: true }),
}));
jest.mock('@/features/eds/services/reset/edsResetParams', () => ({
    ...jest.requireActual('@/features/eds/services/reset/edsResetParams'),
    extractResetParams: jest.fn().mockReturnValue({
        success: true,
        params: { repoOwner: 'test-owner', repoName: 'test-repo' },
    }),
}));
jest.mock('@/features/data-installer/services/projectDatapackInstall', () => ({
    removeSampleData: jest.fn(),
}));
jest.mock('@/features/data-installer/services/projectDatapackInstallDeps', () => ({
    buildSampleDataDeps: jest.fn(() => ({})),
}));

import { removeSampleData } from '@/features/data-installer/services/projectDatapackInstall';
import { buildSampleDataDeps } from '@/features/data-installer/services/projectDatapackInstallDeps';
import { createMeshDepsFake } from '../../../../helpers/meshDepsFake';
import { createMockStateManager } from '../../../../helpers/stateManagerFake';
import { createMockLogger } from '../../../../helpers/loggerFake';
import { createMockHandlerContext } from '../../../../helpers/handlerContextTestHelpers';
import { createMockSecretStorage } from '../../../../helpers/secretStorageFake';
import { createMockExtensionContext } from '../../../../helpers/extensionContextFake';
import { createMockProject } from '../../../../helpers/projectFake';

const mockedRemove = removeSampleData as jest.MockedFunction<typeof removeSampleData>;
const mockedDeps = buildSampleDataDeps as jest.MockedFunction<typeof buildSampleDataDeps>;
const meshDeps = createMeshDepsFake();
const REMOVE = { title: 'Uninstall Datapack' };

function createProject(): Project {
    return createMockProject({
        name: 'test-project',
        path: '/test/project',
        status: 'running' as ProjectStatus,
        componentSelections: { backend: 'adobe-commerce-accs' },
        componentConfigs: { 'adobe-commerce-accs': { ACCS_STORE_CODE: 'main_website_store' } },
        componentInstances: {
            'eds-storefront': {
                id: 'eds-storefront',
                name: 'EDS Storefront',
                type: 'frontend',
                status: 'ready',
                metadata: { githubRepo: 'test-owner/test-repo', daLiveOrg: 'test-org' },
            },
        },
        datapack: { name: 'bodea', version: 'main' },
    });
}

function createContext(): HandlerContext {
    return createMockHandlerContext({
        logger: createMockLogger(),
        debugLogger: createMockLogger(),
        stateManager: createMockStateManager({ saveProject: jest.fn(), getCurrentProject: jest.fn() }),
        sendMessage: jest.fn(),
        context: createMockExtensionContext({ secrets: createMockSecretStorage().secrets }),
    });
}

const report = jest.fn();

/** The reset as a batch runs it once the SC ticked Uninstall Datapack (or not). */
function resetWith(project: Project, context: HandlerContext, removeDatapack = true) {
    return resetEdsProjectWithUI({
        githubAppService: fakeGitHubAppService,
        meshDeps,
        project,
        context,
        withinEdit: { report },
        answered: { removeDatapack },
    });
}

function run(context = createContext()) {
    return resetWith(createProject(), context);
}

beforeEach(() => {
    jest.clearAllMocks();
    (vscode.window.showWarningMessage as jest.Mock).mockReset().mockResolvedValue(REMOVE);
    mockEnsureDaLiveAuth.mockResolvedValue({ authenticated: true });
    mockEnsureAdobeIOAuth.mockResolvedValue({ authenticated: true });
    mockEnsureProjectOrgContext.mockResolvedValue({ reachable: true });
    mockedRemove.mockResolvedValue({ ran: true, outcome: 'success' });
});

describe('the removal narration', () => {
    it('announces the removal, then relays the runner\'s per-type progress', async () => {
        const context = createContext();

        await run(context);

        expect(report).toHaveBeenCalledWith('Uninstalling the datapack');
        expect(mockedDeps).toHaveBeenCalledWith(
            context,
            expect.objectContaining({ name: 'test-project' }),
            expect.any(Function),
            'remove',
        );

        // Found by the first mutation run of edsResetDatapack on its own (EDS-8,
        // 2026-10-08): the types being worked on are the STEP under the stage, never
        // the step's position (progress vocabulary slice 5, 2026-10-16).
        const relay = mockedDeps.mock.calls[0][2] as (p: SampleDataProgress) => void;
        relay({ done: 1, total: 3, processing: ['Products', 'Categories'] });
        expect(report).toHaveBeenLastCalledWith('Uninstalling the datapack', '1 of 3 data types: Products, Categories');
    });

    // Walk F161 (owner, 2026-11-16): a project's row in a batch says what the uninstall does now and
    // how far, as the one-project window does; it showed "0 of 4 data types" until the end.
    it('relays what the uninstall is doing now, the type and its count', async () => {
        await run();
        const relay = mockedDeps.mock.calls[0][2] as (p: SampleDataProgress) => void;

        relay({ done: 0, total: 4, processing: [], detail: 'Preparing to uninstall' });
        expect(report).toHaveBeenLastCalledWith('Uninstalling the datapack', 'Preparing to uninstall');

        relay({ done: 0, total: 4, processing: [], detail: '1,200 of 2,046 products' });
        expect(report).toHaveBeenLastCalledWith('Uninstalling the datapack', 'Uninstalling Products, 1,200 of 2,046');
    });
});

describe('the removal report', () => {
    it('says nothing on a clean removal', async () => {
        const context = createContext();

        await run(context);

        expect(context.logger.error).not.toHaveBeenCalled();
        expect(context.logger.warn).not.toHaveBeenCalled();
    });

    it('is an ERROR when the removal ran and did not succeed — the instance is now broken', async () => {
        mockedRemove.mockResolvedValue({ ran: true, outcome: 'failed', reason: 'two types errored' });
        const context = createContext();

        await run(context);

        expect(context.logger.error).toHaveBeenCalledWith(
            expect.stringContaining('Sample data was NOT removed: two types errored'),
        );
        expect(context.logger.warn).not.toHaveBeenCalled();
    });

    it('is a WARNING when the removal was refused before running', async () => {
        mockedRemove.mockResolvedValue({ ran: false, reason: 'the service refused' });
        const context = createContext();

        await run(context);

        expect(context.logger.warn).toHaveBeenCalledWith(
            expect.stringContaining('Sample data was not removed: the service refused'),
        );
        expect(context.logger.error).not.toHaveBeenCalled();
    });

    it.each([
        ['error', { ran: true, outcome: 'failed' }],
        ['warn', { ran: false }],
    ])('reads "no reason given" on the %s line when none came back', async (level, outcome) => {
        mockedRemove.mockResolvedValue(outcome);
        const context = createContext();

        await run(context);

        expect(context.logger[level as 'error' | 'warn']).toHaveBeenCalledWith(
            expect.stringContaining('no reason given'),
        );
    });

    // Review, 2026-11-13: a removal that stopped partway read "Its datapack was not uninstalled: The
    // datapack was not all uninstalled." on the row. A type that came out makes it a partial removal.
    it('tells the row part of the datapack came out when a type was removed before it stopped', async () => {
        mockedRemove.mockResolvedValue({ ran: true, outcome: 'partial', perType: { products: 'success', categories: 'error' } });

        const result = await run();

        expect(result.datapackRemoval).toStrictEqual({ kept: 'The datapack was not all uninstalled.', partly: true });
        expect(resetCaveats(result)).toStrictEqual(['Part of its datapack was uninstalled: The datapack was not all uninstalled.']);
    });

    // PL-124 slice 2a: a removal the engine stopped in its own words shows those words on the row.
    it("shows the engine's own plain words for a stopped removal, not the raw reason", async () => {
        mockedRemove.mockResolvedValue({
            ran: true,
            outcome: 'failed',
            perType: { categories: 'error' },
            reason: 'raw: record missing',
            said: plain('Demo Builder has no record of installing this datapack.'),
        });

        const result = await run();

        expect(result.datapackRemoval).toStrictEqual({ kept: 'Demo Builder has no record of installing this datapack.' });
    });

    // Review 2026-11-14 (item 7): part left in Commerce on purpose is said on the row, with the note.
    it('tells the row part of the datapack was left in Commerce, and what', async () => {
        mockedRemove.mockResolvedValue(RESULT_LEFT_IN_STORE);

        const result = await run();

        expect(resetCaveats(result)).toStrictEqual([`Part of its datapack was left in Commerce: ${LEFT_LINE}`]);
    });

    it('CONTROL: tells the row none of it came out when no type was removed', async () => {
        mockedRemove.mockResolvedValue({ ran: true, outcome: 'error', perType: { products: 'error' }, reason: 'Products could not be removed.', said: plain('Products could not be removed.') });

        const result = await run();

        expect(resetCaveats(result)).toStrictEqual(['Its datapack was not uninstalled: Products could not be removed.']);
    });

    it('is a WARNING that the reset stands when the removal throws', async () => {
        mockedRemove.mockRejectedValue(new Error('unexpected'));
        const context = createContext();

        const result = await run(context);

        expect(result.success).toBe(true);
        expect(context.logger.warn).toHaveBeenCalledWith(
            expect.stringContaining('Sample data removal failed, reset stands: unexpected'),
        );
    });
});

// The S7 b defect (step-05 R1): a reset's removal never cleared the project's pack, so the card
// showed it installed after the reset. The trap: the reset's `finally` saves the project object it
// holds, so a clear on any other copy would be written back over by that last save.
describe('the project record after the reset', () => {
    const lastSaved = (context: HandlerContext): Project | undefined =>
        jest.mocked(context.stateManager.saveProject).mock.calls.at(-1)?.[0];

    it('names no datapack in the reset\'s last save once the removal took everything', async () => {
        const context = createContext();
        const project = createProject();

        await resetWith(project, context);

        expect(lastSaved(context)).toBe(project);
        expect(lastSaved(context)?.datapack).toBeUndefined();
    });

    it('still names the datapack when the removal left part of it in Commerce', async () => {
        mockedRemove.mockResolvedValue({ ran: true, outcome: 'success', leftInStore: true });
        const context = createContext();

        await resetWith(createProject(), context);

        expect(lastSaved(context)?.datapack).toStrictEqual({ name: 'bodea', version: 'main' });
    });

    it('CONTROL: still names the datapack when the SC kept it', async () => {
        const context = createContext();

        await resetWith(createProject(), context, false);

        expect(mockedRemove).not.toHaveBeenCalled();
        expect(lastSaved(context)?.datapack).toStrictEqual({ name: 'bodea', version: 'main' });
    });
});
