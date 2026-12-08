/**
 * handleRemoveAppBuilderComponent.
 *
 * Split from appBuilderComponentHandlers.test.ts on 2026-09-10 — the AB-7
 * regression tests took that file to 781 lines, past the 750 the CI size check
 * blocks on. Named for its subject, matching the family's other members
 * (-drawer, -edges, -plumbing).
 */
/**
 * appBuilderComponentHandlers Tests (D2 Track B — Step 05)
 *
 * The dashboard message handlers that drive the live D1 runner from the
 * integrations grid:
 *   - handleAddAppBuilderComponent     — resolve catalog entry / custom source → guards →
 *                               assemble RunnerDepsContext → addAppBuilderComponent
 *   - handleDeployAppBuilderComponent  — deployAppBuilderComponent {id}
 *   - handleRedeployAppBuilderComponent— deployAppBuilderComponent {id}
 *   - handleRemoveAppBuilderComponent  — removeAppBuilderComponent {id}
 *   - handleRenameAppBuilderComponent  — display-name rename via the input box
 *
 * The guard order is auth → org-mismatch → App Builder permission; a failing guard surfaces the message and NEVER calls the runner.
 *
 * The drawer's inline payload rename and the appBuilderComponentsSnapshot
 * channel live in appBuilderComponentHandlers-drawer.test.ts; shared setup in
 * appBuilderComponentHandlers.testUtils.ts.
 *
 * Strict TDD: written BEFORE the handlers exist.
 */

import {
    handleRemoveAppBuilderComponent,
    mockApplyErpOwnership,
    mockGetAppBuilderComponentCatalog,
    mockRemoveAppBuilderComponent,
    mockSendAppBuilderComponentsSnapshot,
    mockTestDeveloperPermissions,
    resetHandlerMocks,
    setupMocks,
} from './appBuilderComponentHandlers.testUtils';
import * as vscode from 'vscode';
import { plain } from '@/core/utils/plainText';
import { MESH_NEEDED_NOTE } from '@/features/components/services/demoPackageLoader';

// The store-setup undo that runs first (erpSetupTeardown); nothing to undo unless a test says.
const mockUndoErpSetup = jest.fn();
jest.mock('@/features/dashboard/handlers/erpSetupTeardown', () => ({
    undoErpSetup: (...a: unknown[]) => mockUndoErpSetup(...a),
}));
import { ErrorCode } from '@/types/errorCodes';
import { removeWithCleanup } from '@/features/dashboard/handlers/appBuilderComponentRemove';

// The family's shared reset. Dropped on the first attempt at this split, which is
// the playbook's own first rule — extract the shared setup FIRST — and it showed up
// as five auth-guard failures rather than as anything about removal.
beforeEach(() => {
    resetHandlerMocks();
});

describe('handleRemoveAppBuilderComponent', () => {
    it('routes to the runner removeAppBuilderComponent with the id', async () => {
        const { mockContext, mockProject } = setupMocks();
        mockTestDeveloperPermissions(true);

        const result = await handleRemoveAppBuilderComponent(mockContext, { id: 'erp-sync' });

        expect(result.success).toBe(true);
        expect(mockRemoveAppBuilderComponent).toHaveBeenCalledWith(
            mockProject,
            'erp-sync',
            expect.anything(),
            { force: false },
        );
    });

    it('passes Remove anyway on only for a literal true', async () => {
        const { mockContext } = setupMocks();
        mockTestDeveloperPermissions(true);

        await handleRemoveAppBuilderComponent(mockContext, { id: 'erp-sync', force: true });
        await handleRemoveAppBuilderComponent(mockContext, { id: 'erp-sync', force: 'yes' as unknown as boolean });

        expect(mockRemoveAppBuilderComponent.mock.calls.map((call) => call[3])).toEqual([
            { force: true },
            { force: false },
        ]);
    });

    it('a stopped removal hands back its code and refreshes the cards so they offer Remove anyway', async () => {
        const { mockContext } = setupMocks();
        mockTestDeveloperPermissions(true);
        const stopped = { success: false, error: 'Nothing was removed. …', code: ErrorCode.COMPONENT_REMOVAL_STOPPED };
        mockRemoveAppBuilderComponent.mockResolvedValue(stopped);

        const result = await handleRemoveAppBuilderComponent(mockContext, { id: 'erp-sync' });

        expect(result).toEqual(stopped);
        expect(mockSendAppBuilderComponentsSnapshot).toHaveBeenCalledTimes(1);
    });

    // The Remove dialog says this before the click; an agent never sees the dialog.
    it("says the demo needs the mesh when it removes a mesh the project's package requires", async () => {
        const mesh = { kind: 'mesh' as const, status: 'deployed' as const, source: { owner: 'a', repo: 'mesh' } };
        const { mockContext } = setupMocks({
            selectedPackage: 'citisignal',
            selectedStack: 'headless-paas',
            appBuilderComponents: { 'headless-commerce-mesh': mesh },
        });
        mockTestDeveloperPermissions(true);

        const result = await handleRemoveAppBuilderComponent(mockContext, { id: 'headless-commerce-mesh' });

        expect(result.success).toBe(true);
        expect((result.data as { warning?: string }).warning).toBe(MESH_NEEDED_NOTE);
    });

    // AB-87, owner 2026-12-07: a delete that keeps the storefront republishes it, and says the same.
    function neededMeshProject() {
        const mesh = { kind: 'mesh' as const, status: 'deployed' as const, source: { owner: 'a', repo: 'mesh' } };
        return setupMocks({
            selectedPackage: 'citisignal',
            selectedStack: 'headless-paas',
            appBuilderComponents: { 'headless-commerce-mesh': mesh },
        });
    }

    it('during a project delete that keeps the storefront, says the demo needs the mesh and asks for the republish', async () => {
        const { mockContext, mockProject } = neededMeshProject();

        const result = await removeWithCleanup(mockContext, mockProject, 'headless-commerce-mesh', jest.fn(), { projectGoing: true });

        expect(mockRemoveAppBuilderComponent).toHaveBeenCalledWith(mockProject, 'headless-commerce-mesh', expect.anything(), { force: false });
        expect(result.warnings).toEqual([MESH_NEEDED_NOTE]);
    });

    it('during a project delete that takes the storefront, says nothing of the mesh and asks for no republish', async () => {
        const { mockContext, mockProject } = neededMeshProject();

        const result = await removeWithCleanup(mockContext, mockProject, 'headless-commerce-mesh', jest.fn(), {
            projectGoing: true,
            storefrontGoing: true,
        });

        expect(mockRemoveAppBuilderComponent).toHaveBeenCalledWith(mockProject, 'headless-commerce-mesh', expect.anything(), {
            force: false,
            storefrontGoing: true,
        });
        expect(result.warnings).toBeUndefined();
    });

    it('says nothing extra for a mesh the package does not require', async () => {
        const mesh = { kind: 'mesh' as const, status: 'deployed' as const, source: { owner: 'a', repo: 'mesh' } };
        const { mockContext } = setupMocks({
            selectedPackage: 'citisignal',
            selectedStack: 'eds-paas',
            appBuilderComponents: { 'eds-commerce-mesh': mesh },
        });
        mockTestDeveloperPermissions(true);

        const result = await handleRemoveAppBuilderComponent(mockContext, { id: 'eds-commerce-mesh' });

        expect(result.success).toBe(true);
        expect(result.data).toBeUndefined();
    });

    /**
     * AB-7 — "remove_integration reports success while leaving deployed code running".
     *
     * The runner's fix (d3088f487) verifies the Runtime namespace after undeploy and
     * returns a summary. This handler DISCARDED it and answered a bare
     * `{ success: true }`, so a leftover whose delete failed, or a namespace that
     * could not be listed at all, still reached the user as clean success — the
     * original bug, one layer up, for thirteen days after the fix landed.
     *
     * These fail against the pre-2026-09-10 handler.
     */
    it('says so when a leftover is STILL DEPLOYED, instead of a bare success', async () => {
        const { mockContext } = setupMocks();
        mockTestDeveloperPermissions(true);
        mockRemoveAppBuilderComponent.mockResolvedValue({
            success: true,
            runtimeCleanup: { verified: true, deleted: ['kit-a'], failed: ['kit-b', 'kit-c'] },
        });

        const result = await handleRemoveAppBuilderComponent(mockContext, { id: 'erp-sync' });

        // The removal DID happen — the manifest is clean — so it stays a success.
        expect(result.success).toBe(true);
        // But the still-running packages reach BOTH surfaces: the toast for the SC,
        // `data` for an agent, which cannot see a toast.
        const warning = (result.data as { warning?: string }).warning ?? '';
        expect(warning).toContain('kit-b, kit-c');
        expect(warning).toContain('still deployed');
        expect(vscode.window.showWarningMessage).toHaveBeenCalledWith(
            expect.stringContaining('kit-b, kit-c')
        );
        expect((result.data as { runtimeCleanup?: unknown }).runtimeCleanup).toEqual({
            verified: true,
            deleted: ['kit-a'],
            failed: ['kit-b', 'kit-c'],
        });
    });

    it('says so when the namespace could not be listed at all', async () => {
        const { mockContext } = setupMocks();
        mockTestDeveloperPermissions(true);
        mockRemoveAppBuilderComponent.mockResolvedValue({
            success: true,
            runtimeCleanup: {
                verified: false,
                deleted: [],
                failed: [],
                note: 'Could not list the namespace',
            },
        });

        const result = await handleRemoveAppBuilderComponent(mockContext, { id: 'erp-sync' });

        expect(result.success).toBe(true);
        expect((result.data as { warning?: string }).warning).toContain('Could not list');
        expect(vscode.window.showWarningMessage).toHaveBeenCalled();
    });

    // Remove Anyway on an integration whose folder was gone (AB-98): the screen says its code
    // may still be in the namespace, never a plain "removed".
    it('says the code may be left when the folder was gone and the undeploy never ran', async () => {
        const { mockContext } = setupMocks();
        mockTestDeveloperPermissions(true);
        mockRemoveAppBuilderComponent.mockResolvedValue({
            success: true,
            runtimeCleanup: {
                verified: false,
                deleted: [],
                failed: [],
                notUndeployed: true,
                note: 'its folder on this computer is missing, so its code could not be undeployed from here and may still be in the Runtime namespace ns-test',
            },
        });

        const result = await handleRemoveAppBuilderComponent(mockContext, { id: 'erp-sync', force: true });

        expect(result.success).toBe(true);
        const { warning } = result.data as { warning?: string };
        expect(warning).toContain('Runtime cleanup did not finish');
        expect(warning).toContain('may still be in the Runtime namespace ns-test');
    });

    it('stays quiet when the cleanup verified clean — no false alarm', async () => {
        const { mockContext } = setupMocks();
        mockTestDeveloperPermissions(true);
        mockRemoveAppBuilderComponent.mockResolvedValue({
            success: true,
            runtimeCleanup: { verified: true, deleted: ['kit-a'], failed: [] },
        });

        const result = await handleRemoveAppBuilderComponent(mockContext, { id: 'erp-sync' });

        expect(result.success).toBe(true);
        expect(vscode.window.showWarningMessage).not.toHaveBeenCalled();
        expect((result.data as { warning?: string }).warning).toBeUndefined();
    });

    it('says leftovers go with the deleted workspace, not to check a namespace that is going', async () => {
        const { mockContext } = setupMocks();
        mockTestDeveloperPermissions(true);
        mockRemoveAppBuilderComponent.mockResolvedValue({
            success: true,
            runtimeCleanup: { verified: true, deleted: [], failed: ['kit-b'], goneWithWorkspace: 'Northwind ERP' },
            workspacesDeleted: ['Northwind ERP'],
        });

        const result = await handleRemoveAppBuilderComponent(mockContext, { id: 'erp-sync' });

        expect(result.success).toBe(true);
        const data = result.data as { warning?: string; workspaces?: string };
        expect(data.warning).toBe(
            'erp-sync was removed. 1 item(s) Runtime would not delete go with the Northwind ERP workspace, ' +
                'which Adobe finishes deleting in about 10 minutes.',
        );
        expect(data.warning).not.toContain('list_runtime_packages');
        expect(data.workspaces).toBe(
            'Deleted the Northwind ERP workspace. Adobe finishes deleting its Runtime space in about 10 ' +
                'minutes; Demo Builder checks, and says so if it does not.',
        );
    });

    it('a clean removal that deleted a workspace says so without a warning', async () => {
        const { mockContext } = setupMocks();
        mockTestDeveloperPermissions(true);
        mockRemoveAppBuilderComponent.mockResolvedValue({
            success: true,
            runtimeCleanup: { verified: true, deleted: [], failed: [] },
            workspacesDeleted: ['Northwind ERP'],
        });

        const result = await handleRemoveAppBuilderComponent(mockContext, { id: 'erp-sync' });

        expect(vscode.window.showWarningMessage).not.toHaveBeenCalled();
        expect((result.data as { workspaces?: string }).workspaces).toMatch(/^Deleted the Northwind ERP workspace\./);
    });

    it("says so when the ERP integration's Commerce changes were not all undone", async () => {
        const { mockContext } = setupMocks();
        mockTestDeveloperPermissions(true);
        const commerceDetach = {
            status: 'failed' as const,
            detail: plain("The ERP's changes in Commerce were not undone."),
            reason: 'offline',
        };
        mockRemoveAppBuilderComponent.mockResolvedValue({ success: true, commerceDetach });

        const result = await handleRemoveAppBuilderComponent(mockContext, { id: 'erp-sync' });

        expect(result.success).toBe(true);
        const data = result.data as { warning?: string; commerceDetach?: unknown };
        expect(data.warning).toContain('not everything it changed in Commerce was undone');
        expect(data.warning).toContain("The ERP's changes in Commerce were not undone.");
        // The raw reason reaches an agent through commerceDetach, never the screen.
        expect(data.warning).not.toContain('offline');
        expect(data.commerceDetach).toEqual(commerceDetach);
        expect(vscode.window.showWarningMessage).toHaveBeenCalledWith(expect.stringContaining('not undone'));
    });

    it('hands back a finished undo without a warning', async () => {
        const { mockContext } = setupMocks();
        mockTestDeveloperPermissions(true);
        const commerceDetach = { status: 'detached' as const, detail: 'Undid 1 company change and cleared 0 ERP order numbers in Commerce.' };
        mockRemoveAppBuilderComponent.mockResolvedValue({ success: true, commerceDetach });

        const result = await handleRemoveAppBuilderComponent(mockContext, { id: 'erp-sync' });

        expect(result).toEqual({ success: true, data: { commerceDetach } });
        expect(vscode.window.showWarningMessage).not.toHaveBeenCalled();
    });

    it('surfaces the runner error', async () => {
        const { mockContext } = setupMocks();
        mockTestDeveloperPermissions(true);
        mockRemoveAppBuilderComponent.mockResolvedValue({
            success: false,
            error: 'undeploy failed',
        });

        const result = await handleRemoveAppBuilderComponent(mockContext, { id: 'erp-sync' });

        expect(result).toEqual({ success: false, error: 'undeploy failed' });
        expect(mockSendAppBuilderComponentsSnapshot).not.toHaveBeenCalled();
    });
});

describe('handleRemoveAppBuilderComponent — an ERP leaving a multi-ERP integration (AB-70)', () => {
    const catalogOf = (systemType: string) => [{ id: 'demo-erp', kind: 'system', boundTo: 'erp-integration', systemType }];
    beforeEach(() => mockGetAppBuilderComponentCatalog.mockReturnValue(catalogOf('ERP')));
    afterEach(() => mockGetAppBuilderComponentCatalog.mockReturnValue([]));

    /** Two ERPs on one integration; the removal mock leaves the record as it is. */
    function twoErps() {
        return setupMocks({
            appBuilderComponents: {
                'erp-integration': {
                    kind: 'integration',
                    status: 'deployed',
                    name: 'ERP Integration',
                    systems: ['demo-erp', 'demo-erp-2'],
                    source: { owner: 'skukla', repo: 'commerce-erp-integration' },
                },
                'demo-erp': { kind: 'system', status: 'deployed', name: 'Tailspin ERP', usedBy: 'erp-integration', source: { owner: 'skukla', repo: 'demo-erp' } },
                'demo-erp-2': { kind: 'system', status: 'deployed', name: 'Acme ERP', usedBy: 'erp-integration', catalogId: 'demo-erp', source: { owner: 'skukla', repo: 'demo-erp' } },
            },
        });
    }

    it('applies ownership across the remaining ERPs after the removal, and says what the pass says', async () => {
        const { mockContext, mockProject } = twoErps();
        mockTestDeveloperPermissions(true);
        mockApplyErpOwnership.mockResolvedValue({ status: 'applied', erps: [], fills: [], unowned: 0, notes: ['Tailspin ERP owns every product again.'] });

        const result = await handleRemoveAppBuilderComponent(mockContext, { id: 'demo-erp-2' });

        expect(mockApplyErpOwnership).toHaveBeenCalledWith(mockProject, 'erp-integration', expect.any(Object), 'remove');
        expect(mockApplyErpOwnership.mock.invocationCallOrder[0]).toBeGreaterThan(mockRemoveAppBuilderComponent.mock.invocationCallOrder[0]);
        expect(result).toMatchObject({ success: true, data: { warning: 'Tailspin ERP owns every product again.' } });
    });

    it('a pass that could not run is said, and the removal stands', async () => {
        const { mockContext } = twoErps();
        mockTestDeveloperPermissions(true);
        mockApplyErpOwnership.mockResolvedValue({ status: 'failed', detail: 'Adobe sign-in required.' });

        const result = await handleRemoveAppBuilderComponent(mockContext, { id: 'demo-erp-2' });

        expect(result).toMatchObject({
            success: true,
            data: { warning: "Ownership was not applied across the remaining ERPs: Adobe sign-in required. Use Fill ERPs from Commerce on the integration's card." },
        });
    });

    it('during a project delete, what is left names no project to use again and no card (AB-87)', async () => {
        const { mockContext, mockProject } = twoErps();
        mockRemoveAppBuilderComponent.mockResolvedValue({
            success: true,
            runtimeCleanup: { verified: true, deleted: [], failed: ['kit-b'] },
        });
        mockApplyErpOwnership.mockResolvedValue({ status: 'failed', detail: 'Adobe sign-in required.' });

        const result = await removeWithCleanup(mockContext, mockProject, 'demo-erp-2', jest.fn(), {
            projectGoing: true,
            storefrontGoing: true,
        });

        expect(mockRemoveAppBuilderComponent).toHaveBeenCalledWith(mockProject, 'demo-erp-2', expect.anything(), {
            force: false,
            storefrontGoing: true,
        });
        expect(result.warnings).toEqual([
            'Acme ERP was removed, but its Runtime cleanup did not finish — 1 item(s) are still deployed: kit-b.',
            'Ownership was not applied across the remaining ERPs: Adobe sign-in required.',
        ]);
    });

    it('runs no pass when the systems left are not ERPs (AB-85)', async () => {
        mockGetAppBuilderComponentCatalog.mockReturnValue(catalogOf('PIM'));
        const { mockContext } = twoErps();
        mockTestDeveloperPermissions(true);

        await handleRemoveAppBuilderComponent(mockContext, { id: 'demo-erp-2' });

        expect(mockApplyErpOwnership).not.toHaveBeenCalled();
    });

    it('runs no pass when another system leaves an integration that still serves an ERP (AB-85)', async () => {
        mockGetAppBuilderComponentCatalog.mockReturnValue([...catalogOf('ERP'), { id: 'demo-pim', kind: 'system', boundTo: 'erp-integration', systemType: 'PIM' }]);
        const { mockContext, mockProject } = twoErps();
        mockProject.appBuilderComponents!['demo-erp-2'].catalogId = 'demo-pim';
        mockTestDeveloperPermissions(true);

        await handleRemoveAppBuilderComponent(mockContext, { id: 'demo-erp-2' });

        expect(mockRemoveAppBuilderComponent).toHaveBeenCalled();
        expect(mockApplyErpOwnership).not.toHaveBeenCalled();
    });

    it('runs no pass for a component that is not an ERP of an integration', async () => {
        const { mockContext } = setupMocks();
        mockTestDeveloperPermissions(true);

        await handleRemoveAppBuilderComponent(mockContext, { id: 'erp-sync' });

        expect(mockApplyErpOwnership).not.toHaveBeenCalled();
    });

    it('a removal that stopped runs no pass', async () => {
        const { mockContext } = twoErps();
        mockTestDeveloperPermissions(true);
        mockRemoveAppBuilderComponent.mockResolvedValue({ success: false, error: 'stopped', code: ErrorCode.COMPONENT_REMOVAL_STOPPED });

        await handleRemoveAppBuilderComponent(mockContext, { id: 'demo-erp-2' });

        expect(mockApplyErpOwnership).not.toHaveBeenCalled();
    });
});

// Removing the ERP integration undoes its store setup first, while its Commerce access stands:
// its undo buttons and the record of old values go with it (Tailspin, 2026-10-19).
describe("handleRemoveAppBuilderComponent — the ERP integration's store setup", () => {
    function integration() {
        return setupMocks({
            appBuilderComponents: {
                'erp-integration': { kind: 'integration', status: 'deployed', name: 'ERP Integration', source: { owner: 'skukla', repo: 'commerce-erp-integration' } },
            },
        });
    }

    it('undoes it before anything is taken down', async () => {
        const { mockContext, mockProject } = integration();
        mockTestDeveloperPermissions(true);
        mockUndoErpSetup.mockResolvedValue({ done: ['Cleared the erp_owner tag on 3 products.'], failed: [], reasons: [] });

        await handleRemoveAppBuilderComponent(mockContext, { id: 'erp-integration' });

        expect(mockUndoErpSetup).toHaveBeenCalledWith(mockContext, mockProject, 'erp-integration', expect.any(Function));
        expect(mockUndoErpSetup.mock.invocationCallOrder[0]).toBeLessThan(mockRemoveAppBuilderComponent.mock.invocationCallOrder[0]);
    });

    it('not fully undone, stops with nothing removed, and the card offers Remove anyway', async () => {
        const { mockContext } = integration();
        mockTestDeveloperPermissions(true);
        mockUndoErpSetup.mockResolvedValue({
            done: [],
            failed: ['3 products keep their erp_owner tag.'],
            reasons: ['Commerce answered 500 for products'],
        });

        const result = await handleRemoveAppBuilderComponent(mockContext, { id: 'erp-integration' });

        expect(mockRemoveAppBuilderComponent).not.toHaveBeenCalled();
        // Our sentence on the card; Commerce's own words reach an agent.
        expect(result).toMatchObject({ success: false, agentDetail: 'Commerce answered 500 for products' });
        expect(result.error).not.toContain('Commerce answered');
        const saved = (mockContext.stateManager.saveProject as jest.Mock).mock.calls.at(-1)?.[0];
        expect(saved?.appBuilderComponents?.['erp-integration']?.removalStopped).toContain('3 products keep their erp_owner tag.');
    });

    it('Remove anyway goes ahead, and says what was left', async () => {
        const { mockContext } = integration();
        mockTestDeveloperPermissions(true);
        mockUndoErpSetup.mockResolvedValue({ done: [], failed: ['3 products keep their erp_owner tag.'], reasons: [] });

        const result = await handleRemoveAppBuilderComponent(mockContext, { id: 'erp-integration', force: true });

        expect(mockRemoveAppBuilderComponent).toHaveBeenCalled();
        expect(result).toMatchObject({ success: true, data: { warning: expect.stringContaining('Its store setup was not fully undone: 3 products keep their erp_owner tag.') } });
    });
});
