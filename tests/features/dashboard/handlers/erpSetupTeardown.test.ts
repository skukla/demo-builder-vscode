/**
 * erpSetupTeardown — what Demo Builder set up in Commerce for the ERP integration, undone
 * before it is removed: its ERPs' product tags, erp_owner on the sets it added it to, and
 * "Prepare this store". Removing one ERP clears that ERP's own tags (Tailspin, 2026-10-19:
 * the integration's removal left 139 tags, the attribute on 12 sets and the preparation, with
 * nothing left to undo them).
 *
 * The Commerce writers and the preparation engine are mocked; the assertions are on what each
 * is handed, which is what decides what is undone.
 */

import { createMockHandlerContext } from '../../../helpers/handlerContextTestHelpers';
import { createMockProject } from '../../../helpers/projectFake';

const mockOpenCommerce = jest.fn();
const mockWrite = jest.fn();
jest.mock('@/features/project-creation/services/erpAssignProducts', () => ({
    openCommerce: (...a: unknown[]) => mockOpenCommerce(...a),
    writeOwnerValues: (...a: unknown[]) => mockWrite(...a),
}));
const mockList = jest.fn();
jest.mock('@/features/app-builder/services/erpAssignSelection', () => ({
    listAssignableProducts: (...a: unknown[]) => mockList(...a),
}));
const mockRemoveSets = jest.fn();
jest.mock('@/features/app-builder/services/erpOwnerAttributeSets', () => ({
    ...jest.requireActual('@/features/app-builder/services/erpOwnerAttributeSets'),
    removeOwnerFromSets: (...a: unknown[]) => mockRemoveSets(...a),
}));
const mockUndoPreparation = jest.fn();
jest.mock('@/features/app-builder/services/storePreparation/storePreparationEngine', () => ({
    undoPreparation: (...a: unknown[]) => mockUndoPreparation(...a),
}));
jest.mock('@/features/dashboard/services/setupCheckReader', () => ({
    erpNamesOf: () => ['Tailspin ERP', 'Accuform ERP'],
    setupCheckReader: async () => ({ read: jest.fn(), scope: { websiteCode: 'tailspin' } }),
}));
jest.mock('@/features/app-builder/services/erpList', () => ({
    erpListIdOf: (_project: unknown, id: string) => ({ 'demo-erp': 'tailspin', 'demo-erp-2': 'accuform', 'demo-pim': 'someone-else' } as Record<string, string>)[id],
}));
jest.mock('@/features/components/services/appBuilderComponentCatalogLoader', () => ({
    getAppBuilderComponentCatalog: () => [
        { id: 'demo-erp', kind: 'system', boundTo: 'erp-integration', systemType: 'ERP' },
        { id: 'demo-pim', kind: 'system', boundTo: 'pim-integration', systemType: 'PIM' },
    ],
    getAppBuilderComponentEntry: () => ({ setupSteps: [{ id: 'price-scope-website' }] }),
}));

import { undoErpSetup } from '@/features/dashboard/handlers/erpSetupTeardown';
import type { ErpOwnerSetsRecord } from '@/types/erpAssign';
import type { StorePreparationRecord } from '@/types/storePreparation';

const COMMERCE = { get: jest.fn(), send: jest.fn() };
const SETS: ErpOwnerSetsRecord = { at: 'then', sets: [{ id: 10, name: 'Accessories' }] };
const PREPARED: StorePreparationRecord = { at: 'then', steps: { 'price-scope-website': { kind: 'config', previous: [] } } };

function project() {
    return createMockProject({
        appBuilderComponents: {
            'erp-integration': { kind: 'integration', status: 'deployed', source: { owner: 's', repo: 'erp' }, systems: ['demo-erp', 'demo-erp-2'], erpOwnerSets: SETS, storePreparation: PREPARED },
            'demo-erp': { kind: 'system', status: 'deployed', usedBy: 'erp-integration', source: { owner: 's', repo: 'demo-erp' } },
            'demo-erp-2': { kind: 'system', catalogId: 'demo-erp', status: 'deployed', usedBy: 'erp-integration', source: { owner: 's', repo: 'demo-erp' } },
            'pim-integration': { kind: 'integration', status: 'deployed', source: { owner: 's', repo: 'pim' }, systems: ['demo-pim'] },
            'demo-pim': { kind: 'system', status: 'deployed', usedBy: 'pim-integration', source: { owner: 's', repo: 'demo-pim' } },
            mesh: { kind: 'mesh', status: 'deployed', source: { owner: 's', repo: 'mesh' } },
        },
    });
}

const rows = [
    { sku: 'J1', owner: 'tailspin' },
    { sku: 'A1', owner: 'accuform' },
    { sku: 'O1', owner: 'someone-else' },
    { sku: 'N1', owner: '' },
];

beforeEach(() => {
    jest.clearAllMocks();
    mockOpenCommerce.mockResolvedValue(COMMERCE);
    mockList.mockResolvedValue(rows);
    mockWrite.mockResolvedValue({ total: 2, complete: 2, failed: [], open: 0 });
    mockRemoveSets.mockResolvedValue({ changed: SETS.sets });
    mockUndoPreparation.mockResolvedValue({ reports: [{ title: 'Price scope', state: 'undone', rejected: [] }], record: undefined, checks: {} });
});

const report = jest.fn();

describe('undoErpSetup', () => {
    it("for the integration: clears its ERPs' tags, takes erp_owner out of its sets, then undoes the preparation", async () => {
        const out = await undoErpSetup(createMockHandlerContext(), project(), 'erp-integration', report);

        // Only its own ERPs' tags; another value and an untagged product are left.
        expect(mockWrite).toHaveBeenCalledWith(COMMERCE, [{ sku: 'J1', value: '' }, { sku: 'A1', value: '' }], expect.any(Object));
        expect(mockRemoveSets).toHaveBeenCalledWith(COMMERCE.send, SETS.sets);
        expect(mockUndoPreparation).toHaveBeenCalledWith([{ id: 'price-scope-website' }], PREPARED, expect.objectContaining({ commerce: COMMERCE, websiteCode: 'tailspin' }));
        // In that order: a set takes its values with the attribute, and waits for no tag.
        expect(mockWrite.mock.invocationCallOrder[0]).toBeLessThan(mockRemoveSets.mock.invocationCallOrder[0]);
        expect(out).toStrictEqual({
            done: ['Cleared the erp_owner tag on 2 products.', 'Took erp_owner out of 1 attribute set.', 'Undid 1 demo setup step.'],
            failed: [],
            reasons: [],
        });
    });

    // Step 06: removing the integration runs the same undo, so it says what it kept the same way.
    it('says what the undo kept because it changed since, beside what it undid', async () => {
        const kept = 'Kept the shared catalog Harbor Catalog: it holds 2 products Demo Builder did not put there.';
        mockUndoPreparation.mockResolvedValueOnce({ reports: [{ title: 'Shared catalogs', state: 'undone', rejected: [], kept }], record: undefined, checks: {} });
        const out = await undoErpSetup(createMockHandlerContext(), project(), 'erp-integration', report);
        expect(out?.done).toEqual(['Cleared the erp_owner tag on 2 products.', 'Took erp_owner out of 1 attribute set.', 'Undid 1 demo setup step.', kept]);
    });

    it('for one ERP: clears only its own tags, and leaves the sets and the preparation', async () => {
        await undoErpSetup(createMockHandlerContext(), project(), 'demo-erp-2', report);

        expect(mockWrite).toHaveBeenCalledWith(COMMERCE, [{ sku: 'A1', value: '' }], expect.any(Object));
        expect(mockRemoveSets).not.toHaveBeenCalled();
        expect(mockUndoPreparation).not.toHaveBeenCalled();
    });

    // AB-85: a system that is not an ERP has no products tagged for it.
    it.each(['mesh', 'pim-integration', 'demo-pim'])('CONTROL: for %s, does nothing and opens no Commerce', async (id) => {
        expect(await undoErpSetup(createMockHandlerContext(), project(), id, report)).toBeUndefined();
        expect(mockOpenCommerce).not.toHaveBeenCalled();
    });

    // PL-124: the screen gets our sentence; the agent's words and Commerce's go to `reasons`.
    it("says what it could not undo: Commerce's refusal, a tag left, a step refused", async () => {
        const shown = "Demo Builder couldn't open this project's Commerce store. Sign in to Adobe again.";
        mockOpenCommerce.mockResolvedValueOnce({ refusal: 'Error: Adobe sign-in required.', shown });
        expect(await undoErpSetup(createMockHandlerContext(), project(), 'erp-integration', report)).toStrictEqual({
            done: [],
            failed: [shown],
            reasons: ['Error: Adobe sign-in required.'],
        });

        mockWrite.mockResolvedValueOnce({ total: 2, complete: 1, failed: [{ index: 0, message: 'no' }], open: 0 });
        mockUndoPreparation.mockResolvedValueOnce({ reports: [{ title: 'Price scope', state: 'rejected', rejected: ["Couldn't change Price Scope."], agentDetail: ['not allowed'] }], record: PREPARED, checks: {} });
        const out = await undoErpSetup(createMockHandlerContext(), project(), 'erp-integration', report);
        expect(out?.failed).toStrictEqual([
            '1 product keeps its erp_owner tag.',
            "Some of the demo setup was not undone. Price scope: Couldn't change Price Scope.",
        ]);
        expect(out?.reasons).toContain('not allowed');
    });

    it("names the attribute set erp_owner is still in, Commerce's words apart; an error that stops it, in ours", async () => {
        mockRemoveSets.mockResolvedValueOnce({ changed: [], error: 'Phones: Commerce answered 500', stoppedAt: 'Phones' });
        const stopped = await undoErpSetup(createMockHandlerContext(), project(), 'erp-integration', report);
        expect(stopped?.failed).toContain('erp_owner is still in the attribute set Phones.');
        expect(stopped?.reasons).toContain('Phones: Commerce answered 500');

        mockUndoPreparation.mockRejectedValueOnce(new Error('Unexpected token < in JSON'));
        const thrown = await undoErpSetup(createMockHandlerContext(), project(), 'erp-integration', report);
        expect(thrown?.failed).toContain('The rest of its store setup was not undone.');
        expect(thrown?.reasons).toContain('Unexpected token < in JSON');
    });
});
