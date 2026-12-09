/**
 * The runner's ERP deps, as production wires them.
 *
 * `prepareStore` (owner, 2026-10-22): the ERP integration's first install prepares the store before
 * the fill. What is asserted is what the preparation is HANDED — the project, the entry, the
 * sign-in, the credential store and the save — and that an entry with nothing to prepare is left
 * alone.
 *
 * The fill, the list and the unlist (PL-124 slice 5): each hands the runner our sentence, and the
 * raw words behind it reach the log. The runner shows and logs the sentence it is handed, so
 * without this the words a step failed with would reach no one.
 */

const mockPrepare = jest.fn();
const mockFillEvery = jest.fn();
const mockSync = jest.fn();
const mockUnlist = jest.fn();
jest.mock('@/features/project-creation/services/erpStorePreparation', () => ({
    prepareStoreOnAdd: (...a: unknown[]) => mockPrepare(...a),
}));
jest.mock('@/features/project-creation/services/erpFillForProject', () => ({
    ...jest.requireActual('@/features/project-creation/services/erpFillForProject'),
    fillEveryErp: (...a: unknown[]) => mockFillEvery(...a),
}));
jest.mock('@/features/project-creation/services/erpListSync', () => ({
    syncErpList: (...a: unknown[]) => mockSync(...a),
    unlistErp: (...a: unknown[]) => mockUnlist(...a),
}));

import { plain } from '@/core/utils/plainText';
import { erpRunnerDeps, type ErpRunnerContext } from '@/features/project-creation/services/erpRunnerDeps';
import type { AppBuilderComponentCatalogEntry, SetupStep } from '@/types/appBuilderComponents';
import { createMockProject } from '../../../helpers/projectFake';

const FIX_STEP: SetupStep = { id: 'price-scope', title: 'Prices', why: 'w', where: 'Admin', setup: { kind: 'config', items: [] } };
const ERP_ENTRY = { id: 'erp-integration', name: 'ERP Integration', kind: 'integration', fillsSystem: true, setupSteps: [FIX_STEP] } as AppBuilderComponentCatalogEntry;
const STOPPED = plain("Commerce's records were not all copied into the ERP.");

function ctx(): ErpRunnerContext {
    return {
        authManager: { name: 'auth' },
        secrets: { name: 'secrets' },
        saveProject: jest.fn(),
        commandManager: {},
        getCachedOrganization: () => undefined,
        logger: { warn: jest.fn() },
    } as unknown as ErpRunnerContext;
}

const warned = (host: ErpRunnerContext) => (host.logger.warn as jest.Mock).mock.calls;

beforeEach(() => {
    jest.clearAllMocks();
    mockPrepare.mockResolvedValue({ status: 'prepared' });
});

describe('erpRunnerDeps prepareStore', () => {
    it('prepares the store for an entry that fills a system, handed the sign-in, the credentials and the save', async () => {
        const host = ctx();
        const project = createMockProject();
        const onStep = jest.fn();

        const outcome = await erpRunnerDeps(host, () => async () => undefined).prepareStore!(project, ERP_ENTRY, onStep);

        expect(outcome).toStrictEqual({ status: 'prepared' });
        expect(mockPrepare).toHaveBeenCalledWith(
            project,
            ERP_ENTRY,
            { authManager: host.authManager, credentials: host.secrets, saveProject: host.saveProject },
            onStep,
        );
    });

    it('leaves an entry with no step Demo Builder can apply alone', async () => {
        const outcome = await erpRunnerDeps(ctx(), () => async () => undefined).prepareStore!(
            createMockProject(),
            { ...ERP_ENTRY, setupSteps: [] },
            jest.fn(),
        );

        expect(outcome).toStrictEqual({ status: 'prepared' });
        expect(mockPrepare).not.toHaveBeenCalled();
    });
});

describe('erpRunnerDeps fill, list and unlist: our sentence for the runner, the raw words to the log', () => {
    it("a fill hands the runner our sentence and logs each fill's raw words", async () => {
        mockFillEvery.mockResolvedValue([
            { status: 'failed', detail: STOPPED, reason: 'ERP import answered 500', erp: 'demo-erp', name: 'Tailspin ERP' },
        ]);
        const host = ctx();

        const outcome = await erpRunnerDeps(host, () => async () => undefined).fillSystem!(createMockProject(), ERP_ENTRY, jest.fn());

        expect(outcome).toStrictEqual({ status: 'failed', detail: `Tailspin ERP: ${STOPPED}`, reason: 'Tailspin ERP: ERP import answered 500' });
        expect(warned(host)).toStrictEqual([['[ERP] Tailspin ERP: ERP import answered 500']]);
    });

    it('a list or an unlist that fails hands the runner our sentence and logs the raw words', async () => {
        const failed = { status: 'failed', detail: plain('Adobe sign-in required.'), reason: 'IMS answered 401' };
        mockSync.mockResolvedValue(failed);
        mockUnlist.mockResolvedValue(failed);
        const host = ctx();
        const deps = erpRunnerDeps(host, () => async () => undefined);

        await expect(deps.listSystems!(createMockProject(), 'erp-integration')).resolves.toBe('Adobe sign-in required.');
        await expect(deps.unlistSystem!(createMockProject(), 'erp-integration', 'demo-erp-2')).resolves.toBe('Adobe sign-in required.');
        expect(warned(host)).toStrictEqual([['[ERP] IMS answered 401'], ['[ERP] IMS answered 401']]);
    });

    it('CONTROL: a list that went through logs nothing and hands the runner nothing', async () => {
        mockSync.mockResolvedValue({ status: 'registered', ids: ['acme'], warnings: [] });
        const host = ctx();

        await expect(erpRunnerDeps(host, () => async () => undefined).listSystems!(createMockProject(), 'erp-integration')).resolves.toBeUndefined();
        expect(host.logger.warn).not.toHaveBeenCalled();
    });
});
